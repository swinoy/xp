// The worktree teardown, plugins/xp/scripts/retire-worktree.mjs: deletion code, so its tests are mostly
// refusals. Run as a person runs it, as a child process, on throwaway repos with real linked worktrees: it
// must remove a clean worktree and prove the folder gone, and refuse, deleting nothing, the main checkout,
// a folder git doesn't list, a worktree with uncommitted work, and one holding a link that leads outside.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { PLUGIN, commitAll, fixtureRepo, git } from './lib/repo.mjs';

const SCRIPT = join(PLUGIN, 'scripts', 'retire-worktree.mjs');
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A repo with one commit, and a linked worktree of it on its own branch, in a folder of its own. */
function repoWithWorktree() {
  const dir = fixtureRepo('xp-retire-');
  made.push(dir);
  writeFileSync(join(dir, '.gitignore'), 'node_modules/\n');
  writeFileSync(join(dir, 'a.txt'), 'one\n');
  commitAll(dir, 'base');
  const home = mkdtempSync(join(tmpdir(), 'xp-retire-wt-'));
  made.push(home);
  const tree = join(home, 'wt');
  git(dir, 'worktree', 'add', '-q', '-b', 'feat/7-thing', tree);
  return { dir, tree };
}

const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 120_000 });
const listed = (dir) => git(dir, 'worktree', 'list', '--porcelain');
/** Whether git still lists a worktree whose folder is named wt. */
const listsWt = (dir) => /^worktree .*wt$/m.test(listed(dir));
/** A directory link: a junction on Windows, which needs no special rights, a symlink elsewhere. */
const dirLink = (target, path) => symlinkSync(target, path, process.platform === 'win32' ? 'junction' : 'dir');

describe('retire-worktree.mjs removes a worktree and proves it gone', () => {
  it('removes a clean linked worktree, keeps its branch, and says what it removed', () => {
    const { dir, tree } = repoWithWorktree();
    const r = run('--root', dir, '--worktree', tree);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^removed: .*\nleft by git and removed here: \d+ files · \d+ directories · \d+ links\n$/);
    assert.equal(existsSync(tree), false);
    assert.equal(listsWt(dir), false);
    assert.equal(git(dir, 'rev-parse', '--verify', '-q', 'refs/heads/feat/7-thing').length, 40);
  });

  it('removes a link inside the worktree as a link, and leaves what a link inside it points at alone', () => {
    const { dir, tree } = repoWithWorktree();
    mkdirSync(join(tree, 'node_modules', 'real'), { recursive: true });
    writeFileSync(join(tree, 'node_modules', 'real', 'x.txt'), 'x\n');
    dirLink(join(tree, 'node_modules', 'real'), join(tree, 'node_modules', 'alias'));
    const r = run('--root', dir, '--worktree', tree);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(existsSync(tree), false);
  });
});

describe('retire-worktree.mjs refuses, and deletes nothing', () => {
  it('the main checkout', () => {
    const { dir } = repoWithWorktree();
    const r = run('--root', dir, '--worktree', dir);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /is the main checkout/);
    assert.equal(existsSync(join(dir, 'a.txt')), true);
  });

  it('a folder git does not list as a worktree', () => {
    const { dir } = repoWithWorktree();
    const stranger = mkdtempSync(join(tmpdir(), 'xp-retire-other-'));
    made.push(stranger);
    writeFileSync(join(stranger, 'keep.txt'), 'keep\n');
    const r = run('--root', dir, '--worktree', stranger);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /not a worktree git lists/);
    assert.equal(readFileSync(join(stranger, 'keep.txt'), 'utf8'), 'keep\n');
  });

  it('a worktree with uncommitted work, with git\'s own reason', () => {
    const { dir, tree } = repoWithWorktree();
    writeFileSync(join(tree, 'a.txt'), 'changed\n');
    const r = run('--root', dir, '--worktree', tree);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /git refused to remove/);
    assert.equal(readFileSync(join(tree, 'a.txt'), 'utf8'), 'changed\n');
    assert.equal(listsWt(dir), true);
  });

  it('a worktree holding a link that leads outside it, before git touches anything', () => {
    const { dir, tree } = repoWithWorktree();
    const outside = mkdtempSync(join(tmpdir(), 'xp-retire-outside-'));
    made.push(outside);
    writeFileSync(join(outside, 'precious.txt'), 'precious\n');
    mkdirSync(join(tree, 'node_modules'));
    dirLink(outside, join(tree, 'node_modules', 'escape'));
    const r = run('--root', dir, '--worktree', tree);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /outside the worktree\. Nothing was removed/);
    assert.equal(readFileSync(join(outside, 'precious.txt'), 'utf8'), 'precious\n');
    assert.equal(existsSync(join(tree, 'a.txt')), true);
    assert.equal(listsWt(dir), true);
  });

  it('a call with a path missing, empty or unknown', () => {
    const { dir, tree } = repoWithWorktree();
    for (const args of [['--root', dir], ['--worktree', tree], ['--root', '', '--worktree', tree], ['--root', dir, '--worktree', tree, '--force']]) {
      const r = run(...args);
      assert.equal(r.status, 1, args.join(' '));
      assert.match(r.stderr, /Nothing was removed/);
    }
    assert.equal(existsSync(tree), true);
  });
});
