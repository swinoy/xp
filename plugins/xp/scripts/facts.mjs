#!/usr/bin/env node
// facts.mjs: the one reader of xp's two data files.
//
//   node facts.mjs --root <repo> [--session <id>]
//   node facts.mjs --root <repo> --work-branch
//   node facts.mjs --file <path>
//   node facts.mjs --preferences
//
// The FACTS say what a repo is: five keys, all required, since a fact xp doesn't know is one it must not
// guess (rule 2). They are read from the first of three places (D45), and the answer's `source` says which:
//   checkout       `.claude/xp.md` in the checkout, committed or not
//   main checkout  from a linked worktree, the main checkout's `.claude/xp.md`, but only where git doesn't
//                  track it there: a committed one belongs to that checkout's branch, not to this one
//   clone          `xp/facts.md` in the git folder every worktree of the clone shares, where setup saves the
//                  facts on your OK until a pull request commits them as `.claude/xp.md`
// With none of the three, the run stops (exit 2), and the message names /xp:setup.
// `xp/preferences.md`, in your Claude configuration folder, holds your PREFERENCES: how you work. Every key
// is optional, and one you never set is its default.
//
// The answer's SETTINGS are what a run plays by, from its CLASS (D42): `classes/<name>.md` beside this
// script for a knight, a ranger or a scout, or the custom keys in your preferences, each one you leave
// out the ranger's. They say where the run waits for your go (the push always), whether the review loop
// runs, its fix rounds and level, and from what severity a finding is filed as an issue. The class is the
// one named for this session's quest where `--session` names a session playing one in this clone, read
// from the quest's start receipt, so a quest played as another class (`/xp:quest 12 knight`) keeps it
// through every stage; otherwise your `class` preference, or the ranger.
//
// SAY is the words a run prints, from `classes/flavour.json` by your `flavour` preference: the game's with
// flavour on, plain ones off, where the class's plain line replaces its name. Only words change; the
// settings are the same either way, and no word of it goes into a commit, an issue or a pull request.
//
// Every skill runs this and reads its JSON; no skill reads either file. So a line in either one can't
// become an instruction: the model only sees values that passed the allow-list below. An unknown key, an
// unknown value and a key set twice are refused by name, and a refusal never repeats the value, which
// would carry the file's text into the model's context after all. One value is executed: `gate`, which
// the gate skill runs as a command. No check can make an arbitrary command safe; it is committed, so it is
// reviewed like any other code in the repo.
//
// `--work-branch` is for the steps that commit. It refuses a checkout that stands on the base branch or on
// no branch, which is how rule 3 (no commit on the base branch) is kept, and names the worktrees of the
// repo that are on another branch. It chooses none of them: which one holds the work is yours to say.
//
// `--file` checks one facts file wherever it is, such as a draft, by the same rules: it answers with the
// facts and the file, and reads nothing else.
//
// `--preferences` reads your preferences alone, for a skill that needs no facts: `learn` pitches its
// lessons at your background in any folder, whether the repo has xp's facts or not, and setup offers a
// class only where you haven't set one. It answers with every preference resolved, the file they are read
// from, whether that file exists and the keys it sets, so a skill can show you where to set one. It never
// exits 2.
//
// Exit codes, which the skills branch on:
//   0  the answer, as JSON on stdout
//   1  a mistake in the call: an unknown argument, a flag without its value or given twice, a missing --root
//   2  no facts in any of the three places (with --file, no file there): stop; /xp:setup sets them up
//   3  refused: a key or value the reader doesn't accept, or under --work-branch a checkout with no branch
//      to work on. An unexpected error exits 3 too, and names the error.
//
// Ported from the author's earlier plugin, cut to the five facts and the preferences xp reads.

import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isEntryPoint } from './entry.mjs';
import { fold, isSessionId, ledgerFile, questBySession, read } from './ledger.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const TEMPLATES = join(HERE, '..', 'templates');
export const CLASSES = join(HERE, '..', 'classes');

/** A mistake in the call (exit 1). */
export class Usage extends Error {}
/** A data file the reader won't accept, or a checkout with no branch to work on (exit 3). */
export class Refused extends Error {}
/**
 * No facts in any of the places looked (exit 2). `message` is the checkout's `.claude/xp.md`, `root` the
 * checkout, and `looked` every other place: the main checkout's file and the clone's, where there were any.
 * With `--file`, `named` is set: the one file asked about isn't there.
 */
export class Absent extends Error {
  constructor(file, root, { looked = [], named = false } = {}) {
    super(file);
    this.root = root;
    this.looked = looked;
    this.named = named;
  }
}

// ---------------------------------------------------------------------------------------------------
// The schema, spelled once. The templates are tested against it.
// ---------------------------------------------------------------------------------------------------

const text = (re, hint) => ({ re, hint });

/** The facts: what a repo is. Every key is required. */
const FACTS = {
  // One line, so the gate skill can run it as one command. `none` is an answer: the work is unverified.
  gate: text(/^[^\u0000-\u001F\u007F]{1,500}$/, 'one shell command on one line, or `none`'),
  // Never starting with `-`, which git would read as an option.
  base_branch: text(/^(?!-)[^\s~^:?*[\\\u0000-\u001F\u007F]{1,200}$/, 'a branch name, with no spaces and no leading `-`'),
  queue: text(
    /^(?:open|milestone|label:[^\u0000-\u001F\u007F]{1,50}|board:\d{1,9}\/[^\u0000-\u001F\u007F]{1,50})$/,
    '`open`, `milestone`, `label:<name>` or `board:<number>/<column>`',
  ),
  // Globs from the repo's root, matched by the guard; see plugins/xp/hooks/guard.mjs for the dialect.
  protected_paths: {
    list: text(/^(?!(?:\.\.|.*\/\.\.)(?:\/|$))[^\\\u0000-\u001F\u007F]{1,200}$/, 'a glob inside the repo, written with `/` and no `..`'),
    hint: 'a list of globs, one `- <glob>` line each below the key, or `none`',
  },
  // A folder ends in `/`, so no skill has to look at the disk to know which it was given.
  backlog: text(
    /^(?:none|(?!\/|[A-Za-z]:)(?!(?:\.\.|.*\/\.\.)(?:\/|$))[^\\\u0000-\u001F\u007F]{1,120})$/,
    'a file or folder inside the repo (a folder ends in `/`), or `none`',
  ),
};

/** The classes with a file of their own, and the one you mix from your preferences. */
export const CLASS_NAMES = Object.freeze(['knight', 'ranger', 'scout']);
export const PLAYABLE = Object.freeze([...CLASS_NAMES, 'custom']);

const onOff = { values: ['on', 'off'] };
/**
 * What a class sets (D42): the checkpoints it waits at besides the push, the review loop, its fix rounds
 * and level, and the least severity at which a finding is filed as an issue (`off` files none). A custom
 * class sets any of them in your preferences. No key reaches the push: it waits in every class.
 */
const CLASS_KEYS = {
  wait_after_plan: onOff,
  wait_after_gate: onOff,
  review_loop: onOff,
  fix_rounds: { values: ['1', '2', '3'] },
  review_level: { values: ['high', 'xhigh'] },
  file_findings: { values: ['off', 'medium', 'high'] },
};
/** A class file: its name and icon, and every key a class sets. */
const CLASS_FILE = {
  name: { values: CLASS_NAMES },
  icon: text(/^[^\s\u0000-\u001F\u007F]{1,8}$/u, 'one emoji or a few characters, with no spaces'),
  ...CLASS_KEYS,
};

/** Your preferences: how you work. Every key is optional, and an absent one is its default. */
const PREFERENCES = {
  worktrees: { values: ['on', 'off'], def: 'on' },
  background: { ...text(/^[^\u0000-\u001F\u007F]{1,200}$/, 'up to 200 characters on one line'), def: null },
  class: { values: PLAYABLE, def: 'ranger' },
  flavour: { values: ['on', 'off'], def: 'on' },
  // Read only with `class: custom`; each one left out is the ranger's, so unset reads as null.
  ...Object.fromEntries(Object.entries(CLASS_KEYS).map(([key, spec]) => [key, { ...spec, def: null }])),
};

/** Keys the docs name for a later level: refused with when they arrive, rather than as unknown. */
const LATER = { facts: { review: 'Level 3' }, preferences: { quiz: 'Level 3' } };

/** The words every flavour must give, so a skill never meets a gap. */
const SAY_KEYS = Object.freeze(['quest', 'checkpoint', 'continuing', 'waiting', 'passed', 'review', 'push']);

// ---------------------------------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------------------------------

/** The frontmatter fence, which may be empty, after an optional byte-order mark. */
const FENCE = /^\uFEFF?---\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/;

/** A key for a refusal: keys are short words, and a long one is described rather than repeated. */
const named = (key) => (key.length <= 40 ? `\`${key}\`` : `a key of ${key.length} characters`);

/** One value as the flat YAML subset reads it: quotes removed, a trailing ` # comment` dropped. */
function scalar(raw, where) {
  const s = raw.trim();
  if (s === '' || s.startsWith('#')) return '';
  const q = /^"((?:[^"\\]|\\.)*)"\s*(?:#.*)?$|^'((?:[^']|'')*)'\s*(?:#.*)?$/.exec(s);
  if (q) return q[1] !== undefined ? q[1].replace(/\\(["\\])/g, '$1') : q[2].replace(/''/g, "'");
  if (/^["']/.test(s)) throw new Refused(`${where} opens a quote that never closes, or goes on after it`);
  if (/^[[{]/.test(s)) throw new Refused(`${where} is written as a \`[...]\` or \`{...}\`, which isn't read: write a list as one \`- item\` line per entry below the key`);
  // YAML reads these first characters as syntax, not text: an anchor, an alias, a tag, a block scalar.
  if (/^[|>&*!%@`}\]]/.test(s)) throw new Refused(`${where} starts with a character YAML reads as syntax: put the value in quotes`);
  return s.replace(/\s+#.*$/, '');
}

/**
 * Every column-0 `key: value` line in the fence, and under a key with no value, the `- item` lines that
 * follow it. Anything else that isn't blank or a comment is refused: a line the reader would skip is a
 * setting someone thinks is set.
 */
function entries(fence, file) {
  const found = new Map();
  const rows = fence.split(/\r?\n/);
  const lineNo = (i) => i + 2; // the fence's first line is the file's second
  for (let i = 0; i < rows.length; i++) {
    if (!rows[i].trim() || /^\s*#/.test(rows[i])) continue;
    const m = /^([A-Za-z_][\w.-]*)[ \t]*:(.*)$/.exec(rows[i]);
    if (!m) throw new Refused(`${file}: line ${lineNo(i)} is not a \`key: value\` line, and only those are read`);
    const key = m[1];
    if (found.has(key)) throw new Refused(`${file}: ${named(key)} is set twice, so which one is meant?`);
    const value = scalar(m[2], `${file}: ${named(key)}`);
    let items = null;
    if (value === '') {
      items = [];
      for (let j = i + 1; j < rows.length; j++) {
        if (!rows[j].trim() || /^\s*#/.test(rows[j])) continue;
        const item = /^\s*-(?:\s+(.*))?$/.exec(rows[j]);
        if (!item) break;
        items.push(scalar(item[1] ?? '', `${file}: ${named(key)} item ${items.length + 1}`));
        i = j;
      }
    }
    found.set(key, { value, items });
  }
  return found;
}

/** Checks one value against its spec and returns it; refuses naming the key and what it takes, never the value. */
function coerce(key, { value, items }, spec, file) {
  if (spec.list) {
    if (items === null) {
      if (value === 'none') return [];
      throw new Refused(`${file}: \`${key}\` must be ${spec.hint}`);
    }
    if (items.length === 0) throw new Refused(`${file}: \`${key}\` lists nothing: give it a \`- <glob>\` line, or write \`none\``);
    items.forEach((item, n) => {
      if (!spec.list.re.test(item)) throw new Refused(`${file}: \`${key}\` item ${n + 1} must be ${spec.list.hint}`);
    });
    return items;
  }
  if (items !== null && items.length > 0) throw new Refused(`${file}: \`${key}\` takes one value, not a list`);
  if (value === '') throw new Refused(`${file}: \`${key}\` has no value: give it one, or remove the line`);
  if (spec.values) {
    if (!spec.values.includes(value)) throw new Refused(`${file}: \`${key}\` must be ${spec.values.map((v) => `\`${v}\``).join(' or ')}`);
  } else if (!spec.re.test(value)) {
    throw new Refused(`${file}: \`${key}\` must be ${spec.hint}`);
  }
  return value;
}

/** Validates every entry against one schema. `kind` is `facts`, `preferences` or `class`, for the refusals. */
function validate(schema, found, file, kind) {
  const out = {};
  for (const [key, entry] of found) {
    // `Object.hasOwn`, never `key in schema`: `constructor` and `__proto__` are keys too.
    if (!Object.hasOwn(schema, key)) {
      if (kind === 'class') throw new Refused(`${file}: ${named(key)} is not a key a class sets`);
      if (Object.hasOwn(LATER[kind], key)) throw new Refused(`${file}: \`${key}\` isn't read until ${LATER[kind][key]}, so remove it for now`);
      if (kind === 'facts' && Object.hasOwn(PREFERENCES, key)) {
        throw new Refused(`${file}: \`${key}\` is one of your preferences, not a fact about the repo: it belongs in your xp/preferences.md`);
      }
      if (kind === 'preferences' && Object.hasOwn(FACTS, key)) {
        throw new Refused(`${file}: \`${key}\` is a fact about a repo, not a preference: it belongs in that repo's .claude/xp.md`);
      }
      throw new Refused(`${file}: ${named(key)} is not a key xp reads: remove it, or check its spelling against templates/${kind === 'facts' ? 'xp' : 'preferences'}.md`);
    }
    out[key] = coerce(key, entry, schema[key], file);
  }
  return out;
}

/** The entries of a data file's text: its frontmatter, read line by line. */
function entriesOf(raw, label) {
  const m = FENCE.exec(raw);
  if (!m) throw new Refused(`${label}: has no \`---\` frontmatter at its top, so there is nothing to read`);
  const fence = m[1] ?? '';
  const crlf = (fence.match(/\r\n/g) ?? []).length;
  if (crlf > 0 && crlf !== (fence.match(/\n/g) ?? []).length) {
    throw new Refused(`${label}: its frontmatter mixes CRLF and LF line endings: save it with one or the other`);
  }
  return entries(fence, label);
}

/** The entries of one data file, or what `absent()` returns when there is no file at `path`. */
function readDataFile(path, label, absent) {
  let raw;
  try {
    const s = statSync(path);
    if (!s.isFile()) throw new Refused(`${label}: is ${s.isDirectory() ? 'a folder' : 'not a regular file'}, and xp reads a file here`);
    raw = readFileSync(path, 'utf8');
  } catch (err) {
    if (err instanceof Refused) throw err;
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return absent();
    throw new Refused(`${label}: can't be read (${err.code ?? err.message})`);
  }
  return entriesOf(raw, label);
}

/** The Claude configuration folder: `CLAUDE_CONFIG_DIR`, else `.claude` in your home folder. */
export const configDir = (env = process.env) => env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');

/** The five facts from a frontmatter's entries, every one required. */
function factsFrom(found, label) {
  const facts = validate(FACTS, found, label, 'facts');
  for (const key of Object.keys(FACTS)) {
    if (!Object.hasOwn(facts, key)) {
      throw new Refused(`${label}: \`${key}\` is required and not set: fill it in rather than leave xp to guess (templates/xp.md shows how)`);
    }
  }
  return facts;
}

/**
 * The five facts in a facts file's text, by exactly the rules a read uses: what a writer checks before it
 * writes, so a file is never written that this reader would refuse.
 */
export const parseFacts = (raw, label = 'the facts') => factsFrom(entriesOf(raw, label), label);

/** The facts in one file, wherever it is (`--file`). Throws `Absent` without the file, `Refused` on a bad one. */
export function readFactsFile(path) {
  const found = readDataFile(path, path, () => {
    throw new Absent(path, dirname(path), { named: true });
  });
  return { file: path, facts: factsFrom(found, path) };
}

/**
 * Git's two folders for a checkout: the clone's shared `common` one, and `main`, the main checkout, when
 * `root` is a linked worktree of it (null when `root` is the main checkout). Null outside a git checkout.
 */
export function gitPlaces(root) {
  const dirs = git(root, ['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir']);
  if (!dirs.ok) return null;
  const [own, common] = dirs.out.split(/\r?\n/);
  if (!own || !common) return null;
  let main = null;
  if (resolve(own) !== resolve(common)) {
    const list = git(root, ['worktree', 'list', '--porcelain']);
    const first = list.ok ? list.out.split(/\r?\n\r?\n/)[0].split(/\r?\n/) : [];
    const path = first.find((l) => l.startsWith('worktree '))?.slice('worktree '.length);
    if (path && !first.includes('bare')) main = path;
  }
  return { common, main };
}

/** The clone's facts file: `xp/facts.md` in the git folder every worktree of the clone shares. */
export const cloneFactsFile = (common) => join(common, 'xp', 'facts.md');

/**
 * The repo's five facts for the checkout at `root`, from the first of its three places, with the file and
 * its `source`. Throws `Absent` when none of them holds a file, and `Refused` on a bad one: a file that is
 * there but refused is never skipped for the next place, or a typo would quietly bring back old facts.
 */
export function readProjectFacts(root) {
  const own = join(root, '.claude', 'xp.md');
  const read = (file, label, source) => {
    const found = readDataFile(file, label, () => null);
    return found && { file, source, facts: factsFrom(found, label) };
  };
  const here = read(own, '.claude/xp.md', 'checkout');
  if (here) return here;
  const places = gitPlaces(root);
  const looked = [];
  if (places?.main) {
    const theirs = join(places.main, '.claude', 'xp.md');
    looked.push(`an untracked .claude/xp.md in the main checkout, ${places.main}`);
    const tracked = git(places.main, ['ls-files', '--error-unmatch', '--', '.claude/xp.md']).ok;
    const answer = !tracked && read(theirs, '.claude/xp.md in the main checkout', 'main checkout');
    if (answer) return answer;
  }
  if (places) {
    const clone = cloneFactsFile(places.common);
    looked.push(`this clone's ${clone}`);
    const answer = read(clone, `this clone's facts (${clone})`, 'clone');
    if (answer) return answer;
  }
  throw new Absent(own, root, { looked });
}

/**
 * Your preferences, every one resolved: from `xp/preferences.md` in `dir` where the file sets it, else its
 * default. `set` names the keys the file sets. A custom class's keys are refused under any other class: a
 * key that changes nothing is a setting someone thinks is set.
 */
export function readPreferences(dir = configDir()) {
  const file = join(dir, 'xp', 'preferences.md');
  const found = readDataFile(file, file, () => null);
  const set = found ? preferencesFrom(found, file) : {};
  const preferences = Object.fromEntries(Object.entries(PREFERENCES).map(([k, spec]) => [k, Object.hasOwn(set, k) ? set[k] : spec.def]));
  return { file: found ? file : null, preferences, set: Object.keys(set) };
}

/** The keys a preferences file's text sets, each checked as `readPreferences` checks it: for setup's writer. */
export const parsePreferences = (raw, label = 'your preferences') => preferencesFrom(entriesOf(raw, label), label);

/** The preferences in a frontmatter's entries; a custom class's keys are refused under any other class. */
function preferencesFrom(found, file) {
  const set = validate(PREFERENCES, found, file, 'preferences');
  const mixed = Object.keys(CLASS_KEYS).filter((k) => Object.hasOwn(set, k));
  if (mixed.length && set.class !== 'custom') {
    throw new Refused(`${file}: ${mixed.map((k) => `\`${k}\``).join(', ')} ${mixed.length === 1 ? 'is' : 'are'} read only with \`class: custom\`: set that class, or remove ${mixed.length === 1 ? 'it' : 'them'}`);
  }
  return set;
}

const classCache = new Map();
/** One class file's keys, every one required. A file that is missing or refused is a broken install: Refused. */
export function readClass(name, dir = CLASSES) {
  const file = join(dir, `${name}.md`);
  const key = `${dir}\u0000${name}`;
  if (!classCache.has(key)) {
    const label = `classes/${name}.md`;
    const found = readDataFile(file, label, () => {
      throw new Refused(`${label} is missing from the plugin, so the class can't be read: reinstall xp`);
    });
    const keys = validate(CLASS_FILE, found, label, 'class');
    for (const k of Object.keys(CLASS_FILE)) if (!Object.hasOwn(keys, k)) throw new Refused(`${label}: \`${k}\` is required and not set`);
    if (keys.name !== name) throw new Refused(`${label}: its \`name\` isn't its file's name`);
    classCache.set(key, Object.freeze(keys));
  }
  return classCache.get(key);
}

/** The plain words for what a class does: where it waits, and its review. With flavour off, they replace its name. */
export function plainLine({ waits, review_loop, fix_rounds }) {
  const at = [waits.plan && 'after the plan', waits.gate && 'after the gate'].filter(Boolean);
  const wait = at.length ? `waits ${at.join(', ')} and at the push` : 'waits only at the push';
  const review = review_loop === 'on' ? `${fix_rounds} review round${fix_rounds === 1 ? '' : 's'}` : 'no review loop';
  return `${wait} · ${review}`;
}

/**
 * The settings a run plays by as `name` (a class, or `custom` from `preferences`), and `from` where the
 * class came from: `quest` (one quest played as another class), `preferences` or `default`.
 */
export function settingsFor(name, preferences, from, dir = CLASSES) {
  const keys = { ...readClass(name === 'custom' ? 'ranger' : name, dir) };
  if (name === 'custom') for (const k of Object.keys(CLASS_KEYS)) if (preferences?.[k] != null) keys[k] = preferences[k];
  const settings = {
    class: name,
    from,
    waits: { plan: keys.wait_after_plan === 'on', gate: keys.wait_after_gate === 'on', push: true },
    review_loop: keys.review_loop,
    fix_rounds: Number(keys.fix_rounds),
    review_level: keys.review_level,
    file_findings: keys.file_findings,
  };
  return { ...settings, plain: plainLine(settings) };
}

let flavourCache = null;
/** classes/flavour.json: the words for flavour on and off, and the custom class's icon. Refused when a word is missing. */
export function readFlavour(dir = CLASSES) {
  if (flavourCache?.dir === dir) return flavourCache.words;
  let words;
  try {
    words = JSON.parse(readFileSync(join(dir, 'flavour.json'), 'utf8'));
  } catch (err) {
    throw new Refused(`classes/flavour.json can't be read (${err.code ?? 'not JSON'}), so the run has no words to print: reinstall xp`);
  }
  for (const side of ['on', 'off']) {
    for (const key of SAY_KEYS) if (typeof words?.[side]?.[key] !== 'string') throw new Refused(`classes/flavour.json: \`${side}.${key}\` is missing`);
  }
  if (typeof words.icons?.custom !== 'string') throw new Refused('classes/flavour.json: `icons.custom` is missing');
  flavourCache = { dir, words };
  return words;
}

/**
 * The words a run prints (D42): with flavour on, the game's; off, plain ones. `class` is the class's icon
 * and name, or with flavour off the plain line that replaces them. Only words change: the settings are the
 * same either way, and none of these words reaches a commit, an issue or a pull request.
 */
export function sayFor(flavour, settings, dir = CLASSES) {
  const words = readFlavour(dir);
  const icon = iconOf(settings.class, dir);
  return { flavour, class: flavour === 'on' ? `${icon} ${settings.class}` : settings.plain, ...Object.fromEntries(SAY_KEYS.map((k) => [k, words[flavour][k]])) };
}

/** A class's icon: from its file, or for a custom class from the flavour file. */
export const iconOf = (name, dir = CLASSES) => (name === 'custom' ? readFlavour(dir).icons.custom : readClass(name, dir).icon);

/** The class your preferences play, and where it came from. */
export const preferredClass = (prefs) => ({ class: prefs.preferences.class, from: prefs.set.includes('class') ? 'preferences' : 'default' });

/**
 * The class named for the open quest `session` plays in the clone at `root`, from its start receipt in
 * the clone's ledger: `{ class, from: 'quest' }`, or null where no quest of this session names one. The
 * ledger lives in the git folder every worktree shares, so every stage finds it, whatever a sandbox lets
 * the shell write elsewhere; another clone's quest, or one already over, plays no part here.
 */
export function sessionClass(session, root) {
  if (!isSessionId(session)) return null;
  const common = git(root, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  if (!common.ok || !common.out) return null;
  const quest = questBySession(fold(read(ledgerFile(common.out))), session);
  return quest && PLAYABLE.includes(quest.class) ? { class: quest.class, from: 'quest' } : null;
}

/**
 * The whole answer: the facts and where they came from, your preferences, and the settings the run plays
 * by: the class named for this session's quest where `session` plays one here, else your preferences'.
 */
export function readFacts({ root, configDir: dir = configDir(), session = null } = {}) {
  const { file, source, facts } = readProjectFacts(root);
  const prefs = readPreferences(dir);
  const played = sessionClass(session, root) ?? preferredClass(prefs);
  const settings = settingsFor(played.class, prefs.preferences, played.from);
  const say = sayFor(prefs.preferences.flavour, settings);
  return { facts, source, preferences: prefs.preferences, settings, say, files: { facts: file, preferences: prefs.file } };
}

// ---------------------------------------------------------------------------------------------------
// --work-branch, and the line for a missing facts file
// ---------------------------------------------------------------------------------------------------

/** git that reports failure instead of throwing, so "no branch" and "not a repo" stay apart. */
function git(root, args) {
  try {
    const out = execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', timeout: 60_000, stdio: ['ignore', 'pipe', 'pipe'] });
    return { ok: true, out: String(out).trim() };
  } catch (err) {
    return { ok: false, out: String(err?.stderr || err?.message || '').trim() };
  }
}

/**
 * Every worktree of the repo at `root` on a branch other than `base`, each with its branch: candidates,
 * never a choice. A worktree git calls `prunable` is gone from disk, so it isn't offered.
 */
export function whereElse(root, base) {
  const list = git(root, ['worktree', 'list', '--porcelain']);
  if (!list.ok) return `git could not list this repo's worktrees: ${list.out}`;
  const held = [];
  for (const entry of list.out.split(/\r?\n\r?\n/)) {
    const rows = entry.split(/\r?\n/);
    const path = rows.find((l) => l.startsWith('worktree '))?.slice('worktree '.length);
    const ref = rows.find((l) => l.startsWith('branch '))?.slice('branch '.length) ?? '';
    if (!path || !ref.startsWith('refs/heads/') || rows.some((l) => /^prunable(\s|$)/.test(l))) continue;
    const branch = ref.slice('refs/heads/'.length);
    if (branch !== base) held.push(`  ${path}  (${branch})`);
  }
  if (!held.length) return `No worktree of this repo is on a branch other than \`${base}\`.`;
  return [
    `Worktrees of this repo on a branch other than \`${base}\`:`,
    ...held,
    'If one of them holds this work, add it to the session with `/add-dir <path>`, then run this step again with each command opened with `cd "<path>" &&`.',
  ].join('\n');
}

/** Refuses a `root` whose HEAD is on `base` or on no branch, and says where the work may be instead. */
export function requireWorkBranch(root, base) {
  const head = git(root, ['symbolic-ref', '--quiet', 'HEAD']);
  if (!head.ok || !head.out.startsWith('refs/heads/')) {
    const tree = git(root, ['rev-parse', '--is-inside-work-tree']);
    if (!tree.ok || tree.out !== 'true') {
      throw new Refused(`git could not read a working tree at \`${root}\`, so this step can't see a branch there${tree.ok ? '' : `: ${tree.out}`}`);
    }
    throw new Refused(`HEAD is detached in \`${root}\`, so there is no branch here for this step to work on.\n${whereElse(root, base)}`);
  }
  if (head.out.slice('refs/heads/'.length) === base) {
    throw new Refused(`\`${root}\` is on \`${base}\`, the base branch, and nothing is committed there (rule 3).\n${whereElse(root, base)}`);
  }
}

/** Whether `root` is a linked worktree: its git folder isn't the repo's common one. */
function linkedWorktree(root) {
  const dirs = git(root, ['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir']);
  if (!dirs.ok) return false;
  const [own, common, extra] = dirs.out.split(/\r?\n/);
  return Boolean(own && common) && extra === undefined && own !== common;
}

/** The remote base branch, as `origin/<base>`, when it holds a `.claude/xp.md`; null otherwise. */
function originWithFacts(root) {
  const head = git(root, ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD']);
  if (!head.ok || !head.out.startsWith('origin/')) return null;
  return git(root, ['cat-file', '-e', `${head.out}:.claude/xp.md`]).ok ? head.out : null;
}

/**
 * The exit-2 message: where xp looked, and the way on, /xp:setup. Where the remote base already holds the
 * facts, pulling them is the way on instead; in a linked worktree it adds why the file may be missing.
 */
export function absentMessage(err) {
  if (err.named) return `no facts file at ${err.message}: nothing to check there.`;
  const lines = [
    `no facts for ${err.root}: xp looked for .claude/xp.md there${err.looked.map((l) => `, for ${l}`).join('')}, and found none.`,
    `Type /xp:setup to set them up: it asks at most three questions and saves the answers for this clone on your OK. Or fill in .claude/xp.md by hand from ${join(TEMPLATES, 'xp.md')}.`,
  ];
  const origin = originWithFacts(err.root);
  if (origin) lines.push(`${origin} has a .claude/xp.md that this checkout lacks: pull it rather than set the facts up again.`);
  if (linkedWorktree(err.root)) {
    lines.push('This is a linked worktree, which holds only what its branch holds: if .claude/xp.md was committed in another checkout, that commit may not be on this branch yet.');
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------------------------------------------
// The command line, which runs only when this file is the entry point, so the guard can import it.
// It returns its exit code rather than calling process.exit(), which can cut off a large answer that is
// still on its way down a pipe.
// ---------------------------------------------------------------------------------------------------

const SYNOPSIS = ['facts.mjs --root <repo> [--session <id>]', 'facts.mjs --root <repo> --work-branch', 'facts.mjs --file <path>', 'facts.mjs --preferences'];

function main(argv) {
  try {
    const given = { '--root': undefined, '--file': undefined, '--session': undefined };
    let workBranch = false;
    let preferencesOnly = false;
    for (let i = 0; i < argv.length; i++) {
      const tok = argv[i];
      if (tok === '--work-branch') {
        workBranch = true;
        continue;
      }
      if (tok === '--preferences') {
        preferencesOnly = true;
        continue;
      }
      if (!Object.hasOwn(given, tok)) throw new Usage(`unknown argument \`${tok.length > 40 ? `${tok.slice(0, 40)}…` : tok}\``);
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Usage(`\`${tok}\` needs a value`);
      // A session id that never reached the skill's text is no session: the run plays your own class.
      if (v === '' && tok !== '--session') throw new Usage(`\`${tok}\` was given an empty value: name a ${tok === '--root' ? 'folder' : 'file'}`);
      if (given[tok] !== undefined) throw new Usage(`\`${tok}\` was given twice: which one did you mean?`);
      given[tok] = v;
      i++;
    }
    const root = given['--root'];
    const session = given['--session'] ?? null;
    if (given['--file'] !== undefined) {
      if (root !== undefined || workBranch || preferencesOnly || session !== null) throw new Usage('`--file` checks one facts file on its own: give it no `--root`, `--session`, `--work-branch` or `--preferences`');
      const answer = readFactsFile(resolve(given['--file']));
      process.stdout.write(`${JSON.stringify(answer, null, 2)}\n`);
      return 0;
    }
    if (preferencesOnly) {
      if (root !== undefined || workBranch || session !== null) throw new Usage('`--preferences` reads your preferences alone: give it no `--root`, `--session` or `--work-branch`');
      const dir = configDir();
      const { file, preferences, set } = readPreferences(dir);
      process.stdout.write(`${JSON.stringify({ preferences, file: join(dir, 'xp', 'preferences.md'), found: file !== null, set }, null, 2)}\n`);
      return 0;
    }
    if (root === undefined) throw new Usage('`--root` is required');
    const dir = resolve(root);
    let isDir = false;
    try {
      isDir = statSync(dir).isDirectory();
    } catch {
      // not there: said below
    }
    if (!isDir) throw new Usage(`\`--root\` names ${dir}, which is not a folder`);
    const answer = readFacts({ root: dir, session });
    // After the facts, so a missing or refused file keeps its own code: the base branch is one of them.
    if (workBranch) requireWorkBranch(dir, answer.facts.base_branch);
    process.stdout.write(`${JSON.stringify(answer, null, 2)}\n`);
    return 0;
  } catch (err) {
    if (err instanceof Usage) {
      process.stderr.write(`facts.mjs: ${err.message}\n`);
      SYNOPSIS.forEach((form, i) => process.stderr.write(`${i === 0 ? 'usage: ' : '       '}${form}\n`));
      return 1;
    }
    if (err instanceof Absent) {
      process.stderr.write(`${absentMessage(err)}\n`);
      return 2;
    }
    if (err instanceof Refused) {
      process.stderr.write(`${err.message}\n`);
      return 3;
    }
    process.stderr.write(`facts.mjs could not complete: ${err?.message ?? String(err)}\n`);
    return 3;
  }
}

if (isEntryPoint(import.meta.url)) process.exitCode = main(process.argv.slice(2));
