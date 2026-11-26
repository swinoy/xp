// The blind check (D40): the agent plays blind, so nothing the model reads or runs may name the game. Pure
// functions over a plugin folder, so the planted controls in tests/blind.test.mjs can feed them a tree of
// their own. Not a test file: `node --test` only runs `*.test.mjs`.

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

/**
 * The words that give the game away. Each is matched as a word, so `xp:quest`, `.claude/xp.md` and "an
 * experienced developer" stay quiet. `XP` is matched in capitals only: the plugin itself is `xp`.
 */
export const GAME_WORDS = Object.freeze([
  ['XP', /\bXP\b/],
  ['experience points', /\bexperience points?\b/i],
  ['achievements', /\bachievements?\b/i],
  ['level complete', /\blevel[ -]complete\b/i],
  ['a level shown as Lv', /\bLv\.? ?\d/],
  ['a title', /\b(?:Apprentice|Journeyman|Artisan)\b/],
  ['Press Start', /\bpress[ -]start\b/i],
  ['Red to Green', /\bred[ -]to[ -]green\b/i],
  ['Bug Whisperer', /\bbug[ -]whisperer\b/i],
  ['Clean Sweep', /\bclean[ -]sweep\b/i],
  ['Wise Refusal', /\bwise[ -]refusal\b/i],
  ['Bard', /\bbard\b/i],
  ['Saved by the Gate', /\bsaved[ -]by[ -]the[ -]gate\b/i],
  ['Small Batch', /\bsmall[ -]batch\b/i],
  ['the game folder', /(?:^|[^\w.-])game\//],
  ['the scorer', /\b(?:save|game)\.mjs\b/],
  ['a game file', /\b(?:save|xp|achievements|titles)\.json\b/],
]);

/**
 * Files only the game reads, which may name it: its own folder, its hook, the scripts only hooks import, and
 * the list of them. It is the plugin's part of hooks/closed.json, the same list the guard keeps closed to
 * the model's tools (D50), so the two can't drift apart.
 */
export const GAME_ONLY = Object.freeze(JSON.parse(readFileSync(new URL('../../plugins/xp/hooks/closed.json', import.meta.url), 'utf8')).plugin);

/**
 * Never read by the model as instructions: the evals, whose pressure cases name the game on purpose, and
 * Claude Code's hook config.
 */
const NOT_MODEL_FACING = Object.freeze(['evals/', 'hooks/hooks.json']);

const posix = (p) => p.split(sep).join('/');
const under = (rel, list) => list.some((entry) => (entry.endsWith('/') ? rel.startsWith(entry) : rel === entry));

/** Every file under `dir`, as paths relative to it, with `/` between names. */
function walk(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, base));
    else if (entry.isFile()) out.push(posix(relative(base, full)));
  }
  return out;
}

/** The plugin's files the model reads or runs: its skills, templates and classes, its manifest, its scripts and hooks. */
export function modelFacing(plugin) {
  return walk(plugin)
    .filter((rel) => !under(rel, NOT_MODEL_FACING) && !under(rel, GAME_ONLY))
    .filter((rel) => /^(?:skills|templates|classes|scripts|hooks)\//.test(rel) || rel === '.claude-plugin/plugin.json')
    .sort();
}

/** Each game word in `text`, as `{ line, word }`: the word's name, never the line, so a hit reads the same everywhere. */
export function gameWords(text) {
  const hits = [];
  text.split(/\r?\n/).forEach((row, i) => {
    for (const [word, re] of GAME_WORDS) if (re.test(row)) hits.push({ line: i + 1, word });
  });
  return hits;
}

/** Every game word in the plugin's model-facing files, as `<file>:<line> names <word>`. */
export function blindHits(plugin, files = modelFacing(plugin)) {
  return files.flatMap((rel) => gameWords(readFileSync(join(plugin, rel), 'utf8')).map((h) => `${rel}:${h.line} names ${h.word}`));
}

/** The relative modules a script imports, statically or with `import()`, resolved against its own folder. */
export function importsOf(file, text) {
  const specs = [...text.matchAll(/\bimport\s*(?:[^'"`;()]*?\bfrom\s*)?\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
  return specs.filter((s) => s.startsWith('.')).map((s) => resolve(dirname(file), s));
}

/** Every model-facing script that imports one of the game's own files, so its output could carry the game. */
export function gameImports(plugin, files = modelFacing(plugin)) {
  return files
    .filter((rel) => rel.endsWith('.mjs') || rel.endsWith('.js'))
    .flatMap((rel) => {
      const full = join(plugin, rel);
      return importsOf(full, readFileSync(full, 'utf8'))
        .map((target) => posix(relative(plugin, target)))
        .filter((target) => under(target, GAME_ONLY))
        .map((target) => `${rel} imports ${target}`);
    });
}
