// The probe, plugins/xp/scripts/probe.mjs: setup's read-only look at a repo. It reaches GitHub through gh, so
// here gh and claude are stand-ins first on the child process's PATH, which answer from a table and log
// every call, so a test can see the probe only ever asked. git is the real one, on fixture repos. The
// Claude Code running the tests names itself in CLAUDE_CODE_EXECPATH, which the probe asks first, so every
// run here drops it, and a test that wants one plants its own.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

import { PLUGIN, commitAll, fixtureRepo, git, which } from './lib/repo.mjs';

const SCRIPT = join(PLUGIN, 'scripts', 'probe.mjs');
const base = mkdtempSync(join(tmpdir(), 'xp-probe-'));
after(() => rmSync(base, { recursive: true, force: true }));
const repos = [];
after(() => repos.forEach((r) => rmSync(r, { recursive: true, force: true })));

// The stand-in: one script that answers as `gh` or `claude` from a table of { match, stdout, exit } rows.
const STUB = join(base, 'stub.cjs');
writeFileSync(
  STUB,
  `const fs = require('fs');
const [tool, ...args] = process.argv.slice(2);
fs.appendFileSync(process.env.XP_STUB_LOG, JSON.stringify([tool, ...args]) + '\\n');
const rows = JSON.parse(fs.readFileSync(process.env.XP_STUB_TABLE, 'utf8'))[tool] || [];
const row = rows.find((r) => new RegExp(r.match).test(args.join(' ')));
if (!row) { process.stderr.write('stand-in ' + tool + ': no answer for ' + args.join(' ') + '\\n'); process.exit(1); }
process.stdout.write(row.stdout || '');
process.stderr.write(row.stderr || '');
process.exit(row.exit || 0);
`,
);

/** A folder holding stand-ins for `tools`, named as each platform runs them: a `.cmd` shim on Windows. */
let n = 0;
function standIns(tools, extra = {}) {
  const dir = join(base, `bin-${++n}`);
  mkdirSync(dir);
  for (const tool of tools) {
    if (process.platform === 'win32') {
      writeFileSync(join(dir, `${tool}.cmd`), `@"${process.execPath}" "${STUB}" ${tool} %*\r\n`);
    } else {
      writeFileSync(join(dir, tool), `#!/bin/sh\nexec "${process.execPath}" "${STUB}" ${tool} "$@"\n`);
      chmodSync(join(dir, tool), 0o755);
    }
  }
  for (const [name, target] of Object.entries(extra)) {
    // a program passed through, such as git, where the rest of PATH must stay out of reach
    if (process.platform === 'win32') writeFileSync(join(dir, `${name}.cmd`), `@"${target}" %*\r\n`);
    else {
      writeFileSync(join(dir, name), `#!/bin/sh\nexec "${target}" "$@"\n`);
      chmodSync(join(dir, name), 0o755);
    }
  }
  return dir;
}

/** The gh answers for a signed-in GitHub repo, `demo/todo`; `over` replaces rows by tool. */
const GITHUB = {
  gh: [
    { match: '^auth status$', stdout: 'Logged in to github.com\n' },
    { match: '^repo view demo/todo --json hasIssuesEnabled,projectsV2,viewerPermission$', stdout: JSON.stringify({ hasIssuesEnabled: true, projectsV2: { Nodes: [{ number: 3, title: 'Roadmap', closed: false }] }, viewerPermission: 'ADMIN' }) },
    { match: '^api repos/demo/todo/rules/branches/main$', stdout: JSON.stringify([{ type: 'pull_request', parameters: {} }]) },
    { match: '^label list --repo demo/todo', stdout: JSON.stringify([{ name: 'bug' }, { name: 'ready' }, { name: 'Ready for dev' }]) },
    { match: '^api repos/demo/todo/milestones\\?state=open&per_page=100$', stdout: JSON.stringify([{ title: 'later', due_on: null }, { title: 'v1', due_on: '2026-12-01T08:00:00Z' }]) },
    { match: '^project field-list 3 --owner demo --format json$', stdout: JSON.stringify({ fields: [{ name: 'Title' }, { name: 'Status', options: [{ name: 'Todo' }, { name: 'In progress' }, { name: 'Done' }] }] }) },
  ],
  claude: [{ match: '^--version$', stdout: '2.1.999 (Claude Code)\n' }],
};

/** A configuration folder with no settings in it, so no run here reads the settings of whoever runs the tests. */
const NO_CONFIG = join(base, 'no-config');
mkdirSync(NO_CONFIG);

/**
 * This process's environment without PATH, without the running Claude Code's own path, and without the mark
 * its sandbox sets, so no answer here depends on where the tests run.
 */
const inherited = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^path$/i.test(k) && k !== 'CLAUDE_CODE_EXECPATH' && k !== 'SANDBOX_RUNTIME'));

/** Runs the probe on `root` with `bin` first on PATH and `extra` in its environment, answering from `table`. */
function probe(root, table = GITHUB, bin = standIns(['gh', 'claude']), extra = {}) {
  const log = join(base, `calls-${++n}.jsonl`);
  const tableFile = join(base, `table-${n}.json`);
  writeFileSync(tableFile, JSON.stringify(table));
  writeFileSync(log, '');
  const r = spawnSync(process.execPath, [SCRIPT, '--root', root], {
    encoding: 'utf8',
    timeout: 120_000,
    env: { ...inherited(), PATH: `${bin}${delimiter}${process.env.PATH ?? process.env.Path ?? ''}`, XP_STUB_LOG: log, XP_STUB_TABLE: tableFile, GH_TOKEN: '', GITHUB_TOKEN: '', CLAUDE_CONFIG_DIR: NO_CONFIG, ...extra },
  });
  assert.equal(r.status, 0, r.stderr);
  const calls = readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return { answer: JSON.parse(r.stdout), calls };
}

/** A repo on `main` whose origin answers for `url` from a bare repo beside it, pushed, with origin's HEAD set. */
function githubRepo(files = {}, { url = 'https://github.com/demo/todo.git', head = true } = {}) {
  const dir = fixtureRepo('xp-probe-repo-');
  repos.push(dir);
  for (const [rel, text] of Object.entries({ 'README.md': '# todo\n', ...files })) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  commitAll(dir, 'a tiny repo');
  const bare = `${dir}-origin.git`;
  repos.push(bare);
  git(dir, 'init', '-q', '--bare', bare);
  git(dir, 'remote', 'add', 'origin', url);
  git(dir, 'config', `url.${bare.replace(/\\/g, '/')}.insteadOf`, url);
  git(dir, 'push', '-q', 'origin', 'main');
  if (head) git(dir, 'remote', 'set-head', 'origin', 'main');
  return dir;
}

const READ_ONLY = /^(?:auth status|repo view|label list|api repos\/[\w.-]+\/[\w.-]+\/(?:milestones\?state=open&per_page=100|rules\/branches\/[\w.\/-]+|branches\/[\w.\/-]+)$|project field-list)\b/;

describe('probe.mjs: a GitHub repo, read and never changed', () => {
  const root = githubRepo({
    'package.json': JSON.stringify({ name: 'todo', scripts: { check: 'npm run lint && npm test', lint: 'eslint .', test: 'node --test' } }),
    '.github/workflows/ci.yml': 'on: [pull_request]\njobs:\n  check:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm ci\n      - run: npm run check\n      - run: npm test # again\n      - run: echo ${{ github.sha }} && npm test\n',
    'db/migrate/001_init.sql': 'create table todos (id int);\n',
    'src/auth/session.js': '// sessions\n',
    'docs/backlog.md': '# Backlog\n',
    '.gitignore': '.worktrees/\n',
  });
  const { answer, calls } = probe(root);

  it('names the repo, its base branch, gh, issues, node and Claude Code', () => {
    assert.equal(answer.origin, 'https://github.com/demo/todo.git');
    assert.equal(answer.repo, 'demo/todo');
    assert.equal(answer.base_branch, 'main');
    assert.equal(answer.gh, 'signed in');
    assert.equal(answer.issues, true);
    assert.equal(answer.claude, '2.1.999');
    assert.equal(answer.node, process.version);
    assert.ok(answer.must_haves.every((m) => m.ok), JSON.stringify(answer.must_haves));
  });

  it("says who merges: GitHub's rule on the base, from its rulesets, and your permission", () => {
    assert.deepEqual(answer.merges, { rule: true, you: 'admin' });
  });

  it('lists every gate candidate with where it was found, the umbrella script before the CI steps', () => {
    assert.deepEqual(answer.gate_candidates, [
      { command: 'npm run check', from: 'package.json\'s "check" script' },
      { command: 'npm test', from: '.github/workflows/ci.yml' },
    ]);
    assert.equal(answer.package_json, 'readable');
  });

  it('finds the narrower queues: a ready label, a dated milestone, a ready column of a linked board', () => {
    assert.deepEqual(answer.queue_candidates.map((c) => c.queue), ['label:ready', 'label:Ready for dev', 'milestone', 'board:3/Todo']);
    assert.match(answer.queue_candidates.find((c) => c.queue === 'milestone').from, /1 open milestone with a due date, the next "v1" due 2026-12-01/);
    assert.equal(answer.queue_note, 'none');
  });

  it('proposes protected paths beyond the defaults, finds the backlog by its shape, and reads what is ignored', () => {
    assert.deepEqual(answer.protected_defaults, ['.env*', '.github/workflows/**', '.claude/xp.md']);
    assert.deepEqual(answer.protected_candidates, [
      { glob: 'db/migrate/**', from: 'a folder of database migrations' },
      { glob: 'src/auth/**', from: 'a folder of authentication' },
    ]);
    assert.equal(answer.backlog, 'docs/backlog.md');
    assert.deepEqual(answer.ignored, { '.worktrees/': true, '.claude/xp.md': false });
    assert.deepEqual(answer.facts_file, { checkout: 'absent', main_checkout: 'none', clone: 'absent', origin: 'absent' });
  });

  it('asked gh only questions: no create, edit, delete or merge, and no request that writes', () => {
    const gh = calls.filter(([tool]) => tool === 'gh').map(([, ...args]) => args.join(' '));
    assert.ok(gh.length >= 5, `CONTROL: the stand-in logged the calls: ${gh.join(' | ')}`);
    for (const call of gh) assert.match(call, READ_ONLY, call);
    assert.ok(!gh.some((c) => /\s(?:-X|--method|-f|-F|--field|--raw-field)\b/.test(c)), gh.join(' | '));
  });
});

describe('probe.mjs: what blocks setup, and who fixes it', () => {
  const byNeed = (answer, need) => answer.must_haves.find((m) => m.need === need);

  it("without origin's HEAD the base is unknown, and xp can fix it with one command", () => {
    const { answer } = probe(githubRepo({}, { head: false }));
    assert.equal(answer.base_branch, 'unknown');
    assert.deepEqual(byNeed(answer, 'the base branch known'), { need: 'the base branch known', ok: false, blocks: true, evidence: "origin's HEAD: unknown", fix: { by: 'xp', run: 'git remote set-head origin --auto' } });
  });

  it('issues switched off is xp\'s to fix, and never blocks the facts', () => {
    const table = { ...GITHUB, gh: [{ match: '^repo view', stdout: JSON.stringify({ hasIssuesEnabled: false, projectsV2: { Nodes: [] } }) }, ...GITHUB.gh] };
    const { answer } = probe(githubRepo(), table);
    assert.equal(answer.issues, false);
    assert.deepEqual(byNeed(answer, 'issues switched on'), { need: 'issues switched on', ok: false, blocks: false, evidence: 'issues: false', fix: { by: 'xp', run: 'gh repo edit demo/todo --enable-issues' } });
  });

  it('gh signed out: yours to fix, and GitHub is not read at all', () => {
    const table = { ...GITHUB, gh: [{ match: '^auth status$', stderr: 'You are not logged into any GitHub hosts.\n', exit: 1 }] };
    const { answer, calls } = probe(githubRepo(), table);
    assert.equal(answer.gh, 'signed out');
    assert.equal(answer.issues, 'unknown');
    assert.equal(answer.queue_candidates, 'unknown');
    assert.equal(answer.queue_note, 'gh is not signed in');
    assert.deepEqual(byNeed(answer, 'the GitHub CLI, signed in').fix, { by: 'you', step: 'gh auth login' });
    assert.equal(byNeed(answer, 'the GitHub CLI, signed in').blocks, false);
    assert.deepEqual(calls.filter(([t]) => t === 'gh').map(([, ...a]) => a.join(' ')), ['auth status']);
  });

  it('gh missing: install it first', () => {
    const gitExe = which('git');
    const bin = process.platform === 'win32' ? `${standIns(['claude'])}${delimiter}${dirname(gitExe)}` : standIns(['claude'], { git: gitExe });
    const env = inherited();
    const log = join(base, `calls-missing.jsonl`);
    const tableFile = join(base, 'table-missing.json');
    writeFileSync(log, '');
    writeFileSync(tableFile, JSON.stringify(GITHUB));
    const r = spawnSync(process.execPath, [SCRIPT, '--root', githubRepo()], { encoding: 'utf8', timeout: 120_000, env: { ...env, PATH: bin, XP_STUB_LOG: log, XP_STUB_TABLE: tableFile } });
    assert.equal(r.status, 0, r.stderr);
    const answer = JSON.parse(r.stdout);
    assert.equal(answer.repo, 'demo/todo', 'CONTROL: git still answered');
    assert.equal(answer.gh, 'missing');
    assert.deepEqual(byNeed(answer, 'the GitHub CLI, signed in').fix, { by: 'you', step: 'install the GitHub CLI, then gh auth login' });
  });

  it("a remote that isn't GitHub blocks, and a remote's credentials are never shown", () => {
    const gitlab = probe(githubRepo({}, { url: 'https://gitlab.com/demo/todo.git' })).answer;
    assert.equal(gitlab.repo, 'unknown');
    assert.equal(byNeed(gitlab, 'a GitHub repository as origin').ok, false);
    assert.equal(byNeed(gitlab, 'a GitHub repository as origin').blocks, true);
    const token = probe(githubRepo({}, { url: 'https://someone:s3cr3t-token@github.com/demo/todo.git' })).answer;
    assert.equal(token.origin, 'https://github.com/demo/todo.git');
    assert.equal(token.repo, 'demo/todo');
    assert.ok(!JSON.stringify(token).includes('s3cr3t'), 'the token never reaches the answer');
  });

  it('no remote at all: origin, repo, base and issues are none', () => {
    const dir = fixtureRepo('xp-probe-local-');
    repos.push(dir);
    writeFileSync(join(dir, 'a.txt'), 'x\n');
    commitAll(dir, 'local only');
    const { answer } = probe(dir);
    assert.deepEqual([answer.origin, answer.repo, answer.base_branch, answer.issues], ['none', 'none', 'none', 'none']);
    assert.equal(answer.facts_file.origin, 'none');
  });
});

describe('probe.mjs: the Claude Code floor, from the manifest, against the Claude Code that runs it', () => {
  const floor = JSON.parse(readFileSync(join(PLUGIN, '.claude-plugin', 'plugin.json'), 'utf8')).engines['claude-code'].replace(/^>=/, '');
  const need = `Claude Code ${floor} or newer`;
  const byNeed = (answer) => answer.must_haves.find((m) => m.need === need);
  const answering = (version, exit = 0) => ({ ...GITHUB, claude: [{ match: '^--version$', stdout: version ? `${version} (Claude Code)\n` : '', exit }] });

  it('passes at the floor itself', () => {
    const { answer } = probe(githubRepo(), answering(floor));
    assert.equal(answer.claude, floor);
    assert.deepEqual(byNeed(answer), { need, ok: true, blocks: true, evidence: `Claude Code: ${floor}` });
  });

  it('blocks below it, compared as numbers (2.1.99 is older than 2.1.332), and is yours to fix by updating', () => {
    const { answer } = probe(githubRepo(), answering('2.1.99'));
    const step = 'update Claude Code (claude update, or update the desktop app), then run setup again';
    assert.deepEqual(byNeed(answer), { need, ok: false, blocks: true, evidence: 'Claude Code: 2.1.99', fix: { by: 'you', step } });
  });

  it("says unknown when no Claude Code answers, and doesn't block on what it couldn't see", () => {
    const { answer } = probe(githubRepo(), answering('', 1));
    assert.equal(answer.claude, 'unknown');
    const step = `check that claude --version says ${floor} or newer`;
    assert.deepEqual(byNeed(answer), { need, ok: false, blocks: false, evidence: 'Claude Code: unknown', fix: { by: 'you', step } });
  });

  it("on Windows, asks for Git for Windows by git's own version, and nowhere else", async () => {
    const { mustHaves } = await import(pathToFileURL(SCRIPT).href);
    const { answer } = probe(githubRepo());
    const gfw = (git, platform) => mustHaves({ ...answer, git }, platform).find((m) => m.need === 'Git for Windows');
    assert.deepEqual(gfw('2.56.0.windows.3', 'win32'), { need: 'Git for Windows', ok: true, blocks: true, evidence: 'git 2.56.0.windows.3' });
    assert.deepEqual(gfw('2.45.1', 'win32'), { need: 'Git for Windows', ok: false, blocks: true, evidence: 'git 2.45.1', fix: { by: 'you', step: 'install Git for Windows, from git-scm.com' } });
    assert.equal(gfw('2.45.1', 'linux'), undefined);
    assert.equal(gfw('unknown', 'win32'), undefined, 'no git at all is the git must-have, said once');
  });

  it('asks the Claude Code running it before the one on PATH, and falls back to PATH when that one is gone', () => {
    const dir = standIns(['claude-running']);
    const running = join(dir, process.platform === 'win32' ? 'claude-running.cmd' : 'claude-running');
    const table = { ...answering('2.1.99'), 'claude-running': [{ match: '^--version$', stdout: `${floor} (Claude Code)\n` }] };
    const first = probe(githubRepo(), table, standIns(['gh', 'claude']), { CLAUDE_CODE_EXECPATH: running });
    assert.equal(first.answer.claude, floor);
    assert.deepEqual(first.calls.filter(([tool]) => tool.startsWith('claude')).map(([tool]) => tool), ['claude-running']);
    const gone = probe(githubRepo(), answering(floor), standIns(['gh', 'claude']), { CLAUDE_CODE_EXECPATH: join(dir, 'no-such-claude.exe') });
    assert.equal(gone.answer.claude, floor);
  });
});

describe("probe.mjs: what setup's offers need", () => {
  // The stand-in answers with the first row that matches, so these rows win over GITHUB's.
  const ghWith = (rows) => ({ ...GITHUB, gh: [...rows, ...GITHUB.gh] });
  const view = (permission) => ({ match: '^repo view', stdout: JSON.stringify({ hasIssuesEnabled: true, projectsV2: { Nodes: [] }, viewerPermission: permission }) });
  const rules = (answer) => ({ match: '^api repos/demo/todo/rules/branches/main$', ...answer });
  const branch = (isProtected) => ({ match: '^api repos/demo/todo/branches/main$', stdout: JSON.stringify({ name: 'main', protected: isProtected }) });
  const merges = (rows) => probe(githubRepo(), ghWith(rows)).answer.merges;

  it("reads GitHub's pull-request rule on the base: rulesets, then classic protection where you can read it", () => {
    assert.deepEqual(merges([view('WRITE'), rules({ stdout: '[]' }), branch(false)]), { rule: false, you: 'write' });
    const classic = { match: '^api repos/demo/todo/branches/main/protection$', stdout: JSON.stringify({ required_pull_request_reviews: { required_approving_review_count: 0 } }) };
    assert.deepEqual(merges([view('ADMIN'), rules({ stdout: '[]' }), branch(true), classic]), { rule: true, you: 'admin' });
    assert.deepEqual(merges([view('WRITE'), rules({ stdout: '[]' }), branch(true)]), { rule: 'unknown', you: 'write' }, 'only an admin can read classic protection');
  });

  it('says unavailable where GitHub refuses rules for the plan, and unknown where it refuses for another reason', () => {
    const plan = { stderr: 'gh: Upgrade to GitHub Pro or make this repository public to enable this feature. (HTTP 403)\n', exit: 1 };
    assert.deepEqual(merges([view('ADMIN'), rules(plan), branch(false)]), { rule: 'unavailable', you: 'admin' });
    assert.deepEqual(merges([view('ADMIN'), rules({ stderr: 'gh: Not Found (HTTP 404)\n', exit: 1 })]), { rule: 'unknown', you: 'admin' });
    const signedOut = { ...GITHUB, gh: [{ match: '^auth status$', stderr: 'not logged in\n', exit: 1 }] };
    assert.deepEqual(probe(githubRepo(), signedOut).answer.merges, { rule: 'unknown', you: 'unknown' });
  });

  it('finds a CLAUDE.md at the root or in .claude/, or none', () => {
    assert.equal(probe(githubRepo()).answer.claude_md, 'none');
    assert.equal(probe(githubRepo({ 'CLAUDE.md': '# Notes\n' })).answer.claude_md, 'CLAUDE.md');
    assert.equal(probe(githubRepo({ '.claude/CLAUDE.md': '# Notes\n' })).answer.claude_md, '.claude/CLAUDE.md');
  });

  it('finds an app by its first sign, with where it was found, and none in a library', () => {
    assert.equal(probe(githubRepo({ 'package.json': JSON.stringify({ scripts: { test: 'node --test', start: 'node server.js' } }) })).answer.app, 'package.json\'s "start" script');
    assert.equal(probe(githubRepo({ 'public/index.html': '<!doctype html>\n' })).answer.app, 'public/index.html, a web page');
    assert.equal(probe(githubRepo({ 'manage.py': '# django\n' })).answer.app, 'manage.py, a Django project');
    assert.equal(probe(githubRepo({ 'package.json': JSON.stringify({ scripts: { test: 'node --test' } }), 'lib/index.js': '' })).answer.app, 'none');
  });

  it('says which settings file sets a status line, none, or unknown where one is not JSON', () => {
    const settings = { statusLine: { type: 'command', command: 'echo hi' } };
    assert.equal(probe(githubRepo()).answer.status_line, 'none');
    assert.equal(probe(githubRepo({ '.claude/settings.json': JSON.stringify(settings) })).answer.status_line, 'project');
    assert.equal(probe(githubRepo({ '.claude/settings.local.json': JSON.stringify(settings) })).answer.status_line, 'local');
    assert.equal(probe(githubRepo({ '.claude/settings.json': '{ "statusLine": ' })).answer.status_line, 'unknown');
    const config = join(base, 'config-with-status-line');
    mkdirSync(config);
    writeFileSync(join(config, 'settings.json'), JSON.stringify(settings));
    assert.equal(probe(githubRepo(), GITHUB, standIns(['gh', 'claude']), { CLAUDE_CONFIG_DIR: config }).answer.status_line, 'user');
  });

  it("sees Claude Code's sandbox by the mark it sets inside, SANDBOX_RUNTIME=1, and nowhere else (D52)", () => {
    const root = githubRepo();
    assert.deepEqual(probe(root).answer.sandbox, { on: false, worktrees: 'writable' }, 'a plain session, and a clone with no worktree yet');
    assert.deepEqual(probe(root, GITHUB, standIns(['gh', 'claude']), { SANDBOX_RUNTIME: '1' }).answer.sandbox, { on: true, worktrees: 'writable' });
    assert.equal(probe(root, GITHUB, standIns(['gh', 'claude']), { SANDBOX_RUNTIME: '0' }).answer.sandbox.on, false);
    const plain = join(base, `no-repo-${++n}`);
    mkdirSync(plain);
    assert.deepEqual(probe(plain).answer.sandbox, { on: false, worktrees: 'unknown' }, 'outside a repo there is no worktrees folder to look at');
  });

  // The sandbox mounts git's worktrees folder read-only, so `git worktree add` fails there (D52). A folder of
  // mode 555 can't be written either, where permissions hold: not on Windows, and not as root.
  const modesHold = process.platform === 'win32' ? 'Windows writes a folder whatever its mode' : process.getuid?.() === 0 ? 'root writes a folder whatever its mode' : false;
  it("reads git's worktrees folder as read-only where it can't be written, as the sandbox keeps it", { skip: modesHold }, () => {
    const root = githubRepo();
    const folder = join(root, '.git', 'worktrees');
    mkdirSync(folder);
    chmodSync(folder, 0o555);
    try {
      assert.deepEqual(probe(root, GITHUB, standIns(['gh', 'claude']), { SANDBOX_RUNTIME: '1' }).answer.sandbox, { on: true, worktrees: 'read-only' });
    } finally {
      chmodSync(folder, 0o755);
    }
    assert.equal(probe(root).answer.sandbox.worktrees, 'writable', 'and writable again once it can be written');
  });
});

describe('probe.mjs: the gate and the facts files, from the repo alone', () => {
  it("proposes node --test where only node's default test names point at one", () => {
    const { answer } = probe(githubRepo({ 'test/app.test.mjs': "import 'node:test';\n", 'app.mjs': '' }));
    assert.deepEqual(answer.gate_candidates, [{ command: 'node --test', from: 'test/app.test.mjs, a file node --test runs by default' }]);
    assert.equal(answer.package_json, 'none');
  });

  it("says a package.json that won't parse is unreadable, and skips npm's placeholder test script", () => {
    assert.equal(probe(githubRepo({ 'package.json': '{ not json' })).answer.package_json, 'unreadable');
    const placeholder = probe(githubRepo({ 'package.json': JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }) })).answer;
    assert.deepEqual(placeholder.gate_candidates, []);
  });

  it('reports each facts file already there: tracked or not, in the main checkout, the clone, and the remote base', () => {
    const root = githubRepo({ '.claude/xp.md': '---\n---\n' });
    git(root, 'push', '-q', 'origin', 'main');
    const wt = join(base, `probe-wt-${++n}`);
    git(root, 'worktree', 'add', '-q', '-b', 'feat/x', wt, 'main');
    rmSync(join(wt, '.claude'), { recursive: true });
    mkdirSync(join(root, '.git', 'xp'));
    writeFileSync(join(root, '.git', 'xp', 'facts.md'), '---\n---\n');
    assert.deepEqual(probe(root).answer.facts_file, { checkout: 'tracked', main_checkout: 'none', clone: 'present', origin: 'present' });
    assert.deepEqual(probe(wt).answer.facts_file, { checkout: 'absent', main_checkout: 'tracked', clone: 'present', origin: 'present' });
  });

  it('answers with every key, whatever it could see', () => {
    const plain = join(base, 'not-a-repo');
    mkdirSync(plain);
    const keys = Object.keys(probe(plain).answer);
    assert.deepEqual(keys, [
      'root', 'git', 'is_git', 'origin', 'repo', 'base_branch', 'gh', 'issues', 'merges', 'node', 'claude', 'facts_file',
      'gate_candidates', 'package_json', 'queue_candidates', 'queue_note', 'protected_defaults', 'protected_candidates', 'backlog',
      'ignored', 'claude_md', 'app', 'status_line', 'sandbox', 'must_haves',
    ]);
    assert.equal(probe(plain).answer.is_git, false);
  });

  it('exits 1 on a mistake in the call', () => {
    for (const args of [[], ['--root'], ['--root', join(base, 'nowhere')], ['--repo', base]]) {
      const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 60_000 });
      assert.equal(r.status, 1, `${JSON.stringify(args)}: ${r.stderr}`);
      assert.match(r.stderr, /probe\.mjs: /);
      assert.equal(r.stdout, '');
    }
  });
});
