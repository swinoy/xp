// The two manifests, and the promotion invariant that binds the plugin's ship list to its folders and
// the README.

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { promotionOnDisk, promotionProblems } from './lib/promotion.mjs';
import { MARKETPLACE_MANIFEST, PLUGIN, PLUGIN_MANIFEST, REPO, readJson } from './lib/repo.mjs';

const marketplace = () => readJson(MARKETPLACE_MANIFEST);
const plugin = () => readJson(PLUGIN_MANIFEST);
const AUTHOR = 'Robert Braun';

describe('marketplace.json', () => {
  it('parses, is named swinoy, and lists one plugin, xp, at ./plugins/xp', () => {
    const m = marketplace();
    assert.equal(m.name, 'swinoy');
    assert.equal(m.owner?.name, AUTHOR);
    assert.equal(m.plugins?.length, 1);
    assert.equal(m.plugins[0].name, 'xp');
    assert.equal(m.plugins[0].source, './plugins/xp');
  });

  it('its source resolves to a plugin manifest with the same name', () => {
    // A source that resolves nowhere is caught by `claude plugin validate`; one that resolves to a
    // different plugin's name is not.
    const entry = marketplace().plugins[0];
    const manifest = join(REPO, entry.source, '.claude-plugin', 'plugin.json');
    assert.ok(existsSync(manifest), `the marketplace source resolves nowhere: ${entry.source}`);
    assert.equal(readJson(manifest).name, entry.name);
  });
});

describe('plugin.json', () => {
  it('parses, is named xp, and carries an x.y.z version', () => {
    const p = plugin();
    assert.equal(p.name, 'xp');
    assert.match(p.version, /^\d+\.\d+\.\d+$/);
  });

  it('names its author, its repository and the MIT licence, which LICENSE grants in the same name', () => {
    const p = plugin();
    assert.equal(p.author?.name, AUTHOR);
    assert.equal(p.repository, 'https://github.com/swinoy/xp');
    assert.equal(p.license, 'MIT');
    const licence = readFileSync(join(REPO, 'LICENSE'), 'utf8');
    assert.match(licence, /^MIT License/);
    assert.match(licence, /Copyright \(c\) \d{4} Robert Braun/);
  });

  it('asks for a Claude Code floor and no ceiling, stated the same in the README and product.md', () => {
    const range = plugin().engines?.['claude-code'] ?? '';
    assert.match(range, /^>=\d+\.\d+\.\d+$/, 'engines["claude-code"] must be a floor, >=x.y.z: from 2.1.323, Claude Code won\'t install, update or load xp below it');
    const said = `Claude Code ${range.slice(2)} or newer`;
    for (const doc of ['README.md', 'docs/product.md']) {
      // Markdown wraps lines anywhere, so the words are read with each run of whitespace as one space.
      assert.ok(readFileSync(join(REPO, doc), 'utf8').replace(/\s+/g, ' ').includes(said), `${doc} doesn't say "${said}"`);
    }
  });

  it('carries skills as an explicit array: the ship list, never a directory scan', () => {
    assert.ok(Array.isArray(plugin().skills), 'plugin.json has no skills array, so what ships is no longer written down');
  });
});

describe('the promotion invariant', () => {
  // At Level 0 all three lists are empty, so the clean run below can't fail on its own. The control
  // is what shows the check works: it feeds planted disagreements to the same function and expects
  // each one named. The clean run counts only after the control has passed.
  let controlPassed = false;

  it('CONTROL: every planted disagreement is caught', () => {
    const clean = { pluginDir: PLUGIN, entries: ['./skills/gate'], folders: { gate: 'gate' }, readme: ['gate'] };
    assert.deepEqual(promotionProblems(clean), [], 'the clean fixture must pass, or the planted cases prove nothing');

    const planted = [
      [{ entries: ['./skills/gate', './templates/rules'] }, /"\.\/templates\/rules" is not a \.\/skills\/<name> folder/],
      [{ entries: ['./skills/gate', './skills/../templates'] }, /"\.\/skills\/\.\.\/templates" is not/],
      [{ entries: ['./skills/gate', './skills'] }, /"\.\/skills" is not/],
      [{ entries: ['./skills/gate', './skills/gate/nested'] }, /"\.\/skills\/gate\/nested" is not/],
      [{ entries: ['./skills/gate', 'skills/plan'] }, /"skills\/plan" is not/],
      [{ entries: ['./skills/gate', './skills/gate'] }, /lists "gate" twice/],
      [{ entries: ['./skills/gate', './skills/plan'], readme: ['gate', 'plan'] }, /ships "plan", but skills\/plan\/ doesn't exist/],
      [{ folders: { gate: 'gate', plan: 'plan' } }, /skills\/plan\/ exists, but skills\[\] doesn't ship it/],
      [{ folders: { gate: 'gate-old' } }, /skills\/gate\/SKILL\.md has name: gate-old/],
      [{ folders: { gate: null } }, /skills\/gate\/SKILL\.md has name: \(none\)/],
      [{ readme: [] }, /"gate" ships, but the README's Skills section has no row/],
      [{ readme: ['gate', 'plan'] }, /lists "plan", which doesn't ship/],
      [{ readme: null }, /README\.md has no '## Skills' section/],
    ];
    for (const [change, expected] of planted) {
      const problems = promotionProblems({ ...clean, ...change });
      assert.ok(
        problems.some((p) => expected.test(p)),
        `planted ${JSON.stringify(change)} should be caught as ${expected}, got ${JSON.stringify(problems)}`,
      );
    }
    controlPassed = true;
  });

  it('the skills array, the skills/ folders and the README agree', () => {
    assert.ok(controlPassed, 'the control above did not pass, so a clean result here would prove nothing');
    assert.deepEqual(promotionProblems(promotionOnDisk(REPO, PLUGIN, plugin())), []);
  });
});
