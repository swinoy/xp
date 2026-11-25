// The review's target, plugins/xp/scripts/target.mjs: it resolves the range a review round reads and
// refuses by name whenever something it needs is absent. Run as a skill runs it, as a child process, in
// throwaway repos: a range must name the branch and the base by their full refs, and every refusal must
// come back with its exit code and its reason.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { PLUGIN, commitAll, fixtureRepo, git } from './lib/repo.mjs';

const SCRIPT = join(PLUGIN, 'scripts', 'target.mjs');
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
// A configuration folder of its own, so no preferences on this machine decide the settings.
const CONFIG = mkdtempSync(join(tmpdir(), 'xp-target-config-'));
made.push(CONFIG);

const FACTS = ['---', 'gate: node --test', 'base_branch: main', 'queue: open', 'protected_paths: none', 'backlog: none', '---', ''].join('\n');

/** A repo with facts on main, and a work branch two commits ahead of it. */
function repo({ facts = true } = {}) {
  const dir = fixtureRepo('xp-target-');
  made.push(dir);
  if (facts) {
    mkdirSync(join(dir, '.claude'));
    writeFileSync(join(dir, '.claude', 'xp.md'), FACTS);
  }
  writeFileSync(join(dir, 'a.txt'), 'one\n');
  commitAll(dir, 'base');
  git(dir, 'switch', '-q', '-c', 'feat/7-thing');
  writeFileSync(join(dir, 'a.txt'), 'two\n');
  commitAll(dir, 'first');
  writeFileSync(join(dir, 'b.txt'), 'three\n');
  commitAll(dir, 'second');
  return dir;
}

const run = (dir, ...args) => spawnSync(process.execPath, [SCRIPT, '--root', dir, ...args], { encoding: 'utf8', timeout: 60_000, env: { ...process.env, CLAUDE_CONFIG_DIR: CONFIG } });
const answer = (r) => JSON.parse(r.stdout);

describe('target.mjs resolves what a review round reads', () => {
  it('names the branch, the local base, the counts and a three-dot range of full refs, with the facts and settings', () => {
    const dir = repo();
    const r = run(dir);
    assert.equal(r.status, 0, r.stderr);
    const a = answer(r);
    assert.deepEqual(
      { ...a.target, sha: undefined },
      { branch: 'feat/7-thing', base: 'main', base_ref: 'refs/heads/main', sha: undefined, ahead: 2, behind: 0, range: 'refs/heads/main...refs/heads/feat/7-thing' },
    );
    assert.equal(a.target.sha, git(dir, 'rev-parse', 'HEAD'));
    assert.equal(a.facts.base_branch, 'main');
    assert.equal(a.settings.fix_rounds, 1);
  });

  it("hands back the settings of the class this session's quest plays, with --session", () => {
    const dir = repo();
    git(dir, 'remote', 'add', 'origin', 'https://github.com/demo/todo.git');
    const SESSION = '0f8a2c4e-1b3d-4e5f-8a9b-0c1d2e3f4a5b';
    const started = spawnSync(process.execPath, [join(PLUGIN, 'scripts', 'quest.mjs'), 'start', '--root', dir, '--issue', '7', '--class', 'knight', '--session', SESSION], { encoding: 'utf8', input: '', env: { ...process.env, CLAUDE_CONFIG_DIR: CONFIG } });
    assert.equal(started.status, 0, started.stderr);
    const a = answer(run(dir, '--session', SESSION));
    assert.deepEqual([a.settings.class, a.settings.from, a.settings.fix_rounds, a.settings.review_level], ['knight', 'quest', 2, 'xhigh']);
    assert.equal(answer(run(dir)).settings.class, 'ranger', 'without the session, your own class');
    assert.equal(run(dir, '--session', '').status, 0, 'a session id that never arrived is no session, not a mistake');
  });

  it('prefers origin/<base> where it exists, and counts how far behind it the branch is', () => {
    const dir = repo();
    git(dir, 'update-ref', 'refs/remotes/origin/main', 'main');
    git(dir, 'switch', '-q', 'main');
    writeFileSync(join(dir, 'c.txt'), 'moved on\n');
    commitAll(dir, 'the base moves');
    git(dir, 'update-ref', 'refs/remotes/origin/main', 'main');
    git(dir, 'switch', '-q', 'feat/7-thing');
    const a = answer(run(dir));
    assert.equal(a.target.base_ref, 'refs/remotes/origin/main');
    assert.deepEqual([a.target.ahead, a.target.behind], [2, 1]);
    assert.equal(a.target.range, 'refs/remotes/origin/main...refs/heads/feat/7-thing');
  });

  it('reads the branch, not a tag that shares its name', () => {
    const dir = repo();
    git(dir, 'tag', 'feat/7-thing', 'main');
    const a = answer(run(dir));
    assert.equal(a.target.ahead, 2);
    assert.equal(a.target.range, 'refs/heads/main...refs/heads/feat/7-thing');
  });
});

describe('target.mjs refuses, by name, rather than let a round guess', () => {
  const refused = (r, pattern) => {
    assert.equal(r.status, 3, r.stdout + r.stderr);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, pattern);
  };

  it('on the base branch itself', () => {
    const dir = repo();
    git(dir, 'switch', '-q', 'main');
    refused(run(dir), /`main` is the base branch/);
  });

  it('on a detached HEAD', () => {
    const dir = repo();
    git(dir, 'switch', '-q', '--detach', 'HEAD');
    refused(run(dir), /HEAD is detached/);
  });

  it('on a branch with nothing ahead of the base', () => {
    const dir = repo();
    git(dir, 'switch', '-q', '-c', 'feat/empty', 'main');
    refused(run(dir), /zero commits ahead/);
  });

  it('on a branch or a base that is absent', () => {
    const dir = repo();
    refused(run(dir, '--branch', 'feat/nope'), /no branch `feat\/nope`.*absent/);
    refused(run(dir, '--base', 'trunk'), /the base `trunk` is absent/);
  });

  it('without the facts (exit 2), and on a mistake in the call (exit 1)', () => {
    const bare = repo({ facts: false });
    const r = run(bare);
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /no facts for .*: xp looked for \.claude\/xp\.md there/);
    assert.match(r.stderr, /Type \/xp:setup to set them up/);
    const dir = repo();
    for (const args of [['--branch'], ['--branch', ''], ['--base', 'main', '--base', 'main'], ['--range', 'x']]) {
      assert.equal(run(dir, ...args).status, 1, args.join(' '));
    }
  });
});
