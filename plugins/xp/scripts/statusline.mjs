#!/usr/bin/env node
// statusline.mjs: xp's status line (D43), one line under Claude Code's input box in a terminal:
//
//   🏹 ranger · Lv 4 · #12 add a dark-mode… · ▰▰▰▰▰▰▰▱▱ review · 520 XP        flavour on
//   waits only at the push · #12 · 7/9 review                                 flavour off
//
// Claude Code runs it as your `statusLine` command, with the session's JSON on stdin. It reads the
// session's id from there, then three files in your Claude configuration folder and one in the clone:
// the session's note (which quest it plays, its class, the ledger), your preferences (only `flavour`),
// the save file, and the quest's `skill` receipts in the ledger, for the furthest stage it reached. It
// never runs git or any other process, and whatever goes wrong it prints a line and exits 0: a status
// line that fails would show an error under every prompt.
//
//   node statusline.mjs                   the line, from the JSON on stdin
//   node statusline.mjs --print-command   the command for your settings' `statusLine`, with forward slashes
//
// IT RUNS FROM THE PLUGIN'S DATA FOLDER, where a SessionStart hook copies it with game/titles.json beside
// it: that folder survives a plugin update, and the plugin's own folder doesn't. So it imports nothing of
// xp's: the level arithmetic lives here, and save.mjs imports it from here, so the card and the status
// line can't disagree about a level. The desktop app shows no status line (field notes); there, /xp:stats
// is the way to see where you stand.

import { readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

/** The map's stages, in order: the status line shows how many lie behind the furthest one reached. */
export const STAGES = Object.freeze(['pick', 'challenge', 'plan', 'build', 'gate', 'docs', 'sync', 'review', 'turn-in']);

/** The titles table: beside this file in the data folder, or in the plugin's game folder. Null when neither reads. */
export function loadTitles(dir = HERE) {
  for (const file of [join(dir, 'titles.json'), join(dir, '..', 'game', 'titles.json')]) {
    try {
      return JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      // the next place
    }
  }
  return null;
}

/** The XP in all that reaching `level` takes: base(L-1) + step(L-1)(L-2), so 0, 100, 250, 450, 700, 1000. */
export const costOf = (level, titles) => titles.cost.base * (level - 1) + titles.cost.step * (level - 1) * (level - 2);

/** Where `xp` stands: `{ level, title, floor, next }`, floor and next being the XP of this level and the next. */
export function levelOf(xp, titles) {
  let level = 1;
  while (costOf(level + 1, titles) <= xp) level++;
  const title = titles.titles.filter((t) => level >= t.from).at(-1).title;
  return { level, title, floor: costOf(level, titles), next: costOf(level + 1, titles) };
}

/** A level's progress bar: ten blocks, filled by how far `xp` is from this level's floor to the next. */
export function bar(xp, titles) {
  const { floor, next } = levelOf(xp, titles);
  const filled = Math.max(0, Math.min(10, Math.round(((xp - floor) / (next - floor)) * 10)));
  return `${'▰'.repeat(filled)}${'▱'.repeat(10 - filled)}`;
}

const isSessionId = (s) => typeof s === 'string' && /^[A-Za-z0-9][A-Za-z0-9-]{7,63}$/.test(s);
const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};
/** A title cut to `n` characters at a word's end, with … where it was cut. */
export function cut(s, n) {
  if ([...s].length <= n) return s;
  let kept = '';
  for (const word of s.split(' ')) {
    const next = kept ? `${kept} ${word}` : word;
    if ([...next].length > n - 1) break;
    kept = next;
  }
  return `${kept || [...s].slice(0, n - 1).join('')}…`;
}

/** Your flavour, from the preferences file's frontmatter: `off` only where it says so. */
export function flavourOf(config) {
  let text = '';
  try {
    text = readFileSync(join(config, 'xp', 'preferences.md'), 'utf8');
  } catch {
    return 'on';
  }
  const fence = /^﻿?---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
  return /^flavour[ \t]*:[ \t]*["']?off["']?[ \t]*(?:#.*)?$/m.test(fence) ? 'off' : 'on';
}

/** The furthest stage of the map a quest's receipts show it reached, as its index in STAGES. */
export function stageOf(ledger, quest) {
  let text = '';
  try {
    text = readFileSync(ledger, 'utf8');
  } catch {
    return 0;
  }
  let furthest = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.includes('"skill"') || !line.includes(quest)) continue;
    let r;
    try {
      r = JSON.parse(line);
    } catch {
      continue;
    }
    if (r?.kind !== 'skill' || r.quest !== quest || typeof r.skill !== 'string') continue;
    const at = STAGES.indexOf(r.skill.replace(/^xp:/, ''));
    if (at > furthest) furthest = at;
    if (/(?:^|:)(?:simplify|code-review)$/.test(r.skill) && furthest < STAGES.indexOf('review')) furthest = STAGES.indexOf('review');
  }
  return furthest;
}

/** The status line for `input` (Claude Code's JSON), from the files in `config`. */
export function statusLine(input, { config, titles = loadTitles() } = {}) {
  const flavour = flavourOf(config);
  const save = readJson(join(config, 'xp', 'save.json'));
  const xp = typeof save?.xp === 'number' && save.xp >= 0 ? save.xp : 0;
  const note = isSessionId(input?.session_id) ? readJson(join(config, 'xp', 'sessions', `${input.session_id}.json`)) : null;
  const quest = note && typeof note.quest === 'string' && Number.isInteger(note.issue) ? note : null;
  const stage = quest ? stageOf(String(quest.ledger ?? ''), quest.quest) : 0;
  if (flavour === 'off') {
    if (!quest) return 'xp · no quest in play';
    // Where the class waits, the first half of its plain line, stands in for its name.
    const waits = typeof quest.plain === 'string' ? quest.plain.split(' · ')[0] : '';
    return [waits, `#${quest.issue}`, `${stage}/${STAGES.length} ${STAGES[stage]}`].filter(Boolean).join(' · ');
  }
  if (!titles) return `${xp} XP`;
  const { level, title } = levelOf(xp, titles);
  if (!quest) return `Lv ${level} ${title} · ${bar(xp, titles)} · ${xp} XP`;
  const who = [quest.icon, quest.class].filter(Boolean).join(' ');
  const map = `${'▰'.repeat(stage)}${'▱'.repeat(STAGES.length - stage)} ${STAGES[stage]}`;
  return [who, `Lv ${level}`, `#${quest.issue}${quest.title ? ` ${cut(quest.title, 20)}` : ''}`, map, `${xp} XP`].filter(Boolean).join(' · ');
}

/** The command for your settings' `statusLine`: node on this very file, its path written with forward slashes. */
export const printCommand = (file = fileURLToPath(import.meta.url)) => `node "${file.replaceAll('\\', '/')}"`;

const real = (p) => {
  try {
    return realpathSync.native(p);
  } catch {
    return resolve(p);
  }
};

function main(argv) {
  if (argv[0] === '--print-command') {
    process.stdout.write(`${printCommand()}\n`);
    return;
  }
  let input = null;
  try {
    input = JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    // no session to read: the line without a quest
  }
  let line = 'xp';
  try {
    line = statusLine(input, { config: process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude') });
  } catch {
    // whatever goes wrong, a line and exit 0
  }
  process.stdout.write(`${line}\n`);
}

if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  try {
    main(process.argv.slice(2));
  } catch {
    process.stdout.write('xp\n');
  }
  process.exitCode = 0;
}
