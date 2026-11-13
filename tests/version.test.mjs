// Every change under plugins/ bumps the version, because an installed copy updates only when it changes.

import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

import { REPO, commitAll, fixtureRepo, git, resolves } from './lib/repo.mjs';
import { MANIFEST, bumpFailure, semverGt } from './lib/version.mjs';

describe('the version-bump rule, on planted histories', () => {
  let dir;
  const writeVersion = (v) => {
    mkdirSync(join(dir, 'plugins', 'xp', '.claude-plugin'), { recursive: true });
    writeFileSync(join(dir, ...MANIFEST.split('/')), `${JSON.stringify({ version: v })}\n`);
  };
  /** HEAD on `branch` at `start`, with a clean tree. */
  const at = (branch, start) => {
    git(dir, 'checkout', '-q', '-f', '-B', branch, start);
    git(dir, 'clean', '-fdq');
  };

  before(() => {
    dir = fixtureRepo('xp-bump-');
    writeFileSync(join(dir, 'README.md'), 'a base with no plugin yet\n');
    commitAll(dir, 'base without a plugin');
    git(dir, 'branch', 'bare');
    writeVersion('0.0.1');
    commitAll(dir, '0.0.1');
    writeVersion('0.0.2');
    commitAll(dir, "someone else's bump merges");
    git(dir, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  it('compares versions as numbers, not strings', () => {
    assert.equal(semverGt('0.0.10', '0.0.9'), true);
    assert.equal(semverGt('0.1.0', '0.0.9'), true);
    assert.equal(semverGt('0.0.2', '0.0.2'), false);
    assert.equal(semverGt('0.0.1', '0.0.2'), false);
  });

  it('passes at the tip with nothing changed', () => {
    at('main', 'origin/main');
    assert.equal(bumpFailure(dir, 'origin/main'), undefined);
  });

  it('fails an unbumped change under plugins/ at the tip, even an untracked one, and passes it once bumped', () => {
    at('main', 'origin/main');
    writeFileSync(join(dir, 'plugins', 'xp', 'x.md'), '\n');
    assert.match(bumpFailure(dir, 'origin/main'), /not greater than origin\/main's 0\.0\.2/);
    writeVersion('0.0.3');
    assert.equal(bumpFailure(dir, 'origin/main'), undefined);
  });

  it('fails a version that goes down', () => {
    at('main', 'origin/main');
    writeFileSync(join(dir, 'plugins', 'xp', 'x.md'), '\n');
    writeVersion('0.0.1');
    assert.match(bumpFailure(dir, 'origin/main'), /0\.0\.1 is not greater than origin\/main's 0\.0\.2/);
  });

  it('on a main that is merely behind, names the gap and says pull, not that the version must match', () => {
    at('main', 'origin/main~1');
    const failure = bumpFailure(dir, 'origin/main');
    assert.match(failure, /1 commit behind origin\/main/);
    assert.match(failure, /0\.0\.2/);
    assert.match(failure, /\bpull\b/i);
    assert.match(failure, /do not bump/);
    assert.doesNotMatch(failure, /must match/);
  });

  it('on a branch behind its base whose commits touch nothing under plugins/, says merge the base', () => {
    at('side', 'origin/main~1');
    writeFileSync(join(dir, 'notes.md'), '\n');
    commitAll(dir, 'a change outside plugins/');
    const failure = bumpFailure(dir, 'origin/main');
    assert.match(failure, /1 commit behind origin\/main/);
    assert.match(failure, /merge origin\/main/i);
    assert.match(failure, /do not bump/);
    assert.doesNotMatch(failure, /must match/);
  });

  it('on the first pull request, whose base has no plugin manifest yet, reads nothing and passes', () => {
    at('first', 'bare');
    writeVersion('0.0.1');
    writeFileSync(join(dir, 'plugins', 'xp', 'x.md'), '\n');
    assert.equal(bumpFailure(dir, 'bare'), undefined);
    commitAll(dir, 'the first plugin');
    assert.equal(bumpFailure(dir, 'bare'), undefined);
  });
});

describe('this repo keeps the version-bump rule', () => {
  it("the version is greater than each base's tip whenever plugins/ changed since the merge-base", (t) => {
    if (!resolves(REPO, 'HEAD')) {
      t.skip('no commits yet, so there is no base to compare with; the first commit sets the first version');
      return;
    }
    // On a pull request the base is the PR's target, whatever its name. Elsewhere, both spellings of main:
    // on a push to main the merge-base is HEAD itself, so this passes and the pull request run is where the
    // rule bites. A check that can't find a base fails rather than passing quietly.
    const candidates = process.env.GITHUB_BASE_REF ? [`origin/${process.env.GITHUB_BASE_REF}`] : ['origin/main', 'main'];
    const refs = candidates.filter((r) => resolves(REPO, r));
    assert.ok(refs.length > 0, `none of ${candidates.join(', ')} resolves, so the bump rule can't be checked here (CI checks out with fetch-depth: 0 for this)`);
    for (const ref of refs) {
      const failure = bumpFailure(REPO, ref);
      assert.equal(failure, undefined, failure);
    }
  });
});
