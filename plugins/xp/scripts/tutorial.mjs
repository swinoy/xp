#!/usr/bin/env node
// tutorial.mjs: the tutorial's look, and its two writes (D47): your own copy of xp's demo repo, made from its
// template on GitHub, and its practice issues, filed from the files the template carries.
//
//   node tutorial.mjs --root <folder>
//   node tutorial.mjs --make-copy --into <folder> [--name <name>] [--public] [--reuse]
//   node tutorial.mjs --seed --root <your copy>
//
// --root looks and changes nothing: one JSON answer, every key present, whose `stage` says what comes next.
//
//   make-copy  this folder isn't a copy, and you have no `xp-practice` on GitHub yet
//   open-copy  this folder isn't a copy, and `xp-practice` is there already: restart Claude Code in its
//              clone, clone it here first with --reuse, or make another under --name
//   seed       you are in your copy, and some of its practice issues aren't filed yet
//   play       every practice issue is filed, and no pull request closes one yet
//   done       a pull request closes a practice issue
//
// A folder is a copy when its origin is a GitHub repository made from the template, which GitHub records, so
// the template itself is never taken for one. Practice issues are matched by title, open or closed, so a
// rerun files nothing twice. `first` is the first practice file's issue, where a first quest starts.
//
// --make-copy creates `<login>/<name>` from the template, `xp-practice` unless --name says otherwise, private
// unless --public, and clones it into `<folder>/<name>`, as `gh repo create --template --clone` does. Where
// that repository exists already it makes nothing and exits 4, so you choose: --reuse clones the one there
// (or finds its clone in the folder), or another --name.
//
// --seed files each practice issue in `practice-issues/` that the copy doesn't have, in the files' order,
// with the title and labels each file's front matter names: only labels the copy has, and a skipped one is
// said. Each line it prints is FILED or KEPT, with the issue's number.
//
// It only ever asks gh to write those two things, on GitHub, and only when called with those flags; the
// skill calls them after your typed OK.
//
// Exit codes: 0 done; 1 a mistake in the call; 2 not possible from here (gh not signed in, no copy at
// --root, no practice issues, a folder in the way); 3 gh refused a call; 4 the copy exists (--make-copy).

import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { isEntryPoint } from './entry.mjs';
import { gitPlaces } from './facts.mjs';
import { ask, claudeVersion, githubRepo, mustHaves, sandboxOf } from './probe.mjs';

/** The repository the copy is made from. */
export const TEMPLATE = 'swinoy/xp-demo';
/** The copy's name, unless --name says otherwise. */
export const COPY_NAME = 'xp-practice';
/** The must-haves that belong to a repo, which the tutorial makes rather than finds. */
const REPO_NEEDS = ['a git repository', 'a GitHub repository as origin', 'the base branch known', 'issues switched on'];

export class Usage extends Error {}
/** Not possible from here: exit 2. */
export class Stop extends Error {}

const json = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/**
 * A practice issue's file: front matter between `---` lines with `title:` and `labels:` (a comma-separated
 * list, which may be empty), then the body. Null for a file that isn't one.
 */
export function parsePractice(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return null;
  const fields = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^(title|labels):[ \t]*(.*)$/.exec(line);
    if (kv) fields[kv[1]] = kv[2].trim();
  }
  if (!fields.title) return null;
  const labels = (fields.labels ?? '').split(',').map((l) => l.trim()).filter(Boolean);
  return { title: fields.title, labels, body: m[2].replace(/^\s*\n/, '') };
}

/** The practice issues in the `practice-issues` folder of the checkout at `top`, in file order: `{ file, title, labels, body }`. */
export function practiceFiles(top) {
  const dir = join(top, 'practice-issues');
  let names;
  try {
    names = readdirSync(dir).filter((n) => n.endsWith('.md')).sort();
  } catch {
    return [];
  }
  return names.flatMap((file) => {
    const parsed = parsePractice(readFileSync(join(dir, file), 'utf8'));
    return parsed ? [{ file, ...parsed }] : [];
  });
}

/**
 * The template a repository was made from, as `owner/name`, or null. gh answers the link as
 * `{ id, name, owner: { id, login } }`, with no `nameWithOwner` in it (measured on a real copy, 2026-12-16).
 */
export function templateOf(link) {
  if (!link || typeof link !== 'object') return null;
  if (typeof link.nameWithOwner === 'string') return link.nameWithOwner;
  return typeof link.owner?.login === 'string' && typeof link.name === 'string' ? `${link.owner.login}/${link.name}` : null;
}

/** gh's answer for a repository, `{ exists, private, template }`: exists is `unknown` where gh couldn't say. */
function viewRepo(repo, cwd) {
  const r = ask('gh', ['repo', 'view', repo, '--json', 'nameWithOwner,isPrivate,templateRepository'], cwd);
  if (r.ok) {
    const v = json(r.out) ?? {};
    return { exists: true, private: v.isPrivate ?? 'unknown', template: templateOf(v.templateRepository) };
  }
  if (/could not resolve to a repository|not found/i.test(r.err)) return { exists: false, private: 'unknown', template: null };
  return { exists: 'unknown', private: 'unknown', template: null };
}

/** The checkout around `dir`: `{ top, repo }`, each `none` outside a repo or without a GitHub origin. */
function checkoutAt(dir) {
  const top = ask('git', ['-C', dir, 'rev-parse', '--show-toplevel'], dir);
  if (!top.ok) return { top: 'none', repo: 'none' };
  const url = ask('git', ['-C', top.out, 'config', '--get', 'remote.origin.url'], dir);
  return { top: resolve(top.out), repo: (url.ok && githubRepo(url.out)) || 'none' };
}

const isDir = (p) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

/** Your login, or `unknown`. */
function loginOf(cwd) {
  const r = ask('gh', ['api', 'user', '--jq', '.login'], cwd);
  return r.ok && /^[\w-]+$/.test(r.out) ? r.out : 'unknown';
}

/** The machine's must-haves, as setup's probe checks them, without those a repo answers. gh blocks here. */
function machineMustHaves(root, gh) {
  const git = ask('git', ['--version'], root);
  const p = { root, git: git.ok ? git.out.replace(/^git version\s*/, '') : 'unknown', is_git: true, repo: 'demo/demo', base_branch: 'main', issues: true, node: process.version, claude: claudeVersion(root), gh };
  return mustHaves(p)
    .filter((m) => !REPO_NEEDS.includes(m.need))
    .map((m) => (m.need === 'the GitHub CLI, signed in' ? { ...m, blocks: true } : m));
}

/** The issues on `repo`, open and closed: `[{ number, title, state }]`, or null where gh couldn't list them. */
function issuesOn(repo, cwd) {
  const r = ask('gh', ['issue', 'list', '--repo', repo, '--state', 'all', '--limit', '500', '--json', 'number,title,state'], cwd);
  const list = r.ok ? json(r.out) : null;
  return Array.isArray(list) ? list : null;
}

/** The first pull request on `repo` that closes one of `numbers`: `{ number, url, draft, state, closes }`, or null. */
function closingPr(repo, numbers, cwd) {
  const r = ask('gh', ['pr', 'list', '--repo', repo, '--state', 'all', '--limit', '100', '--json', 'number,url,isDraft,state,closingIssuesReferences'], cwd);
  const list = r.ok ? json(r.out) : null;
  if (!Array.isArray(list)) return null;
  for (const pr of list.toSorted((a, b) => a.number - b.number)) {
    const closes = (pr.closingIssuesReferences ?? []).map((i) => i.number).filter((n) => numbers.includes(n));
    if (closes.length) return { number: pr.number, url: pr.url, draft: Boolean(pr.isDraft), state: pr.state, closes };
  }
  return null;
}

/** Where the tutorial stands from `root`, as one object with every key present. */
export function look(root) {
  const auth = ask('gh', ['auth', 'status'], root);
  const gh = auth.missing ? 'missing' : auth.ok ? 'signed in' : 'signed out';
  const signedIn = gh === 'signed in';
  const login = signedIn ? loginOf(root) : 'unknown';
  const here = checkoutAt(root);
  const hereView = signedIn && here.repo !== 'none' ? viewRepo(here.repo, root) : null;
  const isCopy = here.repo === 'none' ? false : hereView?.exists === true ? hereView.template === TEMPLATE : 'unknown';
  const repo = isCopy === true ? here.repo : login === 'unknown' ? 'unknown' : `${login}/${COPY_NAME}`;
  const copyView = isCopy === true ? hereView : repo === 'unknown' ? null : viewRepo(repo, root);
  const name = repo.split('/')[1];
  const clone = isCopy === true ? here.top : name && isDir(join(root, name)) && checkoutAt(join(root, name)).repo === repo ? join(root, name) : 'none';

  const files = isCopy === true ? practiceFiles(here.top) : [];
  const filed = isCopy === true ? issuesOn(repo, root) : null;
  const practice = files.map(({ file, title, labels }) => {
    const issue = filed?.find((i) => i.title === title);
    return { file, title, labels, number: issue?.number ?? null, state: issue ? String(issue.state).toLowerCase() : null };
  });
  const numbers = practice.map((p) => p.number).filter((n) => n !== null);
  const pr = isCopy === true && numbers.length ? closingPr(repo, numbers, root) : null;
  const first = practice[0]?.number ? { number: practice[0].number, title: practice[0].title } : null;

  let stage;
  if (isCopy === true) stage = practice.some((p) => p.number === null) ? 'seed' : pr ? 'done' : 'play';
  else stage = copyView?.exists === true ? 'open-copy' : 'make-copy';

  return {
    root,
    stage,
    gh,
    login,
    template: TEMPLATE,
    copy: { repo, exists: copyView?.exists ?? 'unknown', private: copyView?.private ?? 'unknown', clone },
    here: { top: here.top, repo: here.repo, is_copy: isCopy },
    practice,
    issues_read: isCopy !== true || filed !== null,
    first,
    pr,
    sandbox: sandboxOf(here.top === 'none' ? null : gitPlaces(here.top)?.common),
    must_haves: machineMustHaves(root, gh),
  };
}

/** --make-copy: the copy, made from the template, or the one there cloned with `reuse`. Lines printed, and an exit code. */
export function makeCopy({ into, name = COPY_NAME, visibility = 'private', reuse = false }) {
  const out = [];
  if (!isDir(into)) throw new Stop(`--into names ${into}, which is not a folder`);
  const auth = ask('gh', ['auth', 'status'], into);
  if (!auth.ok) throw new Stop(auth.missing ? 'gh is not installed: install the GitHub CLI, then run gh auth login' : 'gh is not signed in: run gh auth login, then try again');
  const login = loginOf(into);
  if (login === 'unknown') throw new Stop('gh could not say who you are on GitHub, so no copy was made');
  const repo = `${login}/${name}`;
  const target = join(into, name);
  const view = viewRepo(repo, into);
  if (view.exists === 'unknown') return { code: 3, lines: [`NOT MADE: gh could not say whether ${repo} exists`] };
  if (view.exists === true) {
    if (!reuse) return { code: 4, lines: [`EXISTS: ${repo}${view.template === TEMPLATE ? ', a copy of the template' : ', which is not a copy of the template'}`] };
    if (view.template !== TEMPLATE) throw new Stop(`${repo} was not made from ${TEMPLATE}, so it is no copy to reuse: give the copy another --name`);
    if (isDir(target)) {
      if (checkoutAt(target).repo === repo) return { code: 0, lines: [`CLONED: ${target}, already there`] };
      throw new Stop(`${target} is there already, and is not a clone of ${repo}`);
    }
    const clone = ask('gh', ['repo', 'clone', repo, target], into);
    if (!clone.ok) return { code: 3, lines: [`NOT CLONED: ${repo}: ${clone.err || clone.out}`] };
    return { code: 0, lines: [`CLONED: ${target}`] };
  }
  if (reuse) throw new Stop(`there is no ${repo} to reuse`);
  if (isDir(target)) throw new Stop(`${target} is there already, so the copy can't be cloned into it: give the copy another --name`);
  const made = ask('gh', ['repo', 'create', repo, '--template', TEMPLATE, `--${visibility}`, '--clone'], into);
  if (!made.ok) return { code: 3, lines: [`NOT MADE: ${repo}: ${made.err || made.out}`] };
  out.push(`MADE: ${repo}, ${visibility}, from ${TEMPLATE}`);
  out.push(isDir(target) ? `CLONED: ${target}` : `NOT CLONED: gh made ${repo} but no clone at ${target}: clone it with --reuse`);
  return { code: isDir(target) ? 0 : 3, lines: out };
}

/** --seed: the practice issues the copy doesn't have yet, filed. Lines printed, and an exit code. */
export function seed({ root }) {
  const auth = ask('gh', ['auth', 'status'], root);
  if (!auth.ok) throw new Stop('gh is not signed in: run gh auth login, then try again');
  const here = checkoutAt(root);
  const view = here.repo === 'none' ? null : viewRepo(here.repo, root);
  if (view?.exists !== true || view.template !== TEMPLATE) throw new Stop(`${root} is not a clone of a copy of ${TEMPLATE}: run the tutorial in your copy`);
  const files = practiceFiles(here.top);
  if (!files.length) throw new Stop(`${here.top} has no practice issues in practice-issues/`);
  const filed = issuesOn(here.repo, root);
  if (!filed) return { code: 3, lines: [`NOT FILED: gh could not list the issues on ${here.repo}, so nothing was filed`] };
  const labelsAnswer = ask('gh', ['label', 'list', '--repo', here.repo, '--limit', '200', '--json', 'name'], root);
  const known = labelsAnswer.ok ? (json(labelsAnswer.out) ?? []).map((l) => l.name) : null;
  const lines = [];
  let code = 0;
  const scratch = mkdtempSync(join(tmpdir(), 'xp-practice-'));
  try {
    for (const [i, f] of files.entries()) {
      const there = filed.find((issue) => issue.title === f.title);
      if (there) {
        lines.push(`KEPT: #${there.number} · ${f.title}`);
        continue;
      }
      const labels = known ? f.labels.filter((l) => known.includes(l)) : [];
      const skipped = f.labels.filter((l) => !labels.includes(l));
      const body = join(scratch, `${i}.md`);
      writeFileSync(body, f.body);
      const r = ask('gh', ['issue', 'create', '--repo', here.repo, '--title', f.title, '--body-file', body, ...labels.flatMap((l) => ['--label', l])], root);
      const number = Number(/\/issues\/(\d+)\s*$/.exec(r.out)?.[1]);
      if (!r.ok || !number) {
        lines.push(`NOT FILED: ${f.title}: ${(r.err || r.out).split('\n')[0]}`);
        code = 3;
        continue;
      }
      filed.push({ number, title: f.title, state: 'OPEN' });
      lines.push(`FILED: #${number} · ${f.title}${skipped.length ? ` · without ${skipped.join(', ')}, which ${here.repo} has no label for` : ''}`);
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  const first = filed.find((issue) => issue.title === files[0].title);
  if (first) lines.push(`FIRST: #${first.number} · ${files[0].title}`);
  return { code, lines };
}

function parse(argv) {
  const a = { mode: null, root: null, into: null, name: COPY_NAME, visibility: 'private', reuse: false };
  const value = (i, flag) => {
    if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new Usage(`${flag} needs a value`);
    return argv[i + 1];
  };
  const mode = (m) => {
    if (a.mode && a.mode !== m) throw new Usage('give one of --root alone, --make-copy or --seed');
    a.mode = m;
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--root') (a.root = value(i, flag)), i++;
    else if (flag === '--into') (a.into = value(i, flag)), i++;
    else if (flag === '--name') (a.name = value(i, flag)), i++;
    else if (flag === '--make-copy') mode('make-copy');
    else if (flag === '--seed') mode('seed');
    else if (flag === '--public') a.visibility = 'public';
    else if (flag === '--reuse') a.reuse = true;
    else throw new Usage(`unknown argument: ${flag}`);
  }
  if (!/^[\w.-]+$/.test(a.name) || a.name.startsWith('.')) throw new Usage('--name takes a repository name: letters, digits, ".", "-" and "_"');
  if (a.mode === 'make-copy') {
    if (!a.into || a.root) throw new Usage('--make-copy takes --into <folder>, and no --root');
  } else if (a.mode === 'seed') {
    if (!a.root || a.into) throw new Usage('--seed takes --root <your copy>, and no --into');
  } else if (!a.root || a.into || a.reuse || a.visibility !== 'private' || a.name !== COPY_NAME) {
    throw new Usage('the look takes --root <folder> alone');
  } else a.mode = 'look';
  return a;
}

const SYNOPSIS = [
  'tutorial.mjs --root <folder>',
  'tutorial.mjs --make-copy --into <folder> [--name <name>] [--public] [--reuse]',
  'tutorial.mjs --seed --root <your copy>',
];

function main(argv) {
  let a;
  try {
    a = parse(argv);
  } catch (err) {
    if (!(err instanceof Usage)) throw err;
    process.stderr.write(`tutorial.mjs: ${err.message}\nusage: ${SYNOPSIS.join('\n       ')}\n`);
    return 1;
  }
  try {
    if (a.mode === 'look') {
      const root = resolve(a.root);
      if (!isDir(root)) throw new Stop(`--root names ${root}, which is not a folder`);
      process.stdout.write(`${JSON.stringify(look(root), null, 2)}\n`);
      return 0;
    }
    const { code, lines } = a.mode === 'make-copy' ? makeCopy({ into: resolve(a.into), name: a.name, visibility: a.visibility, reuse: a.reuse }) : seed({ root: resolve(a.root) });
    process.stdout.write(`${lines.join('\n')}\n`);
    return code;
  } catch (err) {
    if (!(err instanceof Stop)) throw err;
    process.stdout.write(`STOP: ${err.message}\n`);
    return 2;
  }
}

if (isEntryPoint(import.meta.url)) process.exitCode = main(process.argv.slice(2));
