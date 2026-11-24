// The proof script, plugins/xp/scripts/proof.mjs: it runs one test command and records it as red or
// green, the receipts a later script reads instead of the chat. Run as a skill runs it, as a child
// process, in throwaway repos: a failing command must leave a red record and a passing one a green
// record, in that order; a call it refuses must run nothing at all.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

import { PLUGIN, commitAll, fixtureRepo, git } from './lib/repo.mjs';

const SCRIPT = join(PLUGIN, 'scripts', 'proof.mjs');
const proof = await import(pathToFileURL(SCRIPT).href);

const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A repo on a work branch with one commit, and its folder. */
function repo() {
  const dir = fixtureRepo('xp-proof-');
  made.push(dir);
  writeFileSync(join(dir, 'README.md'), 'a repo for the proof script\n');
  commitAll(dir, 'base');
  git(dir, 'switch', '-q', '-c', 'feat/count-left');
  return dir;
}

/** Runs the script as a skill does: `node proof.mjs <args>` in `cwd`. */
const run = (cwd, ...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: 'utf8', timeout: 60_000 });
const records = (dir) => proof.readRecords(join(dir, '.git', 'xp', 'proof.jsonl'));
/** A command that leaves `ran.txt` behind, so a refusal can be shown to have run nothing. */
const marker = ['node', '-e', "require('fs').writeFileSync('ran.txt', '')"];

describe('proof.mjs records each test run', () => {
  it('records a failing command as red and a passing one as green, in order, with the branch and commit', () => {
    const dir = repo();
    const red = run(dir, '--root', dir, '--behaviour', 'counts the to-dos left', '--', 'node', '-e', "console.log('the test ran'); process.exit(1)");
    assert.equal(red.status, 1, red.stderr);
    assert.match(red.stdout, /the test ran\n[\s\S]*PROOF: red \(exit 1\) · counts the to-dos left · recorded in /);
    const green = run(dir, '--root', dir, '--behaviour', 'counts the to-dos left', '--', 'node', '-e', 'process.exit(0)');
    assert.equal(green.status, 0, green.stderr);
    assert.match(green.stdout, /PROOF: green \(exit 0\)/);
    const [first, second] = records(dir);
    const head = git(dir, 'rev-parse', 'HEAD');
    assert.deepEqual(
      [first, second].map((r) => [r.result, r.exit, r.behaviour, r.branch, r.head]),
      [
        ['red', 1, 'counts the to-dos left', 'feat/count-left', head],
        ['green', 0, 'counts the to-dos left', 'feat/count-left', head],
      ],
    );
    assert.ok(Date.parse(first.at) <= Date.parse(second.at));
  });

  it('takes one word as a command line as written, and quotes several again for the shell', () => {
    assert.equal(proof.commandLine(['npm test -- --grep "adds a to-do"']), 'npm test -- --grep "adds a to-do"');
    assert.equal(proof.commandLine(['node', '-e', "console.log('hi')"], 'posix'), `node -e 'console.log('\\''hi'\\'')'`);
    assert.equal(proof.commandLine(['node', '--test', 'todo.test.js'], 'posix'), 'node --test todo.test.js');
    assert.equal(proof.commandLine(['node', '-e', 'say("hi")'], 'cmd'), 'node -e "say(""hi"")"');
    const dir = repo();
    const r = run(dir, '--root', dir, '--behaviour', 'quoting', '--', 'node', '-e', "process.stdout.write('a b' + \"c\")");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^a bc/);
  });

  it("records a linked worktree's runs in the repo's common git folder, under the worktree's branch", () => {
    const dir = repo();
    const tree = mkdtempSync(join(tmpdir(), 'xp-proof-tree-'));
    made.push(tree);
    rmSync(tree, { recursive: true, force: true });
    git(dir, 'worktree', 'add', '-q', '-b', 'feat/other', tree);
    const r = run(tree, '--root', tree, '--behaviour', 'in a worktree', '--', 'node', '-e', 'process.exit(1)');
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.deepEqual(records(dir).map((x) => [x.branch, x.result]), [['feat/other', 'red']]);
    const listed = JSON.parse(run(tree, '--root', tree, '--list').stdout);
    assert.deepEqual(listed.records.map((x) => x.behaviour), ['in a worktree']);
    assert.deepEqual(JSON.parse(run(dir, '--root', dir, '--list').stdout).records, [], 'another branch lists only its own');
  });

  it('skips a line it cannot read rather than trust it', () => {
    const dir = repo();
    run(dir, '--root', dir, '--behaviour', 'one', '--', 'node', '-e', 'process.exit(0)');
    writeFileSync(join(dir, '.git', 'xp', 'proof.jsonl'), `${readFileSync(join(dir, '.git', 'xp', 'proof.jsonl'), 'utf8')}{not json\n`);
    run(dir, '--root', dir, '--behaviour', 'two', '--', 'node', '-e', 'process.exit(1)');
    assert.deepEqual(records(dir).map((x) => [x.behaviour, x.result]), [['one', 'green'], ['two', 'red']]);
  });
});

describe('proof.mjs runs nothing it refuses', () => {
  it('CONTROL: the marker command leaves its file when it does run', () => {
    const dir = repo();
    assert.equal(run(dir, '--root', dir, '--behaviour', 'marker', '--', ...marker).status, 0);
    assert.ok(existsSync(join(dir, 'ran.txt')));
  });

  for (const [what, args, code] of [
    ['no --root', ['--behaviour', 'x', '--', ...marker], 2],
    ['no --behaviour', ['--root', '.', '--', ...marker], 2],
    ['no command after --', ['--root', '.', '--behaviour', 'x', '--'], 2],
    ['an unknown argument', ['--root', '.', '--behaviour', 'x', '--fast', '--', ...marker], 2],
    ['--list with a command', ['--root', '.', '--list', '--', ...marker], 2],
    ['--behaviour twice', ['--root', '.', '--behaviour', 'x', '--behaviour', 'y', '--', ...marker], 2],
  ]) {
    it(`exits ${code} on ${what}`, () => {
      const dir = repo();
      const r = run(dir, ...args);
      assert.equal(r.status, code, r.stdout + r.stderr);
      assert.match(r.stderr, /^proof\.mjs: .+\nusage: /);
      assert.equal(existsSync(join(dir, 'ran.txt')), false);
      assert.deepEqual(records(dir), []);
    });
  }

  it('exits 3 outside a git repo, before the command runs', () => {
    const dir = mkdtempSync(join(tmpdir(), 'xp-proof-norepo-'));
    made.push(dir);
    const r = run(dir, '--root', dir, '--behaviour', 'x', '--', ...marker);
    assert.equal(r.status, 3, r.stdout + r.stderr);
    assert.match(r.stdout, /PROOF: not recorded · .* is not inside a git repo/);
    assert.equal(existsSync(join(dir, 'ran.txt')), false);
  });

  it('exits 3 on a command the guard would deny or ask about, and runs none of it', () => {
    const dir = repo();
    const victim = mkdtempSync(join(tmpdir(), 'xp-proof-victim-'));
    made.push(victim);
    const deny = run(dir, '--root', dir, '--behaviour', 'x', '--', 'rm', '-rf', victim);
    assert.equal(deny.status, 3, deny.stdout + deny.stderr);
    assert.match(deny.stdout, /PROOF: not recorded · .*guard would deny/);
    assert.ok(existsSync(victim), 'the folder rm -rf named is still there');
    const ask = run(dir, '--root', dir, '--behaviour', 'x', '--', 'npm test && git push origin feat/count-left');
    assert.equal(ask.status, 3, ask.stdout + ask.stderr);
    assert.match(ask.stdout, /guard would ask about/);
    assert.deepEqual(records(dir), []);
  });
});

describe('proof.mjs records a run that measured nothing as unmeasured, never red', () => {
  it('CONTROL: reads each runner summary that counts no test, and stays quiet on runs that measured something', () => {
    for (const [exit, out] of [
      [127, 'bash: vitest: command not found'],
      [126, 'permission denied'],
      [0, 'TAP version 13\n# tests 0\n# pass 0\n'],
      [0, 'ℹ tests 0\nℹ pass 0'],
      [1, 'No tests found, exiting with code 1\nRun with `--passWithNoTests` to exit with code 0'],
      [1, 'Tests:       0 total'],
      [1, 'No test files found, exiting with code 1'],
      [0, '\n  0 passing (2ms)\n'],
      [5, '============ test session starts ============\ncollected 0 items\n'],
      [5, 'no tests ran in 0.01s'],
      [4, 'ERROR: usage: pytest [options] [file_or_dir]'],
      [4, 'ERROR: file or directory not found: tests/test_x.py'],
      [0, '?   \texample.com/todo\t[no test files]'],
      [0, 'testing: warning: no tests to run'],
      [0, '0 examples, 0 failures'],
      [0, 'No tests executed!'],
      [9, 'node: bad option: --tset'],
    ]) {
      assert.ok(proof.unmeasured(exit, out), `should be unmeasured: exit ${exit}, ${out}`);
    }
    for (const [exit, out] of [
      [1, 'not ok 1 - adds a to-do\n# tests 1\n# pass 0\n# fail 1\n'],
      [0, '# tests 3\n# pass 3\n'],
      [2, '  0 passing\n  2 failing'],
      [1, 'not ok 1 - says No tests found, exiting with code 1 when empty\n# tests 1'],
      [1, 'Tests:       1 failed, 2 total'],
      [1, 'AssertionError: expected 2, got 1'],
    ]) {
      assert.equal(proof.unmeasured(exit, out), null, `should be measured: exit ${exit}, ${out}`);
    }
  });

  it('a run of no test: exit 4, recorded unmeasured, with why on the PROOF line', () => {
    const dir = repo();
    const r = run(dir, '--root', dir, '--behaviour', 'adds a to-do', '--', 'node', '-e', "console.log('# tests 0'); process.exit(0)");
    assert.equal(r.status, 4, r.stdout + r.stderr);
    assert.match(r.stdout, /PROOF: unmeasured \(exit 0\) · adds a to-do · the runner ran no test · recorded in /);
    assert.deepEqual(records(dir).map((x) => x.result), ['unmeasured']);
  });

  it("a command that can't run: exit 127, unmeasured", { skip: process.platform === 'win32' && !process.env.MSYSTEM && 'cmd.exe has no exit 127' }, () => {
    const dir = repo();
    const r = run(dir, '--root', dir, '--behaviour', 'adds a to-do', '--', 'xp-no-such-runner-anywhere --run');
    assert.equal(r.status, 4, r.stdout + r.stderr);
    assert.match(r.stdout, /PROOF: unmeasured \(exit 127\) · adds a to-do · the command couldn't run here \(exit 127\)/);
  });
});

describe("proof.mjs records the working tree's fingerprint", () => {
  it('tells the red run from the green one after an uncommitted fix, at the same commit', () => {
    const dir = repo();
    writeFileSync(join(dir, 'todo.js'), 'module.exports = () => 1;\n');
    run(dir, '--root', dir, '--behaviour', 'counts', '--', 'node', '-e', 'process.exit(1)');
    writeFileSync(join(dir, 'todo.js'), 'module.exports = () => 2;\n');
    run(dir, '--root', dir, '--behaviour', 'counts', '--', 'node', '-e', 'process.exit(0)');
    const [red, green] = records(dir);
    assert.equal(red.head, green.head);
    assert.match(red.tree, /^[0-9a-f]{40,64}$/);
    assert.notEqual(red.tree, green.tree);
    commitAll(dir, 'the fix');
    assert.equal(git(dir, 'rev-parse', 'HEAD^{tree}'), green.tree, 'the green run is the commit it became');
  });
});
