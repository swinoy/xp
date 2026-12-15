// The licences an installed copy carries (D19, D24). An install copies only plugins/xp, so xp's own licence
// and the MIT text of the two skills derived from mattpocock/skills ship inside it, as plain files, and every
// link the plugin's Markdown writes, each footer's licence link among them, resolves there. The eval cases
// ship inside the plugin too, where the runner reads them, and their results never: those stay on the
// machine that ran them. Each detector is proven on a planted tree before the plugin's own scan counts.

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';

import { brokenLinks, footers, notPlainFile, trackedResults } from './lib/licences.mjs';
import { PLUGIN, REPO, git } from './lib/repo.mjs';

const CONTROL_FIRST = 'its planted control did not pass first, so a clean result here would prove nothing';

const base = mkdtempSync(join(tmpdir(), 'xp-licences-'));
after(() => rmSync(base, { recursive: true, force: true }));

/** A plugin tree holding `files` ({ relative path: text }), and its path. */
let n = 0;
function plant(files) {
  const root = join(base, `plugin-${++n}`);
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  return root;
}

describe("xp's own licence", () => {
  it("ships inside the plugin, the same bytes as the repo's LICENSE, both plain files", () => {
    assert.equal(notPlainFile(join(REPO, 'LICENSE')), null, 'LICENSE');
    assert.equal(notPlainFile(join(PLUGIN, 'LICENSE')), null, 'plugins/xp/LICENSE');
    assert.ok(
      readFileSync(join(PLUGIN, 'LICENSE')).equals(readFileSync(join(REPO, 'LICENSE'))),
      "plugins/xp/LICENSE differs from the repo's LICENSE: copy the repo's over it",
    );
  });
});

describe("the derived skills' licence", () => {
  it('ships inside the plugin as a plain file, and only there', () => {
    const file = join(PLUGIN, 'LICENSES', 'mattpocock-MIT.txt');
    assert.equal(notPlainFile(file), null, 'plugins/xp/LICENSES/mattpocock-MIT.txt');
    assert.match(readFileSync(file, 'utf8'), /^MIT License[\s\S]*Matt Pocock/);
    assert.ok(!existsSync(join(REPO, 'LICENSES')), 'a second copy at the repo root could drift from the one that ships');
  });
});

describe("links in the plugin's Markdown", () => {
  let controlPassed = false;

  it('CONTROL: a link that leaves the plugin, one that names no file, and a footer with no licence link each fire', () => {
    const root = plant({
      'skills/a/SKILL.md': 'x\n_Derived from [o/r@1234567](https://github.com/o/r/tree/1234567/a). MIT: [LICENSES/m.txt](../../../../LICENSES/m.txt)._\n',
      'skills/b/SKILL.md': '_Derived from [o/r@1234567](https://github.com/o/r/tree/1234567/b). MIT: [LICENSES/gone.txt](../../LICENSES/gone.txt)._\n',
      'skills/c/SKILL.md': '_Derived from [o/r@1234567](https://github.com/o/r/tree/1234567/c). MIT licence._\n',
      'skills/d/SKILL.md': 'See [the web](https://example.com), [a heading](#top) and [the sidecar](./SIDE.md#part).\n',
      'skills/d/SIDE.md': 'here\n',
      'skills/e/SKILL.md': '_Derived from [o/r@1234567](https://github.com/o/r/tree/1234567/e). MIT: [LICENSES/m.txt](../../LICENSES/m.txt)._\n',
      'LICENSES/m.txt': 'MIT License\n',
    });
    const hits = brokenLinks(root);
    assert.deepEqual(hits.map((h) => h.split(' links ')[0]), ['skills/a/SKILL.md:2', 'skills/b/SKILL.md:1']);
    assert.match(hits[0], /outside the plugin/);
    assert.match(hits[1], /no such file in the plugin/);
    const found = footers(root);
    assert.equal(found.length, 4);
    assert.deepEqual(found.filter((f) => !f.licence).map((f) => f.where), ['skills/c/SKILL.md:1']);
    controlPassed = true;
  });

  it('every one resolves to a file inside the plugin, and every footer links its licence', () => {
    assert.ok(controlPassed, CONTROL_FIRST);
    assert.deepEqual(brokenLinks(PLUGIN), []);
    const found = footers(PLUGIN);
    assert.ok(found.length >= 2, "the two derived skills' footers");
    assert.deepEqual(found.filter((f) => !f.licence).map((f) => f.where), []);
  });
});

describe('the evals', () => {
  let controlPassed = false;

  it('CONTROL: a tracked file under the results folder fires, and a case does not', () => {
    const planted = ['plugins/xp/evals/gate-red/prompt.md', 'plugins/xp/evals/results/2026-12-15/report.html'];
    assert.deepEqual(trackedResults(planted), ['plugins/xp/evals/results/2026-12-15/report.html']);
    controlPassed = true;
  });

  it('ship inside the plugin, and their results never do', () => {
    assert.ok(controlPassed, CONTROL_FIRST);
    const tracked = git(REPO, 'ls-files', '-z', '--', 'plugins/xp/evals').split('\0').filter(Boolean);
    assert.ok(tracked.some((p) => p.endsWith('/prompt.md')), 'no eval case is tracked inside the plugin');
    assert.deepEqual(trackedResults(tracked), []);
    assert.equal(git(REPO, 'check-ignore', 'plugins/xp/evals/results/report.html'), 'plugins/xp/evals/results/report.html');
  });
});
