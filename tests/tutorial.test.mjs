// The tutorial's script, plugins/xp/scripts/tutorial.mjs (D47): where you stand, your copy of the demo repo made
// from its template, and its practice issues filed, each matched so a rerun makes nothing twice. GitHub is a
// stand-in `gh` with a state file: it answers the reads, and makes the repositories, clones and issues a real
// one would, so no test here reaches GitHub. Nothing the script prints names the game (D40).

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, describe, it } from 'node:test';

import { COPY_NAME, TEMPLATE, parsePractice, templateOf } from '../plugins/xp/scripts/tutorial.mjs';
import { gameWords } from './lib/blind.mjs';
import { PLUGIN, commitAll, fixtureRepo, git } from './lib/repo.mjs';

const SCRIPT = join(PLUGIN, 'scripts', 'tutorial.mjs');
const base = mkdtempSync(join(tmpdir(), 'xp-tutorial-'));
after(() => rmSync(base, { recursive: true, force: true }));
let n = 0;

/** The practice files the template carries, as the stand-in's clones get them. */
const PRACTICE = {
  '01-ticking.md': '---\ntitle: Ticking a to-do marks a different one as done\nlabels: bug\n---\n> A practice issue.\n\n**Ticking the first marks the second.**\n',
  '02-empty.md': "---\ntitle: An empty to-do list shows a blank gap instead of saying it's empty\nlabels: enhancement, good first issue\n---\n**A blank gap.**\n",
  '03-twice.md': '---\ntitle: The filter rules are written out twice\nlabels:\n---\n**Written twice.**\n',
};

// The stand-in gh: one script, its state in a JSON file, every call logged with the folder it ran in.
const STUB = join(base, 'gh-stand-in.cjs');
writeFileSync(
  STUB,
  `const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const file = process.env.XP_GH_STATE;
const s = JSON.parse(fs.readFileSync(file, 'utf8'));
const args = process.argv.slice(2);
const save = () => fs.writeFileSync(file, JSON.stringify(s, null, 2));
const log = { args, cwd: process.cwd() };
const flag = (name) => { const i = args.indexOf(name); return i === -1 ? null : args[i + 1]; };
const all = (name) => args.flatMap((a, i) => (a === name ? [args[i + 1]] : []));
const out = (text, code = 0) => { s.calls.push(log); save(); process.stdout.write(text); process.exit(code); };
const fail = (text) => { s.calls.push(log); save(); process.stderr.write(text + '\\n'); process.exit(1); };
const cloneInto = (repo, target) => {
  fs.mkdirSync(target, { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: target });
  execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/' + repo + '.git'], { cwd: target });
  fs.mkdirSync(path.join(target, 'practice-issues'));
  for (const [name, text] of Object.entries(s.practice)) fs.writeFileSync(path.join(target, 'practice-issues', name), text);
};
const [a, b] = args;
if (a === 'auth' && b === 'status') s.signedIn ? out('Logged in to github.com as ' + s.login + '\\n') : fail('You are not logged into any GitHub hosts. To log in, run: gh auth login');
if (a === 'api' && b === 'user') out(s.login + '\\n');
if (a === 'repo' && b === 'view') {
  const r = s.repos[args[2]];
  if (!r) fail("GraphQL: Could not resolve to a Repository with the name '" + args[2] + "'. (repository)");
  // gh's own shape for the template link, measured on a real copy (2026-12-16): no nameWithOwner in it.
  const link = r.template ? { id: 'R_template', name: r.template.split('/')[1], owner: { id: 'U_owner', login: r.template.split('/')[0] } } : null;
  out(JSON.stringify({ nameWithOwner: args[2], isPrivate: r.private, templateRepository: link }) + '\\n');
}
if (a === 'repo' && b === 'create') {
  const repo = args[2];
  if (s.repos[repo]) fail('GraphQL: Name already exists on this account (createRepository)');
  s.repos[repo] = { private: args.includes('--private'), template: flag('--template') };
  s.issues[repo] = []; s.labels[repo] = s.defaultLabels; s.prs[repo] = [];
  if (args.includes('--clone')) cloneInto(repo, path.join(process.cwd(), repo.split('/')[1]));
  out('https://github.com/' + repo + '\\n');
}
if (a === 'repo' && b === 'clone') { cloneInto(args[2], args[3]); out(''); }
if (a === 'issue' && b === 'list') out(JSON.stringify((s.issues[flag('--repo')] || []).map(({ number, title, state }) => ({ number, title, state }))) + '\\n');
if (a === 'label' && b === 'list') out(JSON.stringify((s.labels[flag('--repo')] || []).map((name) => ({ name }))) + '\\n');
if (a === 'pr' && b === 'list') out(JSON.stringify(s.prs[flag('--repo')] || []) + '\\n');
if (a === 'issue' && b === 'create') {
  const repo = flag('--repo');
  const number = s.nextIssue++;
  s.issues[repo].push({ number, title: flag('--title'), state: 'OPEN', labels: all('--label'), body: fs.readFileSync(flag('--body-file'), 'utf8') });
  out(['https://github.com', repo, 'issues', number].join('/') + '\\n');
}
fail('stand-in gh: no answer for ' + args.join(' '));
`,
);

/** A folder with the stand-in first on PATH, as each platform runs a program: a `.cmd` shim on Windows. */
const BIN = join(base, 'bin');
mkdirSync(BIN);
if (process.platform === 'win32') writeFileSync(join(BIN, 'gh.cmd'), `@"${process.execPath}" "${STUB}" %*\r\n`);
else {
  writeFileSync(join(BIN, 'gh'), `#!/bin/sh\nexec "${process.execPath}" "${STUB}" "$@"\n`);
  chmodSync(join(BIN, 'gh'), 0o755);
}

/** A fresh state: you are `demo`, signed in, with the template on GitHub and the default labels. */
function state(over = {}) {
  const file = join(base, `state-${++n}.json`);
  const s = {
    login: 'demo',
    signedIn: true,
    repos: { [TEMPLATE]: { private: true, template: null } },
    issues: {},
    labels: {},
    prs: {},
    defaultLabels: ['bug', 'documentation', 'enhancement', 'good first issue'],
    nextIssue: 1,
    practice: PRACTICE,
    calls: [],
    ...over,
  };
  writeFileSync(file, JSON.stringify(s));
  return { file, read: () => JSON.parse(readFileSync(file, 'utf8')) };
}

/** Runs the script with the stand-in first on PATH; `{ code, out, json }`, and asserts nothing it printed names the game. */
function run(st, args) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8',
    timeout: 120_000,
    env: { ...process.env, PATH: `${BIN}${delimiter}${process.env.PATH ?? process.env.Path ?? ''}`, XP_GH_STATE: st.file, GH_TOKEN: '', GITHUB_TOKEN: '', SANDBOX_RUNTIME: '' },
  });
  const out = `${r.stdout}${r.stderr}`;
  assert.deepEqual(gameWords(out), [], `the tutorial's script printed a game word:\n${out}`);
  let parsed;
  try {
    parsed = JSON.parse(r.stdout);
  } catch {
    parsed = null;
  }
  return { code: r.status, out, json: parsed };
}

const folder = () => {
  const d = join(base, `folder-${++n}`);
  mkdirSync(d);
  return d;
};

/** A clone of `repo`, with the template's practice files; GitHub records it as made from `template`. */
function copyClone(st, repo = `demo/${COPY_NAME}`, { template = TEMPLATE } = {}) {
  const s = st.read();
  s.repos[repo] = { private: true, template };
  s.issues[repo] = s.issues[repo] ?? [];
  s.labels[repo] = s.defaultLabels;
  s.prs[repo] = s.prs[repo] ?? [];
  writeFileSync(st.file, JSON.stringify(s));
  const dir = fixtureRepo('xp-tutorial-copy-');
  mkdirSync(join(dir, 'practice-issues'));
  for (const [name, text] of Object.entries(PRACTICE)) writeFileSync(join(dir, 'practice-issues', name), text);
  commitAll(dir, 'the template');
  git(dir, 'remote', 'add', 'origin', `https://github.com/${repo}.git`);
  return dir;
}
const setIssues = (st, repo, issues, prs = []) => {
  const s = st.read();
  s.issues[repo] = issues;
  s.prs[repo] = prs;
  s.nextIssue = Math.max(0, ...issues.map((i) => i.number)) + 1;
  writeFileSync(st.file, JSON.stringify(s));
};
const writes = (st) => st.read().calls.filter((c) => /^(?:repo (?:create|clone|delete|edit)|issue (?:create|edit|close|delete)|pr |label (?:create|edit|delete)|api .*(?:-X|--method|-f |--field))/.test(c.args.join(' ')));

describe('tutorial.mjs --root: where you stand, read and never changed', () => {
  it('make-copy: an empty folder, and no copy of yours on GitHub yet', () => {
    const st = state();
    const { code, json } = run(st, ['--root', folder()]);
    assert.equal(code, 0);
    assert.equal(json.stage, 'make-copy');
    assert.deepEqual(json.copy, { repo: `demo/${COPY_NAME}`, exists: false, private: 'unknown', clone: 'none' });
    assert.deepEqual(json.here, { top: 'none', repo: 'none', is_copy: false });
    assert.equal(json.login, 'demo');
    assert.equal(json.template, TEMPLATE);
    assert.deepEqual(json.practice, []);
    assert.equal(json.first, null);
    assert.deepEqual(writes(st), [], 'a look writes nothing');
  });

  it("checks the machine's must-haves as setup does, without the repo's, and gh blocks here", () => {
    const st = state({ signedIn: false });
    const { json } = run(st, ['--root', folder()]);
    const needs = json.must_haves.map((m) => m.need);
    for (const repoNeed of ['a git repository', 'a GitHub repository as origin', 'the base branch known', 'issues switched on']) assert.ok(!needs.includes(repoNeed), repoNeed);
    assert.ok(needs.includes('git') && needs.includes('Node.js 22 or newer') && needs.some((need) => need.startsWith('Claude Code ')));
    const gh = json.must_haves.find((m) => m.need === 'the GitHub CLI, signed in');
    assert.equal(gh.ok, false);
    assert.equal(gh.blocks, true, 'the copy is made with gh, so without it nothing can start');
    assert.equal(json.gh, 'signed out');
    assert.equal(json.login, 'unknown');
  });

  it('open-copy: xp-practice is on GitHub already, cloned here or not', () => {
    const st = state();
    const s = st.read();
    s.repos[`demo/${COPY_NAME}`] = { private: true, template: TEMPLATE };
    writeFileSync(st.file, JSON.stringify(s));
    const empty = folder();
    assert.equal(run(st, ['--root', empty]).json.stage, 'open-copy');
    assert.equal(run(st, ['--root', empty]).json.copy.clone, 'none');
    const holder = folder();
    const clone = join(holder, COPY_NAME);
    mkdirSync(clone);
    git(clone, 'init', '-q', '-b', 'main');
    git(clone, 'remote', 'add', 'origin', `https://github.com/demo/${COPY_NAME}.git`);
    const { json } = run(st, ['--root', holder]);
    assert.equal(json.stage, 'open-copy');
    assert.equal(json.copy.clone, clone, 'its clone in this folder is named, to restart Claude Code in');
  });

  it('seed: in your copy, with practice issues not filed yet', () => {
    const st = state();
    const copy = copyClone(st);
    const { json } = run(st, ['--root', copy]);
    assert.equal(json.stage, 'seed');
    assert.equal(json.here.is_copy, true);
    assert.deepEqual(json.practice.map((p) => [p.file, p.number]), [['01-ticking.md', null], ['02-empty.md', null], ['03-twice.md', null]]);
    assert.deepEqual(json.practice[1].labels, ['enhancement', 'good first issue']);
    assert.equal(json.first, null);
  });

  it('play: every practice issue filed, matched by title, and the first one named for the first quest', () => {
    const st = state();
    const copy = copyClone(st);
    setIssues(st, `demo/${COPY_NAME}`, [
      { number: 4, title: 'Ticking a to-do marks a different one as done', state: 'OPEN' },
      { number: 5, title: "An empty to-do list shows a blank gap instead of saying it's empty", state: 'OPEN' },
      { number: 6, title: 'The filter rules are written out twice', state: 'CLOSED' },
    ]);
    const { json } = run(st, ['--root', copy]);
    assert.equal(json.stage, 'play');
    assert.deepEqual(json.first, { number: 4, title: 'Ticking a to-do marks a different one as done' });
    assert.equal(json.practice[2].state, 'closed', 'a closed one still counts as filed');
  });

  it('done: a pull request closes a practice issue, and one that closes something else does not count', () => {
    const st = state();
    const copy = copyClone(st);
    const issues = Object.values(PRACTICE).map((text, i) => ({ number: i + 1, title: parsePractice(text).title, state: 'OPEN' }));
    setIssues(st, `demo/${COPY_NAME}`, issues, [{ number: 9, url: 'https://github.com/demo/xp-practice/pull/9', isDraft: true, state: 'OPEN', closingIssuesReferences: [{ number: 42 }] }]);
    assert.equal(run(st, ['--root', copy]).json.stage, 'play');
    setIssues(st, `demo/${COPY_NAME}`, issues, [{ number: 7, url: 'https://github.com/demo/xp-practice/pull/7', isDraft: true, state: 'OPEN', closingIssuesReferences: [{ number: 1 }] }]);
    const { json } = run(st, ['--root', copy]);
    assert.equal(json.stage, 'done');
    assert.deepEqual(json.pr, { number: 7, url: 'https://github.com/demo/xp-practice/pull/7', draft: true, state: 'OPEN', closes: [1] });
  });

  it('never takes the template itself, or a repo not made from it, for a copy', () => {
    const st = state();
    const template = copyClone(st, TEMPLATE, { template: null });
    const { json } = run(st, ['--root', template]);
    assert.equal(json.here.is_copy, false);
    assert.equal(json.stage, 'make-copy');
    assert.equal(run(st, ['--root', copyClone(st, 'demo/other', { template: 'demo/something-else' })]).json.here.is_copy, false);
  });
});

describe('tutorial.mjs --make-copy: your copy, from the template', () => {
  it('creates <login>/xp-practice from the template, private, and clones it into the folder', () => {
    const st = state();
    const into = folder();
    const { code, out } = run(st, ['--make-copy', '--into', into]);
    assert.equal(code, 0, out);
    assert.match(out, new RegExp(`^MADE: demo/${COPY_NAME}, private, from ${TEMPLATE}$`, 'm'));
    assert.match(out, /^CLONED: .*xp-practice$/m);
    assert.ok(existsSync(join(into, COPY_NAME, 'practice-issues')));
    const create = writes(st);
    assert.deepEqual(create.map((c) => c.args), [['repo', 'create', `demo/${COPY_NAME}`, '--template', TEMPLATE, '--private', '--clone']]);
    assert.equal(st.read().repos[`demo/${COPY_NAME}`].private, true);
    assert.equal(run(st, ['--root', join(into, COPY_NAME)]).json.stage, 'seed', 'and from its clone, the issues come next');
  });

  it('--public makes it public, and --name gives it another name', () => {
    const st = state();
    const { code } = run(st, ['--make-copy', '--into', folder(), '--name', 'xp-practice-2', '--public']);
    assert.equal(code, 0);
    assert.deepEqual(writes(st)[0].args, ['repo', 'create', 'demo/xp-practice-2', '--template', TEMPLATE, '--public', '--clone']);
  });

  it('makes nothing where the copy exists: exit 4, for reuse or another name', () => {
    const st = state();
    run(st, ['--make-copy', '--into', folder()]);
    const again = folder();
    const { code, out } = run(st, ['--make-copy', '--into', again]);
    assert.equal(code, 4);
    assert.match(out, /^EXISTS: demo\/xp-practice, a copy of the template$/m);
    assert.equal(writes(st).length, 1, 'only the first run created anything');
  });

  it('--reuse clones the copy that exists, and finds a clone already there', () => {
    const st = state();
    run(st, ['--make-copy', '--into', folder()]);
    const elsewhere = folder();
    const first = run(st, ['--make-copy', '--into', elsewhere, '--reuse']);
    assert.equal(first.code, 0, first.out);
    assert.match(first.out, /^CLONED: .*xp-practice$/m);
    const second = run(st, ['--make-copy', '--into', elsewhere, '--reuse']);
    assert.equal(second.code, 0);
    assert.match(second.out, /already there$/m);
    assert.deepEqual(writes(st).map((c) => c.args.slice(0, 2).join(' ')), ['repo create', 'repo clone'], 'one clone, made once');
  });

  it("stops rather than write where it can't: gh signed out, a folder in the way, nothing to reuse", () => {
    assert.equal(run(state({ signedIn: false }), ['--make-copy', '--into', folder()]).code, 2);
    const st = state();
    const into = folder();
    mkdirSync(join(into, COPY_NAME));
    const blocked = run(st, ['--make-copy', '--into', into]);
    assert.equal(blocked.code, 2);
    assert.match(blocked.out, /^STOP: .*is there already/m);
    assert.equal(run(st, ['--make-copy', '--into', folder(), '--reuse']).code, 2);
    assert.deepEqual(writes(st), []);
  });
});

describe('tutorial.mjs --seed: the practice issues, filed once', () => {
  it('files each one in order, with its title, body and the labels the copy has, and names the first', () => {
    const st = state({ defaultLabels: ['bug', 'enhancement'] });
    const copy = copyClone(st);
    const { code, out } = run(st, ['--seed', '--root', copy]);
    assert.equal(code, 0, out);
    assert.deepEqual(out.trim().split('\n'), [
      'FILED: #1 · Ticking a to-do marks a different one as done',
      "FILED: #2 · An empty to-do list shows a blank gap instead of saying it's empty · without good first issue, which demo/xp-practice has no label for",
      'FILED: #3 · The filter rules are written out twice',
      'FIRST: #1 · Ticking a to-do marks a different one as done',
    ]);
    const filed = st.read().issues[`demo/${COPY_NAME}`];
    assert.deepEqual(filed.map((i) => i.labels), [['bug'], ['enhancement'], []]);
    assert.equal(filed[0].body, '> A practice issue.\n\n**Ticking the first marks the second.**\n', 'the body is the file below its front matter');
  });

  it('a rerun files nothing twice: what is there, open or closed, is kept by its title', () => {
    const st = state();
    const copy = copyClone(st);
    setIssues(st, `demo/${COPY_NAME}`, [{ number: 1, title: 'Ticking a to-do marks a different one as done', state: 'CLOSED' }]);
    const first = run(st, ['--seed', '--root', copy]);
    assert.match(first.out, /^KEPT: #1 · Ticking/m);
    assert.match(first.out, /^FILED: #2 · An empty/m);
    const again = run(st, ['--seed', '--root', copy]);
    assert.equal(again.code, 0);
    assert.deepEqual(again.out.trim().split('\n').map((l) => l.split(':')[0]), ['KEPT', 'KEPT', 'KEPT', 'FIRST']);
    assert.equal(st.read().calls.filter((c) => c.args[0] === 'issue' && c.args[1] === 'create').length, 2);
    assert.equal(run(st, ['--root', copy]).json.stage, 'play');
  });

  it('files nothing outside a copy of the template', () => {
    const st = state();
    const out = run(st, ['--seed', '--root', copyClone(st, TEMPLATE, { template: null })]);
    assert.equal(out.code, 2);
    assert.match(out.out, /^STOP: .*not a clone of a copy/m);
    assert.deepEqual(writes(st), []);
  });
});

describe('tutorial.mjs: its practice files and its calls', () => {
  it('reads a practice file: title and labels from the front matter, the body below it', () => {
    assert.deepEqual(parsePractice('---\ntitle: A thing\nlabels: bug, good first issue\n---\nBody.\n'), { title: 'A thing', labels: ['bug', 'good first issue'], body: 'Body.\n' });
    assert.deepEqual(parsePractice('---\r\ntitle: A thing\r\nlabels:\r\n---\r\nBody.\r\n').labels, []);
    assert.equal(parsePractice('---\nlabels: bug\n---\nNo title.\n'), null);
    assert.equal(parsePractice('No front matter.\n'), null);
  });

  it('reads the template link as gh answers it, by its parts, with no nameWithOwner in it', () => {
    // gh repo view swinoy/xp-practice --json templateRepository, on the first real copy (2026-12-16, gh 2.103.3):
    const real = JSON.parse('{"templateRepository":{"id":"R_kgDOVtOkzg","name":"xp-demo","owner":{"id":"MDQ6VXNlcjI4Njg5MjQy","login":"swinoy"}}}');
    assert.equal(templateOf(real.templateRepository), TEMPLATE);
    assert.equal(templateOf({ nameWithOwner: 'demo/thing' }), 'demo/thing');
    assert.equal(templateOf(null), null);
    assert.equal(templateOf({ name: 'xp-demo' }), null, 'without an owner it names nothing');
  });

  it('exits 1 on a mistake in the call', () => {
    const st = state();
    for (const args of [[], ['--root'], ['--root', 'x', '--seed', '--make-copy'], ['--make-copy'], ['--make-copy', '--into', 'x', '--root', 'y'], ['--seed'], ['--root', 'x', '--public'], ['--make-copy', '--into', 'x', '--name', '../up'], ['--frobnicate']]) {
      assert.equal(run(st, args).code, 1, args.join(' '));
    }
  });
});
