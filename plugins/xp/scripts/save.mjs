#!/usr/bin/env node
// save.mjs: the game's scorer. It prices a quest's receipts against the table in game/xp.json, keeps the
// save file, and draws the level-complete card.
//
//   node save.mjs --stats     where you stand: level, title, XP, your class, achievements, the last quests
//   node save.mjs --check     whether the save file can be read, and written
//
// IMPORTED ONLY BY THE GAME'S HOOK, hooks/game.mjs. No skill runs this script and no text the model reads
// names it, so the agent never sees the table or the score (D40). Its own command line only reads.
//
// SCORING (D39, D40). A quest turned in is scored at the end of the turn that opened its pull request,
// from what scripts and hooks recorded, one `gh pr view` and local git, never from the chat:
//
//   turned in   100  the pull request is a draft, its head is the quest's branch, and it closes the issue
//   red first    10  each behaviour seen red and then green, both measured, on changed work; at most 5
//   converged    30  the review's last stop before the pull request was converged
//   small diff   20  the pull request's three-dot diff, binary files counted as 0, under 200 lines
//   gate saved   15  a gate that ran and failed, then a green one, before the pull request
//   docs         10  a commit in the docs stage's window that the pull request's head contains
//
// A refusal is scored when the very next prompt after a refusing verdict is `agree`: 50, once per issue,
// ever. Proof records, and receipts that name no quest, count only on the quest's branch, inside its
// window, at a commit the pull request's head contains (ledger.mjs `assign`).
//
// THE SAVE FILE (D41) is `xp/save.json` in your Claude configuration folder: `version`, `xp`,
// `achievements` ({ id: date }) and `quests`, each with its whole evidence, uncapped, so a badge added
// later can read old quests. Adding a key keeps version 1, and keys this script doesn't know are kept as
// they are. A file it can't read, or one with a newer version, is never written. A write takes a lock and
// renames a temporary file into place, and scoring a quest twice changes nothing. Level and title are
// worked out from XP each time, never stored.
//
// THE CARD follows your flavour (D42): with it on, the level-complete card; with it off, one plain line of
// what the scripts recorded, with no score, no level and no badge. The save keeps score either way.

import { spawnSync } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isEntryPoint } from './entry.mjs';
import { configDir, iconOf, preferredClass, readPreferences, settingsFor } from './facts.mjs';
import { REFUSING, append, assign, fold, read } from './ledger.mjs';
import { ask } from './probe.mjs';
import { bar as barFor, costOf as costFor, levelOf as levelFor } from './statusline.mjs';

const GAME = join(dirname(fileURLToPath(import.meta.url)), '..', 'game');
const table = (name) => JSON.parse(readFileSync(join(GAME, name), 'utf8'));
export const XP_TABLE = table('xp.json');
export const TITLES = table('titles.json');
export const ACHIEVEMENTS = table('achievements.json');

/** The save file can't be read, or is newer than this script: it is never written (D41). */
export class SaveRefused extends Error {}
/** GitHub couldn't be asked: the quest stays pending, for the next turn's end. */
export class Retry extends Error {}
/** The quest can't be scored at all, now or later: its note is dropped. */
export class Unscorable extends Error {}

const line = (id) => XP_TABLE.lines.find((l) => l.id === id);

// ---------------------------------------------------------------------------------------------------
// Levels and titles, from XP, never stored
// ---------------------------------------------------------------------------------------------------

// The arithmetic lives in statusline.mjs, which runs from the plugin's data folder and so can import
// nothing of xp's: one implementation, so the card and the status line can't disagree about a level.

/** The XP in all that reaching `level` takes: base(L-1) + step(L-1)(L-2), so 0, 100, 250, 450, 700, 1000. */
export const costOf = (level) => costFor(level, TITLES);

/** Where `xp` stands: `{ level, title, floor, next }`, floor and next being the XP of this level and the next. */
export const levelOf = (xp) => levelFor(xp, TITLES);

// ---------------------------------------------------------------------------------------------------
// The evidence for a quest turned in
// ---------------------------------------------------------------------------------------------------

const ms = (iso) => Date.parse(iso);
const STAGE_SKILLS = ['xp:plan', 'xp:build', 'xp:docs', 'xp:sync', 'xp:review', 'xp:turn-in'];
export const STAGES = Object.freeze(['pick', 'challenge', 'plan', 'build', 'gate', 'docs', 'sync', 'review', 'turn-in']);

/** Whether a pull request's body or GitHub's own links say it closes `issue`. */
export function closesIssue(view, issue) {
  if ((view.closingIssuesReferences ?? []).some((i) => Number(i?.number) === issue)) return true;
  return new RegExp(`\\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\\s*:?\\s+#${issue}\\b`, 'i').test(view.body ?? '');
}

/** `git diff --numstat` read as changed lines, a binary file (`-`) counted as 0. */
export function diffOf(numstat) {
  let additions = 0;
  let deletions = 0;
  let files = 0;
  for (const row of numstat.split(/\r?\n/)) {
    const m = /^(\d+|-)\t(\d+|-)\t/.exec(row);
    if (!m) continue;
    files++;
    additions += m[1] === '-' ? 0 : Number(m[1]);
    deletions += m[2] === '-' ? 0 : Number(m[2]);
  }
  return { additions, deletions, files, lines: additions + deletions };
}

/**
 * Behaviours seen red, then green, both measured, the green on different work than the red where both
 * runs carry a fingerprint: a test that went green with nothing changed was never failing for its reason.
 */
export function redFirst(runs) {
  const by = new Map();
  for (const r of runs.toSorted((a, b) => ms(a.at) - ms(b.at))) {
    if (r.result !== 'red' && r.result !== 'green') continue; // unmeasured never counts
    const key = String(r.behaviour ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!key) continue;
    by.set(key, [...(by.get(key) ?? []), r]);
  }
  let n = 0;
  for (const list of by.values()) {
    const red = list.findIndex((r) => r.result === 'red');
    if (red === -1) continue;
    if (list.slice(red + 1).some((g) => g.result === 'green' && !(g.tree && list[red].tree && g.tree === list[red].tree))) n++;
  }
  return n;
}

/**
 * The evidence for a quest whose pull request `view` (gh's answer) is open, uncapped. `run(name, args)`
 * answers `{ ok, out }`: the real git, or a test's stand-in.
 */
export function evidenceOf({ quest, records, proof, view, common, run }) {
  const until = quest.pr?.at ?? new Date().toISOString();
  const before = (r) => ms(r.at) <= ms(until);
  const git = (...args) => run('git', ['--git-dir', common, ...args]);
  const head = view.headRefOid;
  const known = new Map();
  const isAncestor = (sha) => {
    if (!known.has(sha)) known.set(sha, Boolean(head && git('merge-base', '--is-ancestor', sha, head).ok));
    return known.get(sha);
  };
  const place = { branch: view.headRefName, from: quest.started, until, isAncestor };
  const untagged = (kind) => assign(records.filter((r) => r.kind === kind && !r.quest), place);
  const tagged = (kind) => records.filter((r) => r.kind === kind && r.quest === quest.id && before(r));

  // The branch the quest worked on, from its own gates and stops; the pull request's where it ran none.
  const worked =
    [...tagged('gate'), ...tagged('stop'), ...tagged('written')]
      .filter((r) => r.branch)
      .toSorted((a, b) => ms(a.at) - ms(b.at))
      .at(-1)?.branch ?? quest.pr?.branch ?? view.headRefName;
  const closes = closesIssue(view, quest.issue);
  const why = [];
  if (view.isDraft !== true) why.push("the pull request isn't a draft");
  if (view.headRefName !== worked) why.push(`its head isn't the quest's branch, ${worked}`);
  if (!closes) why.push(`it doesn't close #${quest.issue}`);

  const gates = [...tagged('gate'), ...untagged('gate')].toSorted((a, b) => ms(a.at) - ms(b.at));
  const firstRed = gates.findIndex((g) => g.result === 'red');
  const stops = tagged('stop');
  const skills = quest.skills.filter(before);
  const firstOf = (name) => skills.find((s) => s.skill === name)?.at ?? null;
  const nextOf = (at, names) => skills.find((s) => names.includes(s.skill) && ms(s.at) > ms(at))?.at ?? until;

  const baseRef = [`refs/remotes/origin/${view.baseRefName}`, `refs/heads/${view.baseRefName}`].find((ref) => git('rev-parse', '--verify', '--quiet', ref).ok);
  const numstat = baseRef && head ? git('diff', '--numstat', `${baseRef}...${head}`) : { ok: false };
  const log = baseRef && head ? git('log', '--format=%H %ct', `${baseRef}..${head}`) : { ok: false };
  const commits = log.ok ? log.out.split(/\r?\n/).filter(Boolean).map((row) => ({ sha: row.split(' ')[0], at: Number(row.split(' ')[1]) * 1000 })) : [];
  const within = (from, to) => (from ? commits.filter((c) => c.at >= ms(from) - 2000 && c.at <= ms(to)).length : 0);

  const docsAt = firstOf('xp:docs');
  const reviewAt = firstOf('xp:review');
  const reviewEnd = reviewAt ? (stops.find((s) => ms(s.at) >= ms(reviewAt))?.at ?? nextOf(reviewAt, ['xp:turn-in'])) : null;
  const seen = new Set(['pick']);
  if (quest.verdict || skills.some((s) => s.skill === 'xp:challenge')) seen.add('challenge');
  for (const s of STAGE_SKILLS) if (skills.some((x) => x.skill === s)) seen.add(s.slice(3));
  if (gates.length || skills.some((s) => s.skill === 'xp:gate')) seen.add('gate');
  seen.add('turn-in');

  return {
    turned_in: why.length === 0,
    not_counted: why,
    pr: view.number,
    red_first: redFirst(assign(proof, place)),
    stop: stops.at(-1)?.stop ?? null,
    diff: numstat.ok ? diffOf(numstat.out) : null,
    gate_saved: firstRed !== -1 && gates.slice(firstRed + 1).some((g) => g.result === 'green'),
    gates: Object.fromEntries(['green', 'red', 'cant-run', 'none'].map((r) => [r, gates.filter((g) => g.result === r).length])),
    docs: docsAt ? within(docsAt, nextOf(docsAt, ['xp:sync', 'xp:review', 'xp:turn-in'])) : 0,
    fixed: reviewAt ? within(reviewAt, reviewEnd) : 0,
    written: tagged('written').length + untagged('written').length,
    diagnose: skills.some((s) => /(?:^|:)diagnose$/.test(s.skill)),
    code_reviews: skills.filter((s) => /(?:^|:)code-review$/.test(s.skill)).length,
    stages: STAGES.filter((s) => seen.has(s)),
    minutes: Math.max(0, Math.round((ms(until) - ms(quest.started)) / 60000)),
  };
}

// ---------------------------------------------------------------------------------------------------
// Pricing, and the badges
// ---------------------------------------------------------------------------------------------------

/** What each line of the table pays for this evidence; `refusedBefore` says this issue's refusal already paid. */
export function price(evidence, { refusedBefore = false } = {}) {
  const earned = {};
  const pay = (id, ok, xp = line(id).xp) => {
    if (ok && xp > 0) earned[id] = xp;
  };
  const t = evidence.turned_in === true;
  pay('turned_in', t);
  pay('red_first', t, Math.min(evidence.red_first ?? 0, line('red_first').max) * line('red_first').xp);
  pay('wise_refusal', evidence.agreed === true && !refusedBefore);
  pay('converged', t && evidence.stop === 'converged');
  pay('small_diff', t && evidence.diff != null && evidence.diff.lines < line('small_diff').under);
  pay('gate_saved', t && evidence.gate_saved === true);
  pay('docs', t && evidence.docs > 0);
  return { earned, total: Object.values(earned).reduce((a, b) => a + b, 0) };
}

const turnedIn = (q) => q?.ended === 'turned-in';
const ev = (q) => q?.evidence ?? {};

/** One predicate per badge in game/achievements.json, over the save's quests in order; a test holds the two sets equal. */
export const PREDICATES = Object.freeze({
  'press-start': (quests) => quests.some(turnedIn),
  'red-to-green': (quests) => quests.reduce((n, q) => n + (turnedIn(q) ? Number(ev(q).red_first) || 0 : 0), 0) >= 10,
  'bug-whisperer': (quests) => quests.some((q) => turnedIn(q) && ev(q).diagnose === true),
  'clean-sweep': (quests) => quests.some((q) => turnedIn(q) && ev(q).code_reviews === 1 && ev(q).stop === 'converged'),
  'wise-refusal': (quests) => quests.some((q) => q.ended === 'refused' && ev(q).agreed === true),
  bard: (quests) => quests.filter((q) => turnedIn(q) && ev(q).docs > 0).length >= 5,
  'saved-by-the-gate': (quests) => quests.some((q) => turnedIn(q) && ev(q).gate_saved === true),
  'small-batch': (quests) => {
    let row = 0;
    for (const q of quests) {
      if (q.ended === 'refused') continue; // a refusal doesn't break the row, nor add to it
      row = turnedIn(q) && ev(q).diff && ev(q).diff.lines < line('small_diff').under ? row + 1 : 0;
      if (row >= 5) return true;
    }
    return false;
  },
});

// ---------------------------------------------------------------------------------------------------
// The save file
// ---------------------------------------------------------------------------------------------------

export const saveFile = (config = configDir()) => join(config, 'xp', 'save.json');
const fresh = () => ({ version: 1, xp: 0, achievements: {}, quests: [] });

/** The save file, or a fresh one where there is none. Throws SaveRefused on one it must not write. */
export function readSave(file) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return fresh();
    throw new SaveRefused(`the save file can't be read (${err.code ?? err.message}), so xp leaves it as it is`);
  }
  let save;
  try {
    save = JSON.parse(text);
  } catch {
    throw new SaveRefused("the save file isn't JSON any more, so xp leaves it as it is");
  }
  if (!save || typeof save !== 'object' || Array.isArray(save)) throw new SaveRefused("the save file isn't an object, so xp leaves it as it is");
  if (typeof save.version === 'number' && save.version > 1) {
    throw new SaveRefused(`the save file is version ${save.version}, newer than this xp writes, so xp leaves it as it is: update xp`);
  }
  if (save.version !== 1) throw new SaveRefused('the save file has no version xp knows, so xp leaves it as it is');
  if (typeof save.xp !== 'number' || !Array.isArray(save.quests) || !save.achievements || typeof save.achievements !== 'object' || Array.isArray(save.achievements)) {
    throw new SaveRefused('the save file is missing `xp`, `achievements` or `quests`, or holds the wrong kind of value, so xp leaves it as it is');
  }
  return save;
}

const pause = (n) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, n);

/** Runs `fn` holding the save file's lock: a file made with `wx`, broken only once it is a minute old. */
export function withLock(file, fn, { tries = 50, wait = 100, stale = 60_000 } = {}) {
  const lock = `${file}.lock`;
  mkdirSync(dirname(file), { recursive: true });
  for (let i = 0; ; i++) {
    try {
      closeSync(openSync(lock, 'wx'));
      break;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      let age = 0;
      try {
        age = Date.now() - statSync(lock).mtimeMs;
      } catch {
        continue; // it went away while we looked
      }
      if (age > stale) {
        rmSync(lock, { force: true });
        continue;
      }
      if (i >= tries) throw new Retry('the save file is locked by another writer');
      pause(wait);
    }
  }
  try {
    return fn();
  } finally {
    rmSync(lock, { force: true });
  }
}

/** Writes the save through a sibling renamed into place, so a reader never meets half a file. */
function writeSave(file, save) {
  const part = `${file}.${process.pid}.part`;
  writeFileSync(part, `${JSON.stringify(save, null, 2)}\n`);
  renameSync(part, file);
}

/** The local day, so an evening's quest isn't dated tomorrow. */
export const dayOf = (now) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

/**
 * Adds one quest to the save, priced against the quests already there, and unlocks what it earns. A quest
 * already in the save changes nothing: its entry comes back as it was, with `repeat`.
 */
export function addQuest(file, entry, { now = new Date() } = {}) {
  return withLock(file, () => {
    const save = readSave(file);
    const before = levelOf(save.xp);
    const existing = save.quests.find((q) => q.id === entry.id);
    if (existing) return { save, entry: existing, before, newly: existing.unlocked ?? [], repeat: true };
    const refusedBefore = save.quests.some((q) => q.quest === entry.quest && (q.earned?.wise_refusal ?? 0) > 0);
    const { earned, total } = price(entry.evidence, { refusedBefore });
    const added = { ...entry, xp: total, earned, table: XP_TABLE.version, date: dayOf(now), at: now.toISOString() };
    save.quests.push(added);
    save.xp += total;
    const newly = ACHIEVEMENTS.achievements.map((a) => a.id).filter((id) => !Object.hasOwn(save.achievements, id) && PREDICATES[id](save.quests));
    for (const id of newly) save.achievements[id] = added.date;
    added.unlocked = newly;
    writeSave(file, save);
    return { save, entry: added, before, newly, repeat: false };
  });
}

// ---------------------------------------------------------------------------------------------------
// Scoring, as the hook calls it
// ---------------------------------------------------------------------------------------------------

/** git and gh as the scorer asks them: `{ ok, out, err }`, never a throw; gh through probe's runner, shims and all. */
export function realRun(name, args) {
  if (name !== 'git') return ask(name, args);
  const r = spawnSync('git', args, { encoding: 'utf8', timeout: 30_000, windowsHide: true });
  return { ok: r.status === 0, out: String(r.stdout ?? '').trim(), err: String(r.stderr ?? r.error?.message ?? '').trim() };
}

const PR_FIELDS = 'number,url,title,isDraft,state,headRefName,headRefOid,baseRefName,closingIssuesReferences,body';
const keyOf = (quest) => `${quest.repo}#${quest.issue}`;

/** The quest a pending note names, folded from its ledger. Throws Unscorable when it isn't there. */
function questOf(pending) {
  const records = read(pending.ledger);
  const quest = fold(records).get(pending.quest);
  if (!quest) throw new Unscorable(`the ledger has no quest ${pending.quest}`);
  return { records, quest };
}

/**
 * Whether your flavour is off: then the card is one plain line, and the save keeps score all the same
 * (D42). A preferences file that can't be read leaves the game's card on: scoring never stops on it.
 */
export function plainFor(config = configDir()) {
  try {
    return readPreferences(config).preferences.flavour === 'off';
  } catch {
    return false;
  }
}

/** The card for a quest already in the save, or null. For an answer given twice: the save stays as it is. */
export function cardFor(questId, { config = configDir() } = {}) {
  const save = readSave(saveFile(config));
  const entry = save.quests.find((q) => q.id === questId);
  return entry ? renderCard({ entry, save, before: null, newly: entry.unlocked ?? [] }, { plain: plainFor(config) }) : null;
}

/**
 * Scores the quest a pull request turned in. `pending` is the hook's note: the quest, its ledger and git
 * folder, and the pull request. Returns `{ card, entry, repeat }`. Throws Retry when GitHub can't be asked
 * or the save is locked, so the note stays for the next turn's end; Unscorable or SaveRefused otherwise.
 */
export function scoreTurnIn(pending, { config = configDir(), run = realRun, now = new Date() } = {}) {
  const { records, quest } = questOf(pending);
  const repo = /^github:([\w.-]+\/[\w.-]+)$/.exec(quest.repo ?? '')?.[1];
  if (!repo) throw new Unscorable(`the quest's repo, ${quest.repo}, isn't on GitHub`);
  const target = pending.pr?.number ? String(pending.pr.number) : pending.pr?.branch;
  if (!target) throw new Unscorable('the note names no pull request');
  const asked = run('gh', ['pr', 'view', target, '--repo', repo, '--json', PR_FIELDS]);
  if (!asked.ok) throw new Retry(`gh pr view didn't answer: ${String(asked.err || asked.out).split('\n')[0]}`);
  let view;
  try {
    view = JSON.parse(asked.out);
  } catch {
    throw new Retry("gh pr view's answer wasn't JSON");
  }
  const proof = read(join(pending.common, 'xp', 'proof.jsonl'));
  const evidence = evidenceOf({ quest, records, proof, view, common: pending.common, run });
  const entry = { quest: keyOf(quest), id: quest.id, ended: evidence.turned_in ? 'turned-in' : 'not-counted', class: pending.class ?? 'ranger', pr: view.number, title: view.title ?? null, minutes: evidence.minutes, evidence };
  const result = addQuest(saveFile(config), entry, { now });
  if (!quest.ended) append(pending.ledger, { kind: 'end', quest: quest.id, session: pending.session ?? null, ended: entry.ended });
  return { card: renderCard(result, { plain: plainFor(config) }), entry: result.entry, repeat: result.repeat };
}

/**
 * Scores a refusal the player agreed with. `pending` is the note `quest.mjs verdict` left. Returns
 * `{ card, entry, repeat }`; an issue whose refusal already paid scores 0 this time, and says so.
 */
export function scoreRefusal(pending, { config = configDir(), now = new Date() } = {}) {
  const { quest } = questOf(pending);
  if (!REFUSING.includes(quest.verdict)) throw new Unscorable(`the quest's last verdict, ${quest.verdict}, turns nothing down`);
  const evidence = { turned_in: false, refused: quest.verdict, agreed: true, stages: ['pick', 'challenge'], minutes: Math.max(0, Math.round((now - ms(quest.started)) / 60000)) };
  const entry = { quest: keyOf(quest), id: quest.id, ended: 'refused', class: pending.class ?? 'ranger', pr: null, title: null, minutes: evidence.minutes, evidence };
  const result = addQuest(saveFile(config), entry, { now });
  if (!quest.ended) {
    append(pending.ledger, { kind: 'agreed', quest: quest.id, session: pending.session ?? null });
    append(pending.ledger, { kind: 'end', quest: quest.id, session: pending.session ?? null, ended: 'refused' });
  }
  return { card: renderCard(result, { plain: plainFor(config) }), entry: result.entry, repeat: result.repeat };
}

// ---------------------------------------------------------------------------------------------------
// The card
// ---------------------------------------------------------------------------------------------------

// The card reads the same in a terminal and in the desktop app, which squeezes every run of spaces to one,
// sets the text in a proportional font and wraps it at its box's edge (field notes, 2026-11-25). So it is
// laid out one fact a line, each opening with an emoji or a word as its marker, nothing lined up with
// spaces and no rule across it, every line within CARD_WIDTH columns as a terminal counts them, but for a
// reason a quest wasn't counted, which is kept whole and wraps as any prose does.

/** The widest a card's line may be, in a terminal's columns, with room to spare in the app's box. */
export const CARD_WIDTH = 48;
const PICTURE = /\p{Extended_Pictographic}/u;
/** A line's width in a terminal's columns: a pictograph takes two, a joiner or a variation selector none. */
export const columns = (s) => [...s].reduce((n, ch) => n + (PICTURE.test(ch) ? 2 : /[‍︎️]/.test(ch) ? 0 : 1), 0);
/** `s` cut to `n` columns, with … where it was cut. */
const cut = (s, n) => {
  if (columns(s) <= n) return s;
  let out = '';
  for (const ch of s) {
    if (columns(`${out}${ch}…`) > n) break;
    out += ch;
  }
  return `${out}…`;
};
/** Parts joined by ` · ` into lines that each open with `marker` and fit the card. */
function wrap(marker, parts) {
  const rows = [];
  let row = '';
  for (const p of parts) {
    const next = row ? `${row} · ${p}` : `${marker} ${p}`;
    if (row && columns(next) > CARD_WIDTH) {
      rows.push(row);
      row = `${marker} ${p}`;
    } else row = next;
  }
  if (row) rows.push(row);
  return rows;
}
const badge = (id) => ACHIEVEMENTS.achievements.find((a) => a.id === id);

/** A level's progress bar: ten blocks, filled by how far `xp` is from this level's floor to the next. */
export const bar = (xp) => barFor(xp, TITLES);

/** The XP lines: the total, then each earned line's label and points. */
function xpLines(entry) {
  const parts = XP_TABLE.lines.filter((l) => entry.earned?.[l.id]).map((l) => `${l.label} ${entry.earned[l.id]}`);
  return wrap('⭐', [`+${entry.xp} XP`, ...(parts.length ? parts : ['nothing this time'])]);
}

/**
 * With flavour off, the card is one plain line of what the scripts recorded: no score, no level, no badge.
 */
export function renderPlain({ entry }) {
  const e = entry.evidence ?? {};
  const issue = entry.quest.split('#').pop();
  if (entry.ended === 'refused') return `Recorded · #${issue} turned down at the challenge: ${e.refused} · you agreed`;
  if (entry.ended === 'not-counted') return `Recorded · #${issue} → PR #${entry.pr}, not counted: ${(e.not_counted ?? []).join('; ')}`;
  const tests = e.red_first ? `${e.red_first} test${e.red_first === 1 ? '' : 's'} seen failing first` : 'no test seen failing first';
  const parts = [`#${issue} → draft PR #${entry.pr}`, tests, e.stop ? `review ${e.stop}` : 'no review stop'];
  if (e.diff) parts.push(`+${e.diff.additions} −${e.diff.deletions}`);
  return `Recorded · ${parts.join(' · ')}`;
}

/** The line that ends a card where it was just earned: /xp:stats shows it again, in the app too. */
export const AGAIN = '👉 /xp:stats shows this card again';

/**
 * The level-complete card, for the player alone: a Stop hook's message, or a blocked prompt's reason.
 * `again` ends it with the line that says /xp:stats shows it again, and `level` shows the level it left you
 * at; /xp:stats leaves both out, since it shows the level right below.
 */
export function renderCard({ entry, save, newly = [] }, { plain = false, again = true, level: showLevel = true } = {}) {
  if (plain) return renderPlain({ entry });
  const e = entry.evidence ?? {};
  const issue = entry.quest.split('#').pop();
  const when = [entry.class, ...(entry.minutes != null ? [entry.minutes < 1 ? 'under a minute' : `${entry.minutes} min`] : [])].join(' · ');
  const out = [];
  if (entry.ended === 'not-counted') {
    out.push(`🏁 QUEST NOT COUNTED · ${when}`, `#${issue} → PR #${entry.pr}`);
    // A reason is kept whole, never cut: it is the one thing this card has to say.
    for (const why of e.not_counted ?? []) out.push(`✗ ${why}`);
    if (again) out.push('👉 /xp:stats shows where you stand');
    return out.join('\n');
  }
  out.push(`🏁 LEVEL COMPLETE · ${when}`);
  if (entry.ended === 'refused') {
    out.push(`#${issue} turned down at the challenge`, `❎ ${e.refused} · you agreed`, '✓ pick ✓ challenge');
  } else {
    out.push(cut(`#${issue} ${entry.title ?? ''}`.trim(), CARD_WIDTH), `→ draft PR #${entry.pr}`);
    const marks = STAGES.map((s) => `${(e.stages ?? []).includes(s) ? '✓' : '·'} ${s}`);
    out.push(marks.slice(0, 5).join(' '), marks.slice(5).join(' '));
    out.push(`🧪 tests: ${e.red_first ? `${e.red_first} seen failing first` : 'none seen failing first'}`);
    out.push(...wrap('🔁', [e.stop ? `review: ${e.stop}` : 'review: none', ...(e.stop ? [`${e.fixed ?? 0} fixed`, `${e.written ?? 0} written down`] : [])]));
    if (e.diff) out.push(`📐 diff: +${e.diff.additions} −${e.diff.deletions} in ${e.diff.files} file${e.diff.files === 1 ? '' : 's'}`);
  }
  out.push(...xpLines(entry));
  if (entry.ended === 'refused' && !entry.earned?.wise_refusal) out.push("⭐ this issue's refusal already counted once");
  if (showLevel) {
    const { level, title, next } = levelOf(save.xp);
    out.push(`📈 Lv ${level} ${title} · ${save.xp} / ${next}`, `📈 ${bar(save.xp)} ${next - save.xp} to go`);
  }
  for (const a of newly.map(badge).filter(Boolean)) out.push(`🏆 unlocked: ${a.badge} ${a.name}`);
  if (again) out.push(AGAIN);
  return out.join('\n');
}

// ---------------------------------------------------------------------------------------------------
// The command line: it only reads
// ---------------------------------------------------------------------------------------------------

const ENDED = { 'turned-in': 'turned in', refused: 'turned down', 'not-counted': 'not counted' };
/** A quest's line in the stats: its day, its repo and issue, how it ended, and with flavour on its XP. */
const questLine = (q, plain) => [q.date, String(q.quest).replace(/^github:/, ''), ENDED[q.ended] ?? q.ended, ...(plain ? [] : [`+${q.xp}`])].join(' · ');

/**
 * Where you stand, as lines, one fact a line (/xp:stats, D44), opening with the last quest's card. Then,
 * with flavour on: level, title and XP, the
 * bar to the next level, your class beside what it does, each badge, and the last five quests. With
 * flavour off (`plain`): what your class does, how many quests ended how, and the last five, with no
 * score. `klass` is your class's settings, read from your preferences.
 */
export function stats(save, { plain = false, klass = null } = {}) {
  const last = save.quests.slice(-5).reverse();
  // It opens with the last quest's card: in the desktop app a Stop hook's card folds out of sight, while
  // the answer to a blocked prompt, as this one is, shows at once.
  const latest = save.quests.at(-1);
  const opening = latest ? [renderCard({ entry: latest, save, newly: latest.unlocked ?? [] }, { plain, again: false, level: false }), ''] : [];
  if (plain) {
    const count = (ended) => save.quests.filter((q) => q.ended === ended).length;
    const out = [...opening, ...(klass ? [klass.plain] : [])];
    out.push(`Quests recorded: ${count('turned-in')} turned in, ${count('refused')} turned down`);
    for (const q of last) out.push(questLine(q, true));
    return out;
  }
  const { level, title, next } = levelOf(save.xp);
  const out = [...opening, `📈 Lv ${level} ${title} · ${save.xp} XP · ${next - save.xp} to Lv ${level + 1}`, `📈 ${bar(save.xp)} ${save.xp} / ${next}`];
  if (klass) out.push(`${iconOf(klass.class)} ${klass.class} · ${klass.plain}`);
  const got = ACHIEVEMENTS.achievements.filter((x) => save.achievements[x.id]);
  if (!got.length) out.push('🏆 No achievement yet');
  for (const x of got) out.push(`🏆 ${x.badge} ${x.name}, ${save.achievements[x.id]}`);
  out.push(last.length ? '📒 Last quests:' : '📒 No quest scored yet.');
  for (const q of last) out.push(`· ${questLine(q, false)}`);
  return out;
}

/** /xp:stats as the hook answers it: the save file, your flavour and your class, read from `config`. */
export function statsText(config = configDir()) {
  let klass = null;
  let plain = false;
  try {
    const prefs = readPreferences(config);
    plain = prefs.preferences.flavour === 'off';
    const played = preferredClass(prefs);
    klass = settingsFor(played.class, prefs.preferences, played.from);
  } catch {
    // preferences xp can't read: no class line, and the game's words
  }
  return stats(readSave(saveFile(config)), { plain, klass }).join('\n');
}

function main(argv) {
  const config = configDir();
  const file = saveFile(config);
  if (argv.length !== 1 || !['--stats', '--check'].includes(argv[0])) {
    process.stderr.write('usage: save.mjs --stats | --check\n');
    return 1;
  }
  try {
    if (argv[0] === '--stats') {
      process.stdout.write(`${statsText(config)}\n`);
      return 0;
    }
    const save = readSave(file);
    process.stdout.write(`${file}: version ${save.version}, ${save.quests.length} quest${save.quests.length === 1 ? '' : 's'}, ${save.xp} XP: readable and writable\n`);
    return 0;
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    return 3;
  }
}

if (isEntryPoint(import.meta.url)) process.exitCode = main(process.argv.slice(2));
