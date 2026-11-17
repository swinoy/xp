#!/usr/bin/env node
// facts.mjs: the one reader of xp's two data files.
//
//   node facts.mjs --root <repo>
//   node facts.mjs --root <repo> --work-branch
//   node facts.mjs --preferences
//
// `.claude/xp.md`, committed in the repo, holds the FACTS: what the repo is. Five keys, all required: a
// fact xp doesn't know is one it must not guess (rule 2), so a repo without the file stops the run.
// `xp/preferences.md`, in your Claude configuration folder, holds your PREFERENCES: how you work. Every key
// is optional, and one you never set is its default.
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
// `--preferences` reads your preferences alone, for a skill that needs no facts: `learn` pitches its
// lessons at your background in any folder, whether the repo has xp's facts or not. It answers with every
// preference resolved, the file they are read from and whether that file exists, so a skill can show you
// where to set one. It never exits 2.
//
// Exit codes, which the skills branch on:
//   0  the answer, as JSON on stdout
//   1  a mistake in the call: an unknown argument, a flag without its value or given twice, a missing --root
//   2  the repo has no .claude/xp.md: stop, and fill it in from templates/xp.md
//   3  refused: a key or value the reader doesn't accept, or under --work-branch a checkout with no branch
//      to work on. An unexpected error exits 3 too, and names the error.
//
// Ported from the author's earlier plugin, cut to the five facts and two preferences Level 1 reads.

import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isEntryPoint } from './entry.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const TEMPLATES = join(HERE, '..', 'templates');

/** A mistake in the call (exit 1). */
export class Usage extends Error {}
/** A data file the reader won't accept, or a checkout with no branch to work on (exit 3). */
export class Refused extends Error {}
/** The repo has no facts file (exit 2). `message` is the path looked for, `root` the checkout. */
export class Absent extends Error {
  constructor(file, root) {
    super(file);
    this.root = root;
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

/** Your preferences: how you work. Every key is optional, and an absent one is its default. */
const PREFERENCES = {
  worktrees: { values: ['on', 'off'], def: 'on' },
  background: { ...text(/^[^\u0000-\u001F\u007F]{1,200}$/, 'up to 200 characters on one line'), def: null },
};

/** Keys the docs name for a later level: refused with when they arrive, rather than as unknown. */
const LATER = { facts: { review: 'Level 3' }, preferences: { class: 'Level 2', flavour: 'Level 2', quiz: 'Level 3' } };

/**
 * How every run plays until classes arrive at Level 2: the ranger's settings, built in. It waits only at
 * the push, runs one fix round of review at the high level, and files a finding as an issue when it
 * would reach a user or lose data, writing the rest down.
 */
export const SETTINGS = Object.freeze({
  class: 'ranger',
  involvement: 'low',
  fix_rounds: 1,
  review_level: 'high',
  review_loop: 'on',
  file_findings: 'medium',
});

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

/** Validates every entry against one schema. `kind` is `facts` or `preferences`, for the refusals. */
function validate(schema, found, file, kind) {
  const out = {};
  for (const [key, entry] of found) {
    // `Object.hasOwn`, never `key in schema`: `constructor` and `__proto__` are keys too.
    if (!Object.hasOwn(schema, key)) {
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
  const m = FENCE.exec(raw);
  if (!m) throw new Refused(`${label}: has no \`---\` frontmatter at its top, so there is nothing to read`);
  const fence = m[1] ?? '';
  const crlf = (fence.match(/\r\n/g) ?? []).length;
  if (crlf > 0 && crlf !== (fence.match(/\n/g) ?? []).length) {
    throw new Refused(`${label}: its frontmatter mixes CRLF and LF line endings: save it with one or the other`);
  }
  return entries(fence, label);
}

/** The Claude configuration folder: `CLAUDE_CONFIG_DIR`, else `.claude` in your home folder. */
export const configDir = (env = process.env) => env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');

/** The repo's five facts, from `.claude/xp.md` in `root`. Throws `Absent` without the file, `Refused` on a bad one. */
export function readProjectFacts(root) {
  const file = join(root, '.claude', 'xp.md');
  const label = '.claude/xp.md';
  const found = readDataFile(file, label, () => {
    throw new Absent(file, root);
  });
  const facts = validate(FACTS, found, label, 'facts');
  for (const key of Object.keys(FACTS)) {
    if (!Object.hasOwn(facts, key)) {
      throw new Refused(`${label}: \`${key}\` is required and not set: fill it in rather than leave xp to guess (templates/xp.md shows how)`);
    }
  }
  return { file, facts };
}

/** Your preferences, every one resolved: from `xp/preferences.md` in `dir` where the file sets it, else its default. */
export function readPreferences(dir = configDir()) {
  const file = join(dir, 'xp', 'preferences.md');
  const found = readDataFile(file, file, () => null);
  const set = found ? validate(PREFERENCES, found, file, 'preferences') : {};
  const preferences = Object.fromEntries(Object.entries(PREFERENCES).map(([k, spec]) => [k, Object.hasOwn(set, k) ? set[k] : spec.def]));
  return { file: found ? file : null, preferences };
}

/** The whole answer: the facts, your preferences, and the settings every run plays by. */
export function readFacts({ root, configDir: dir } = {}) {
  const { file, facts } = readProjectFacts(root);
  const prefs = readPreferences(dir);
  return { facts, preferences: prefs.preferences, settings: { ...SETTINGS }, files: { facts: file, preferences: prefs.file } };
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

/** The exit-2 line. In a linked worktree it adds why the file may be missing there. */
export function absentMessage(err) {
  const lines = [
    `no .claude/xp.md in ${err.root}: xp needs the repo's five facts before it can run. Fill them in from ${join(TEMPLATES, 'xp.md')} and commit the file.`,
  ];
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

const SYNOPSIS = ['facts.mjs --root <repo>', 'facts.mjs --root <repo> --work-branch', 'facts.mjs --preferences'];

function main(argv) {
  try {
    let root;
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
      if (tok !== '--root') throw new Usage(`unknown argument \`${tok.length > 40 ? `${tok.slice(0, 40)}…` : tok}\``);
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Usage('`--root` needs a value');
      if (v === '') throw new Usage('`--root` was given an empty value: name a folder');
      if (root !== undefined) throw new Usage('`--root` was given twice: which one did you mean?');
      root = v;
      i++;
    }
    if (preferencesOnly) {
      if (root !== undefined || workBranch) throw new Usage('`--preferences` reads your preferences alone: give it no `--root` and no `--work-branch`');
      const dir = configDir();
      const { file, preferences } = readPreferences(dir);
      process.stdout.write(`${JSON.stringify({ preferences, file: join(dir, 'xp', 'preferences.md'), found: file !== null }, null, 2)}\n`);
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
    const answer = readFacts({ root: dir });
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
