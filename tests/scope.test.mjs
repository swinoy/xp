// The review's scope gate, plugins/xp/scripts/scope.mjs: for each line a finding points at, INTRODUCED,
// EXPOSED or UNKNOWN, by blame and ancestry. Run as the review runs it, as a child process, in throwaway
// repos: a line from the base is exposed, a line the branch committed or hasn't committed yet is
// introduced, and anything blame can't answer is unknown and stops the round.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { Usage, parseFinding } from '../plugins/xp/scripts/scope.mjs';
import { PLUGIN, commitAll, fixtureRepo, git } from './lib/repo.mjs';

const SCRIPT = join(PLUGIN, 'scripts', 'scope.mjs');
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A repo whose base holds lines 1-2 of a.js, and a branch that commits line 3 and leaves line 4 uncommitted. */
function repo() {
  const dir = fixtureRepo('xp-scope-');
  made.push(dir);
  writeFileSync(join(dir, 'a.js'), 'one\ntwo\n');
  commitAll(dir, 'base');
  git(dir, 'update-ref', 'refs/remotes/origin/main', 'main');
  git(dir, 'switch', '-q', '-c', 'feat/7-thing');
  writeFileSync(join(dir, 'a.js'), 'one\ntwo\nthree\n');
  commitAll(dir, 'the branch');
  writeFileSync(join(dir, 'a.js'), 'one\ntwo\nthree\nfour\n');
  return dir;
}

const run = (dir, ...args) => spawnSync(process.execPath, [SCRIPT, '--root', dir, ...args], { encoding: 'utf8', timeout: 60_000 });
const verdicts = (r) => r.stdout.split(/\r?\n/).filter((l) => /^\S+:\S+ (?:INTRODUCED|EXPOSED|UNKNOWN) - /.test(l));

describe('scope.mjs: blame decides, with three outcomes', () => {
  it('calls a base line EXPOSED, a committed branch line and an uncommitted one INTRODUCED, in one call', () => {
    const dir = repo();
    const r = run(dir, '--base', 'refs/remotes/origin/main', 'a.js:1', 'a.js:3', 'a.js:4');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^SCOPE BASE: refs\/remotes\/origin\/main \([0-9a-f]{7}\)$/m);
    const [base, committed, uncommitted] = verdicts(r);
    assert.match(base, /^a\.js:1 EXPOSED - [0-9a-f]{7} predates the branch$/);
    assert.match(committed, /^a\.js:3 INTRODUCED - [0-9a-f]{7} is on this branch$/);
    assert.equal(uncommitted, 'a.js:4 INTRODUCED - uncommitted; this branch wrote it');
  });

  it('answers UNKNOWN, and exits 3, for a line past the end, a missing file and a line that is no number', () => {
    const dir = repo();
    const r = run(dir, '--base', 'refs/remotes/origin/main', 'a.js:1', 'a.js:99', 'gone.js:1', 'a.js:x', 'a.js:0');
    assert.equal(r.status, 3, r.stdout);
    const v = verdicts(r);
    assert.match(v[0], / EXPOSED - /, 'a known line still gets its verdict beside the unknown ones');
    assert.equal(v[1], 'a.js:99 UNKNOWN - blame failed (bad path, or a line past the end)');
    assert.equal(v[2], 'gone.js:1 UNKNOWN - blame failed (bad path, or a line past the end)');
    assert.equal(v[3], 'a.js:x UNKNOWN - no line number: [x]');
    assert.equal(v[4], 'a.js:0 UNKNOWN - no line number: [0]');
  });

  it('blames nothing when the base does not resolve, and exits 3', () => {
    const dir = repo();
    const r = run(dir, '--base', 'refs/remotes/origin/nope', 'a.js:1');
    assert.equal(r.status, 3);
    assert.match(r.stdout, /refs\/remotes\/origin\/nope does not resolve/);
    assert.deepEqual(verdicts(r), []);
  });

  it('splits a finding at its last colon, so a path may hold one', () => {
    assert.deepEqual(parseFinding('src/a:b.js:12'), { file: 'src/a:b.js', line: '12' });
    assert.deepEqual(parseFinding('a.js:'), { file: 'a.js', line: '' });
    assert.throws(() => parseFinding(':3'), Usage);
    assert.throws(() => parseFinding('a.js'), Usage);
  });

  it('blames a path that holds a colon', { skip: process.platform === 'win32' && 'a colon names a stream on NTFS, not a file' }, () => {
    const dir = repo();
    writeFileSync(join(dir, 'a:b.js'), 'x\n');
    commitAll(dir, 'a colon in a name');
    const r = run(dir, '--base', 'refs/remotes/origin/main', 'a:b.js:1');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(verdicts(r)[0], /^a:b\.js:1 INTRODUCED - /);
  });

  it('refuses a mistake in the call with exit 1, blaming nothing', () => {
    const dir = repo();
    for (const [args, why] of [
      [['a.js:1'], /`--base` is required/],
      [['--base', 'main'], /no finding/],
      [['--base', 'main', 'a.js'], /is not written <file>:<line>/],
      [['--base', 'main', '--base', 'main', 'a.js:1'], /given twice/],
      [['--base', 'main', '--line', '3', 'a.js:1'], /unknown argument `--line`/],
    ]) {
      const r = run(dir, ...args);
      assert.equal(r.status, 1, `${args.join(' ')}: ${r.stdout}`);
      assert.match(r.stderr, why);
      assert.match(r.stderr, /usage: scope\.mjs --root/);
      assert.equal(r.stdout, '');
    }
    const none = spawnSync(process.execPath, [SCRIPT, '--base', 'main', 'a.js:1'], { encoding: 'utf8' });
    assert.equal(none.status, 1);
    assert.match(none.stderr, /`--root` is required/);
  });
});
