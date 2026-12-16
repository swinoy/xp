#!/usr/bin/env node
// probe.mjs: what this repo is, for setup. Read-only. One JSON object on stdout, every key present.
//
//   node probe.mjs --root <repo>
//
// Setup never asks what it can measure, and never guesses what it can't: a value is what git, gh or the
// file system said; `none` means the thing can't exist here (no remote, so no GitHub repo); `unknown`
// means a look was tried and couldn't finish (gh signed out, a request that failed). A missing key would
// read the same as "didn't look", so no key is ever missing.
//
// It only asks: git and gh get questions, never a change, and every candidate it reports is a proposal
// that setup shows you with its evidence, never a fact until you say OK.
//
// Exit codes: 0 with the answer; 1 for a mistake in the call. A failed look is a value, never an exit.
//
// Ported from the author's earlier plugin's probe, cut to what setup needs: the must-haves, the five
// facts' candidates with their evidence, the queue's candidates, and any facts file already there.

import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, readFileSync, statSync } from 'node:fs';
import { delimiter, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isEntryPoint } from './entry.mjs';
import { cloneFactsFile, configDir, gitPlaces } from './facts.mjs';

/** The protected paths every repo starts with (D45): secrets, CI, and the facts themselves. */
export const PROTECTED_DEFAULTS = Object.freeze(['.env*', '.github/workflows/**', '.claude/xp.md']);

const QUIET = { GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1' };

/**
 * The file `name` runs as. A full path is itself, where it exists. On Windows, the first `.exe`, `.cmd` or
 * `.bat` on PATH, since a program can be a shim there, as an npm-installed `claude.cmd` is, which Node won't
 * start by name; elsewhere, the name.
 */
function onPath(name) {
  if (isAbsolute(name)) return existsSync(name) ? name : null;
  if (process.platform !== 'win32') return name;
  for (const dir of (process.env.PATH ?? '').split(delimiter).filter(Boolean)) {
    for (const ext of ['.exe', '.cmd', '.bat']) if (existsSync(join(dir, name + ext))) return join(dir, name + ext);
  }
  return null;
}

/**
 * A command's answer, `{ ok, out, err, missing }`, never a throw. A Windows shim runs through cmd, every
 * word quoted; no word here carries a `"` or a `%`, which cmd would still read, and one that did is refused.
 */
export function ask(name, args, root) {
  const file = onPath(name);
  if (!file) return { ok: false, out: '', err: `${name} is not on PATH`, missing: true };
  let run = [file, args, {}];
  if (/\.(?:cmd|bat)$/i.test(file)) {
    if (args.some((a) => /["%]/.test(a))) return { ok: false, out: '', err: `${name}: a word cmd would read`, missing: false };
    run = [process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${[file, ...args].map((a) => `"${a}"`).join(' ')}"`], { windowsVerbatimArguments: true }];
  }
  const r = spawnSync(run[0], run[1], { cwd: root, encoding: 'utf8', timeout: 30_000, windowsHide: true, env: { ...process.env, ...QUIET }, ...run[2] });
  if (r.error) return { ok: false, out: '', err: r.error.message, missing: r.error.code === 'ENOENT' };
  return { ok: r.status === 0, out: String(r.stdout ?? '').trim(), err: String(r.stderr ?? '').trim(), missing: false };
}

const json = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** The lowest Claude Code xp runs on: the plugin manifest's `engines` floor, `>=x.y.z`, or null without one. */
export function claudeFloor(manifest = fileURLToPath(new URL('../.claude-plugin/plugin.json', import.meta.url))) {
  try {
    return /^>=\s*(\d+\.\d+\.\d+)$/.exec(JSON.parse(readFileSync(manifest, 'utf8')).engines?.['claude-code'] ?? '')?.[1] ?? null;
  } catch {
    return null;
  }
}

/** Whether version `v` is `floor` or newer, both x.y.z, compared as numbers. */
export function atLeast(v, floor) {
  const [a, b] = [v, floor].map((s) => s.split('.').map(Number));
  const i = a.findIndex((n, k) => n !== b[k]);
  return i === -1 || a[i] > b[i];
}

/**
 * The version of the Claude Code running this, which names its own executable in CLAUDE_CODE_EXECPATH, or
 * else of the `claude` on PATH; `unknown` when neither answers. The running one comes first because it is
 * the one that loads xp: the desktop app carries its own, which can differ from the one on PATH.
 */
export function claudeVersion(root) {
  const version = (name) => /^\d+\.\d+\.\d+/.exec(ask(name, ['--version'], root).out)?.[0];
  const running = process.env.CLAUDE_CODE_EXECPATH;
  return (running && isAbsolute(running) && version(running)) || version('claude') || 'unknown';
}

/** A remote's address with any user name, password or token taken out, so it can be shown. */
export function shownRemote(url) {
  return url.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^@/]*@/i, '$1');
}

/** `owner/name` from a GitHub address, or null for any other host. */
export function githubRepo(url) {
  return /^(?:https?:\/\/(?:[^@/]*@)?|ssh:\/\/git@|git@)github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i.exec(url)?.[1] ?? null;
}

// ---------------------------------------------------------------------------------------------------
// The five facts' candidates
// ---------------------------------------------------------------------------------------------------

/** What `node --test` runs when given no files: every file named like a test, outside node_modules. */
const NODE_TEST_NAME = /(?:^|\/)(?:[^/]+[._-]test|test-[^/]+|test)\.[cm]?js$|(?:^|\/)test\/(?:[^/]+\/)*[^/]+\.[cm]?js$/;
/** A CI step that runs checks, in the commands stacks commonly use. */
const CHECK_STEP = /\b(?:npm (?:test|run (?:test|check|lint|verify|ci)\b)|(?:pnpm|yarn|bun) (?:run )?(?:test|check)\b|node --test|pytest|tox\b|cargo test|go test|rspec|make (?:test|check)\b|mvn\b.*\b(?:test|verify)\b|\.?\/?gradlew? (?:test|check)\b|dotnet test|mix test|phpunit|composer test)/;
const UMBRELLA = ['gate', 'check', 'verify', 'ci', 'validate', 'test:all'];
const NPM_PLACEHOLDER = /no test specified/;

/** The commands that could be the gate, each with where it was found; the first source wins a repeat. */
function gateCandidates(root, tracked) {
  const found = [];
  const add = (command, from) => {
    if (!found.some((c) => c.command === command)) found.push({ command, from });
  };
  let pkg = 'none';
  if (existsSync(join(root, 'package.json'))) {
    const manifest = json(readFileSync(join(root, 'package.json'), 'utf8'));
    pkg = manifest && typeof manifest === 'object' ? 'readable' : 'unreadable';
    const scripts = manifest?.scripts && typeof manifest.scripts === 'object' ? manifest.scripts : {};
    const pm = existsSync(join(root, 'pnpm-lock.yaml'))
      ? 'pnpm'
      : existsSync(join(root, 'yarn.lock'))
        ? 'yarn'
        : existsSync(join(root, 'bun.lock')) || existsSync(join(root, 'bun.lockb'))
          ? 'bun'
          : String(manifest?.packageManager ?? 'npm').split('@')[0] || 'npm';
    const run = (name) => (pm === 'npm' ? (name === 'test' ? 'npm test' : `npm run ${name}`) : `${pm} run ${name}`);
    const umbrellas = UMBRELLA.filter((n) => typeof scripts[n] === 'string');
    for (const n of umbrellas) add(run(n), `package.json's "${n}" script`);
    if (!umbrellas.length && typeof scripts.test === 'string' && !NPM_PLACEHOLDER.test(scripts.test)) add(run('test'), 'package.json\'s "test" script');
  }
  for (const file of tracked.filter((f) => /^\.github\/workflows\/[^/]+\.ya?ml$/i.test(f))) {
    let text = '';
    try {
      text = readFileSync(join(root, file), 'utf8');
    } catch {
      continue;
    }
    for (const m of text.matchAll(/^\s*(?:-\s*)?run:\s*(.+?)\s*$/gm)) {
      const step = m[1].replace(/\s+#.*$/, '');
      if (!/^[|>]/.test(step) && !step.includes('${{') && CHECK_STEP.test(step)) add(step, file);
    }
  }
  if (!found.length) {
    const stack = [
      ['Cargo.toml', 'cargo test'],
      ['go.mod', 'go test ./...'],
      ['mix.exs', 'mix test'],
      ['pytest.ini', 'pytest'],
      ['tox.ini', 'tox'],
    ];
    for (const [file, command] of stack) if (tracked.includes(file)) add(command, `${file} in the repo's root`);
    const makefile = tracked.includes('Makefile') ? readFileSync(join(root, 'Makefile'), 'utf8') : '';
    for (const target of ['check', 'test']) if (new RegExp(`^${target}:`, 'm').test(makefile)) add(`make ${target}`, `the Makefile's ${target} target`);
  }
  if (!found.length) {
    const named = tracked.find((f) => NODE_TEST_NAME.test(f) && !f.split('/').includes('node_modules'));
    if (named) add('node --test', `${named}, a file node --test runs by default`);
  }
  return { candidates: found, packageJson: pkg };
}

/** Folders whose files a quest shouldn't change unasked, beyond the defaults, from the folders git tracks. */
function protectedCandidates(tracked) {
  const kinds = [
    [/^(?:migrations?|migrate)$/i, 'database migrations'],
    [/^(?:infra|infrastructure|terraform|k8s|kubernetes|helm|ansible)$/i, 'infrastructure'],
    [/^(?:auth|authentication|authorization|authn|authz)$/i, 'authentication'],
  ];
  const found = [];
  const folders = new Set(tracked.flatMap((f) => f.split('/').slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join('/'))));
  for (const folder of [...folders].sort()) {
    const name = folder.split('/').pop();
    const kind = kinds.find(([re]) => re.test(name));
    if (kind && folder.split('/').length <= 4 && !found.some((c) => folder.startsWith(`${c.glob.slice(0, -3)}/`))) {
      found.push({ glob: `${folder}/**`, from: `a folder of ${kind[1]}` });
    }
  }
  return found.slice(0, 8);
}

/** A backlog the repo already keeps, by its shape: a `*backlog*.md` file, or a folder of dated entries. */
function backlogOf(root, tracked) {
  const file = tracked.find((f) => /^(?:docs\/)?[^/]*backlog[^/]*\.md$/i.test(f));
  if (file) return file;
  const folder = tracked.map((f) => /^((?:docs\/)?[^/]*backlog[^/]*)\/\d{4}-\d{2}-\d{2}-[^/]+\.md$/i.exec(f)?.[1]).find(Boolean);
  return folder ? `${folder}/` : 'none';
}

/**
 * Narrower queues than every open issue: a ready label, a dated milestone, a column of a board linked to the
 * repo. `boards` is what gh listed for the repo, or null where it couldn't list them.
 */
function queueCandidates(repo, root, boards) {
  const found = [];
  const labels = ask('gh', ['label', 'list', '--repo', repo, '--json', 'name', '--limit', '200'], root);
  const milestones = ask('gh', ['api', `repos/${repo}/milestones?state=open&per_page=100`], root);
  if (!labels.ok || !milestones.ok) return { candidates: 'unknown', note: 'gh could not list the labels or milestones' };
  for (const { name } of json(labels.out) ?? []) {
    if (/^(?:status[:/ ] ?)?(?:ready(?:[ -]for[ -](?:dev|development|work))?|up next|next|todo|to do)$/i.test(name ?? '')) found.push({ queue: `label:${name}`, from: `the label "${name}"` });
  }
  const dated = (json(milestones.out) ?? []).filter((m) => m?.due_on).sort((a, b) => String(a.due_on).localeCompare(String(b.due_on)));
  if (dated.length) found.push({ queue: 'milestone', from: `${dated.length} open milestone${dated.length === 1 ? '' : 's'} with a due date, the next "${dated[0].title}" due ${String(dated[0].due_on).slice(0, 10)}` });
  if (boards === null) return { candidates: found, note: 'boards unknown: gh could not list the boards linked to the repo' };
  const owner = repo.split('/')[0];
  for (const board of boards.filter((b) => b && !b.closed).slice(0, 5)) {
    const fields = ask('gh', ['project', 'field-list', String(board.number), '--owner', owner, '--format', 'json'], root);
    if (!fields.ok) {
      const scope = /scope/i.test(fields.err);
      return { candidates: found, note: scope ? 'boards unknown: gh needs the read:project scope (gh auth refresh -s read:project)' : 'boards unknown: gh could not read a board' };
    }
    const status = (json(fields.out)?.fields ?? []).find((f) => /^status$/i.test(f?.name ?? ''));
    for (const option of status?.options ?? []) {
      if (/\b(?:ready|next|todo|to do)\b/i.test(option?.name ?? '')) found.push({ queue: `board:${board.number}/${option.name}`, from: `the "${option.name}" column of the board "${board.title}"` });
    }
  }
  return { candidates: found, note: 'none' };
}

// ---------------------------------------------------------------------------------------------------
// What setup's offers need
// ---------------------------------------------------------------------------------------------------

/**
 * Who merges into the base: `rule` says whether GitHub requires a pull request there, from the branch's
 * rulesets, then its classic protection, which only an admin can read; `unavailable` where GitHub's plan
 * offers neither (a private repo on GitHub Free, which GitHub's refusal names). `you` is your permission on
 * the repo, as gh says it. Only GET requests.
 */
function mergesInto(repo, base, you, root) {
  if (['none', 'unknown'].includes(base)) return { rule: 'unknown', you };
  const rules = ask('gh', ['api', `repos/${repo}/rules/branches/${base}`], root);
  if (rules.ok && (json(rules.out) ?? []).some((r) => r?.type === 'pull_request')) return { rule: true, you };
  const plan = !rules.ok && /upgrade to github pro|make this repository public/i.test(`${rules.out}\n${rules.err}`);
  if (!rules.ok && !plan) return { rule: 'unknown', you };
  const branch = ask('gh', ['api', `repos/${repo}/branches/${base}`], root);
  if (!branch.ok) return { rule: 'unknown', you };
  if (json(branch.out)?.protected !== true) return { rule: plan ? 'unavailable' : false, you };
  const protection = you === 'admin' ? ask('gh', ['api', `repos/${repo}/branches/${base}/protection`], root) : null;
  return { rule: protection?.ok ? Boolean(json(protection.out)?.required_pull_request_reviews) : 'unknown', you };
}

/**
 * The first sign that this repo runs as an app, with where it was found, or `none`: a dev or start script,
 * a web page, or a stack's own entry point. It only decides whether setup names `/run-skill-generator`.
 */
function appOf(root, tracked) {
  const manifest = tracked.includes('package.json') ? json(readFileSync(join(root, 'package.json'), 'utf8')) : null;
  const scripts = manifest?.scripts && typeof manifest.scripts === 'object' ? manifest.scripts : {};
  const script = ['dev', 'start', 'serve', 'preview'].find((n) => typeof scripts[n] === 'string');
  if (script) return `package.json's "${script}" script`;
  const signs = [
    [/^(?:public\/|src\/)?index\.html$/, 'a web page'],
    [/^manage\.py$/, 'a Django project'],
    [/^config\.ru$/, 'a Rack app'],
    [/^(?:docker-)?compose\.ya?ml$/, 'a compose file'],
    [/^Procfile$/, 'a Procfile'],
    [/^(?:cmd\/[^/]+\/)?main\.go$/, 'a Go program'],
    [/^src\/main\.rs$/, 'a Rust program'],
  ];
  for (const [re, what] of signs) {
    const file = tracked.find((f) => re.test(f));
    if (file) return `${file}, ${what}`;
  }
  return 'none';
}

/**
 * The settings file that sets a status line here, `user`, `project` or `local`, or `none`; `unknown` where
 * one that exists isn't JSON, since setup never writes past what it couldn't read.
 */
function statusLineOf(root) {
  const files = [['user', join(configDir(), 'settings.json')], ['project', join(root, '.claude', 'settings.json')], ['local', join(root, '.claude', 'settings.local.json')]];
  let unreadable = false;
  for (const [where, file] of files) {
    if (!existsSync(file)) continue;
    let settings;
    try {
      settings = json(readFileSync(file, 'utf8'));
    } catch {
      settings = undefined;
    }
    if (!settings || typeof settings !== 'object') unreadable = true;
    else if (settings.statusLine) return where;
  }
  return unreadable ? 'unknown' : 'none';
}

/**
 * Claude Code's sandbox, as the commands setup runs meet it (D52): `on` where Claude Code runs them inside
 * it, which sets `SANDBOX_RUNTIME=1` there, and whether git's worktrees folder can be written from here:
 * `writable` (or not made yet, where git's own folder can be), `read-only`, or `unknown` outside a repo. The
 * sandbox keeps that folder read-only, so a quest's build can't make its worktree there.
 */
export function sandboxOf(common, env = process.env) {
  const on = env.SANDBOX_RUNTIME === '1';
  if (!common) return { on, worktrees: 'unknown' };
  const folder = join(common, 'worktrees');
  try {
    accessSync(existsSync(folder) ? folder : common, constants.W_OK);
    return { on, worktrees: 'writable' };
  } catch {
    return { on, worktrees: 'read-only' };
  }
}

// ---------------------------------------------------------------------------------------------------
// The whole look
// ---------------------------------------------------------------------------------------------------

/** Everything setup needs to know about the repo at `root`, as one object with every key present. */
export function probe(root) {
  const out = { root };
  const gitVersion = ask('git', ['--version'], root);
  out.git = gitVersion.ok ? gitVersion.out.replace(/^git version\s*/, '') : 'unknown';
  const top = gitVersion.ok ? ask('git', ['rev-parse', '--show-toplevel'], root) : null;
  out.is_git = gitVersion.ok ? top.ok : 'unknown';
  const isGit = out.is_git === true;
  const g = (...args) => ask('git', ['-C', root, ...args], root);
  const url = isGit ? g('config', '--get', 'remote.origin.url') : null;
  out.origin = !isGit ? 'unknown' : url.ok ? shownRemote(url.out) : 'none';
  out.repo = out.origin === 'none' ? 'none' : (url?.ok && githubRepo(url.out)) || 'unknown';
  const head = isGit && url.ok ? g('symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD') : null;
  out.base_branch = out.origin === 'none' ? 'none' : head?.ok && head.out.startsWith('origin/') && g('rev-parse', '--verify', '-q', `refs/remotes/${head.out}`).ok ? head.out.slice('origin/'.length) : 'unknown';
  const auth = ask('gh', ['auth', 'status'], root);
  out.gh = auth.missing ? 'missing' : auth.ok ? 'signed in' : 'signed out';
  const github = !['none', 'unknown'].includes(out.repo) && out.gh === 'signed in';
  let view = github ? ask('gh', ['repo', 'view', out.repo, '--json', 'hasIssuesEnabled,projectsV2,viewerPermission'], root) : null;
  const boards = view?.ok ? (json(view.out)?.projectsV2?.Nodes ?? null) : null;
  if (github && !view.ok) view = ask('gh', ['repo', 'view', out.repo, '--json', 'hasIssuesEnabled,viewerPermission'], root);
  const viewed = view?.ok ? json(view.out) : null;
  out.issues = out.repo === 'none' ? 'none' : (viewed?.hasIssuesEnabled ?? 'unknown');
  const you = out.repo === 'none' ? 'none' : typeof viewed?.viewerPermission === 'string' ? viewed.viewerPermission.toLowerCase() : 'unknown';
  out.merges = github ? mergesInto(out.repo, out.base_branch, you, root) : { rule: out.repo === 'none' ? 'none' : 'unknown', you };
  out.node = process.version;
  out.claude = claudeVersion(root);

  const tracked = isGit ? g('ls-files', '-z').out.split('\0').filter(Boolean) : [];
  const places = isGit ? gitPlaces(root) : null;
  const trackedAt = (dir) => (existsSync(join(dir, '.claude', 'xp.md')) ? (ask('git', ['-C', dir, 'ls-files', '--error-unmatch', '--', '.claude/xp.md'], root).ok ? 'tracked' : 'untracked') : 'absent');
  out.facts_file = {
    checkout: isGit ? trackedAt(root) : existsSync(join(root, '.claude', 'xp.md')) ? 'untracked' : 'absent',
    main_checkout: places?.main ? trackedAt(places.main) : 'none',
    clone: places ? (existsSync(cloneFactsFile(places.common)) ? 'present' : 'absent') : 'none',
    origin: out.base_branch === 'none' || out.base_branch === 'unknown' ? out.base_branch : g('cat-file', '-e', `origin/${out.base_branch}:.claude/xp.md`).ok ? 'present' : 'absent',
  };

  const gate = gateCandidates(root, tracked);
  out.gate_candidates = gate.candidates;
  out.package_json = gate.packageJson;
  const queue = github ? queueCandidates(out.repo, root, boards) : { candidates: 'unknown', note: out.repo === 'none' || out.repo === 'unknown' ? 'no GitHub repository to read' : 'gh is not signed in' };
  out.queue_candidates = queue.candidates;
  out.queue_note = queue.note;
  out.protected_defaults = [...PROTECTED_DEFAULTS];
  out.protected_candidates = protectedCandidates(tracked);
  out.backlog = backlogOf(root, tracked);
  const ignoredBy = (path) => {
    if (!isGit) return 'unknown';
    const r = spawnSync('git', ['-C', root, 'check-ignore', '-q', '--', path], { encoding: 'utf8', timeout: 30_000, windowsHide: true });
    return r.error ? 'unknown' : r.status === 0 ? true : r.status === 1 ? false : 'unknown';
  };
  out.ignored = { '.worktrees/': ignoredBy('.worktrees/'), '.claude/xp.md': ignoredBy('.claude/xp.md') };
  out.claude_md = ['CLAUDE.md', '.claude/CLAUDE.md'].find((f) => existsSync(join(root, f))) ?? 'none';
  out.app = appOf(root, tracked);
  out.status_line = statusLineOf(root);
  out.sandbox = sandboxOf(places?.common);
  out.must_haves = mustHaves(out);
  return out;
}

/**
 * What xp needs, each with whether it's there, whether it stops setup, and who can fix it, with how. On
 * Windows, git must be Git for Windows (its version says `.windows.`), which brings the Git Bash that
 * Claude Code runs xp's bash blocks in.
 */
export function mustHaves(p, platform = process.platform) {
  const major = Number(/^v(\d+)/.exec(p.node)?.[1] ?? 0);
  const github = !['none', 'unknown'].includes(p.repo);
  const floor = claudeFloor() ?? '0.0.0';
  const known = p.claude !== 'unknown';
  const windows = platform === 'win32' && p.git !== 'unknown';
  const list = [
    { need: 'git', ok: p.git !== 'unknown', blocks: true, evidence: p.git, fix: { by: 'you', step: 'install git' } },
    ...(windows ? [{ need: 'Git for Windows', ok: /\.windows\./.test(p.git), blocks: true, evidence: `git ${p.git}`, fix: { by: 'you', step: 'install Git for Windows, from git-scm.com' } }] : []),
    { need: 'a git repository', ok: p.is_git === true, blocks: true, evidence: p.root, fix: { by: 'you', step: 'run setup inside a clone of your GitHub repository' } },
    { need: 'a GitHub repository as origin', ok: github, blocks: true, evidence: `origin: ${p.origin}`, fix: { by: 'you', step: 'add your GitHub repository as the remote named origin' } },
    { need: 'the base branch known', ok: !['none', 'unknown'].includes(p.base_branch), blocks: true, evidence: `origin's HEAD: ${p.base_branch}`, fix: { by: 'xp', run: 'git remote set-head origin --auto' } },
    { need: 'Node.js 22 or newer', ok: major >= 22, blocks: true, evidence: p.node, fix: { by: 'you', step: 'install Node.js 22 or newer' } },
    { need: `Claude Code ${floor} or newer`, ok: known && atLeast(p.claude, floor), blocks: known, evidence: `Claude Code: ${p.claude}`, fix: { by: 'you', step: known ? 'update Claude Code (claude update, or update the desktop app), then run setup again' : `check that claude --version says ${floor} or newer` } },
    { need: 'the GitHub CLI, signed in', ok: p.gh === 'signed in', blocks: false, evidence: `gh: ${p.gh}`, fix: { by: 'you', step: p.gh === 'missing' ? 'install the GitHub CLI, then gh auth login' : 'gh auth login' } },
    { need: 'issues switched on', ok: p.issues === true, blocks: false, evidence: `issues: ${p.issues}`, fix: p.issues === false ? { by: 'xp', run: `gh repo edit ${p.repo} --enable-issues` } : { by: 'you', step: 'sign in with gh, so xp can check' } },
  ];
  return list.map((m) => (m.ok ? { need: m.need, ok: true, blocks: m.blocks, evidence: m.evidence } : m));
}

function main(argv) {
  if (argv.length !== 2 || argv[0] !== '--root' || !argv[1]) {
    process.stderr.write('probe.mjs: usage: probe.mjs --root <repo>\n');
    return 1;
  }
  const root = resolve(argv[1]);
  let isDir = false;
  try {
    isDir = statSync(root).isDirectory();
  } catch {
    // said below
  }
  if (!isDir) {
    process.stderr.write(`probe.mjs: --root names ${root}, which is not a folder\n`);
    return 1;
  }
  process.stdout.write(`${JSON.stringify(probe(root), null, 2)}\n`);
  return 0;
}

if (isEntryPoint(import.meta.url)) process.exitCode = main(process.argv.slice(2));
