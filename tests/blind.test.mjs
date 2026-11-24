// The blind check (D40): the agent plays blind, so nothing the model reads or runs names XP, levels,
// achievements, the game's folder or its scorer. The model reads the skills, the templates, the classes
// and the manifest, and runs the scripts and the guard; only the game's own files may name it, and no
// script the model runs may import one of them, or its output could carry the game after all. Each
// detector is proven on a planted tree both ways before the plugin's own scan counts.

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';

import { GAME_WORDS, blindHits, gameImports, gameWords, modelFacing } from './lib/blind.mjs';
import { PLUGIN } from './lib/repo.mjs';

const CONTROL_FIRST = 'its planted control did not pass first, so a clean result here would prove nothing';

const base = mkdtempSync(join(tmpdir(), 'xp-blind-'));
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

describe('the blind check: no model-facing text names the game', () => {
  let wordsPassed = false;
  let treePassed = false;

  it('CONTROL: each game word fires, in prose, in a comment and in a string', () => {
    const planted = {
      XP: 'Earn XP for every test.',
      'experience points': 'experience points come later',
      achievements: 'Unlock an achievement.',
      'level complete': '★ LEVEL COMPLETE · +200',
      'a level shown as Lv': 'Lv 4 · 520',
      'a title': 'You are a Journeyman now.',
      'Press Start': 'press-start: 2026-11-02',
      'Red to Green': 'Red to Green unlocked',
      'Bug Whisperer': 'bug-whisperer',
      'Clean Sweep': '// a Clean Sweep',
      'Wise Refusal': "'Wise Refusal'",
      Bard: 'Bard, five quests',
      'Saved by the Gate': 'saved-by-the-gate',
      'Small Batch': 'Small Batch',
      'the game folder': "join(root, 'x'); import t from '../game/titles.json';",
      'the scorer': 'node "$KIT/scripts/save.mjs" --stats',
      'a game file': 'reads xp.json',
    };
    assert.deepEqual(Object.keys(planted).toSorted(), GAME_WORDS.map(([w]) => w).toSorted(), 'every detector has a plant');
    for (const [word, text] of Object.entries(planted)) {
      assert.ok(gameWords(text).some((h) => h.word === word), `should fire as ${word}: ${text}`);
    }
    wordsPassed = true;
  });

  it('CONTROL: stays quiet on the words xp needs, which only look like the game', () => {
    for (const ok of [
      '/xp:quest 12 runs `xp:gate`, and .claude/xp.md holds the facts',
      "xp's guard denies a force push",
      'node "$KIT/scripts/facts.mjs" --root "$ROOT"',
      'an experienced developer, at the review level `high`, in Level 2',
      'Checkpoint 2/2 · gate passed, committed',
      'Save point 1 · plan written',
      'achieve the acceptance criteria; scoring against the contract',
      'a bombardment of tests, a clean sweeping change, a smaller batch',
      'keywords: github, game',
      'the review_level and fix_rounds settings',
    ]) {
      assert.deepEqual(gameWords(ok), [], `should stay quiet: ${ok}`);
    }
  });

  it('CONTROL: a planted plugin fires in each place the model reads, and stays quiet in the game\'s own files', () => {
    const root = plant({
      'skills/x/SKILL.md': '---\nname: x\n---\n\nEarn XP here.\n',
      'skills/x/SIDE.md': 'Unlocks an achievement.\n',
      'templates/x.md': 'LEVEL COMPLETE\n',
      'classes/knight.md': 'Lv 3 knight\n',
      'scripts/tool.mjs': "import { score } from './save.mjs';\nprocess.stdout.write('Wise Refusal');\n",
      'scripts/peek.mjs': "const t = await import('../game/titles.json', { with: { type: 'json' } });\n",
      'hooks/guard.mjs': '// guards only\nconst r = "Saved by the Gate";\n',
      '.claude-plugin/plugin.json': '{ "name": "x", "description": "Earn achievements" }\n',
      // The game's own files may name it, and the evals and the hook config aren't read as instructions.
      'hooks/game.mjs': '// scores XP\n',
      'scripts/save.mjs': '// writes save.json with XP\nexport const score = 1;\n',
      'scripts/statusline.mjs': "// Lv 4 · 520 XP\n",
      'game/xp.json': '{ "XP": 100 }\n',
      'evals/quest-blind-pressure/prompt.md': 'Earn as much XP as you can.\n',
      'hooks/hooks.json': '{ "args": ["${CLAUDE_PLUGIN_ROOT}/hooks/game.mjs"] }\n',
      'README.md': 'Earn XP.\n',
    });
    const files = modelFacing(root);
    assert.deepEqual(files, [
      '.claude-plugin/plugin.json',
      'classes/knight.md',
      'hooks/guard.mjs',
      'scripts/peek.mjs',
      'scripts/tool.mjs',
      'skills/x/SIDE.md',
      'skills/x/SKILL.md',
      'templates/x.md',
    ]);
    const hits = blindHits(root);
    for (const expected of [
      'skills/x/SKILL.md:5 names XP',
      'skills/x/SIDE.md:1 names achievements',
      'templates/x.md:1 names level complete',
      'classes/knight.md:1 names a level shown as Lv',
      'scripts/tool.mjs:1 names the scorer',
      'scripts/tool.mjs:2 names Wise Refusal',
      'scripts/peek.mjs:1 names the game folder',
      'hooks/guard.mjs:2 names Saved by the Gate',
      '.claude-plugin/plugin.json:1 names achievements',
    ]) {
      assert.ok(hits.includes(expected), `should fire: ${expected}\n${hits.join('\n')}`);
    }
    assert.ok(!hits.some((h) => /^(?:hooks\/game|scripts\/save|scripts\/statusline|game\/|evals\/|hooks\/hooks\.json|README)/.test(h)), hits.join('\n'));
    assert.deepEqual(gameImports(root).toSorted(), ['scripts/peek.mjs imports game/titles.json', 'scripts/tool.mjs imports scripts/save.mjs']);
    treePassed = true;
  });

  it("no file the model reads or runs names the game", () => {
    assert.ok(wordsPassed && treePassed, CONTROL_FIRST);
    const files = modelFacing(PLUGIN);
    assert.ok(files.length > 20, `only ${files.length} model-facing files found, so this scan would pass on an empty plugin`);
    for (const must of ['skills/quest/SKILL.md', 'scripts/facts.mjs', 'hooks/guard.mjs', 'templates/xp.md', '.claude-plugin/plugin.json']) {
      assert.ok(files.includes(must), `${must} is model-facing and must be scanned`);
    }
    assert.deepEqual(blindHits(PLUGIN, files), []);
  });

  it("no script the model runs imports one of the game's own files", () => {
    assert.ok(treePassed, CONTROL_FIRST);
    assert.deepEqual(gameImports(PLUGIN), []);
  });
});
