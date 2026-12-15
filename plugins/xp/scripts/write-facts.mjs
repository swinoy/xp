#!/usr/bin/env node
// write-facts.mjs: setup's one writer: xp's facts (D45), and what setup's offers set.
//
//   node write-facts.mjs --draft --root <checkout> --gate <command> --base-branch <branch> --queue <queue>
//                        --protect <glob> [--protect <glob> ...] --backlog <file, folder/ or none> [--dry-run]
//   node write-facts.mjs --render --root <checkout> [--dry-run]
//   node write-facts.mjs --retire-clone --root <checkout> [--dry-run]
//   node write-facts.mjs --preference <key>=<value> [--dry-run]
//   node write-facts.mjs --status-line --data <the plugin's data folder> [--dry-run]
//
// --draft saves this clone's facts, `xp/facts.md` in the git folder every worktree of the clone shares, from
// the answers setup gathered. They stay there, out of the history, until a pull request commits them.
// `--protect none` alone says nothing is protected. With --dry-run it prints the file it would write, and
// writes nothing: setup shows you that, and the same command without the flag writes exactly it.
//
// --render writes `.claude/xp.md` into a checkout, the facts pull request's worktree, from the facts the
// reader finds for it: the main checkout's untracked file or the clone's. It never replaces one already there.
// Where git doesn't ignore `.worktrees/` there, it adds that line to `.gitignore`, so a quest's worktree can
// sit inside the repo without showing as changes.
//
// --retire-clone deletes this clone's copy once the checkout's committed `.claude/xp.md`, which the reader
// reads first, holds the same facts. A copy with other facts, or beside a file that isn't committed, is
// kept and said, and never deleted.
//
// --preference sets one of your preferences in `xp/preferences.md` in your configuration folder, by the
// reader's own rules: a key it reads, a value it accepts. The rest of the file stays as it was.
//
// --status-line sets `statusLine` in your settings, `settings.json` in your configuration folder, to run the
// status line's copy in the plugin's data folder (D43). Where that file sets one already, it refuses: setup
// never replaces a status line.
//
// WHY A SCRIPT. A file the reader then refuses would stop every run, so nothing is written that the reader
// hasn't read back first: the text is parsed by the facts reader's own rules before it is written, and
// again from the disk after. The write goes to a sibling file that is renamed over the target, so a write
// that fails halfway leaves the old file whole, and a target that is a link or a folder is refused rather
// than followed. The technique is the author's earlier plugin's, from the script that stamped its facts file.
//
// Exit codes: 0 written (or, with --dry-run, shown; --retire-clone also when it keeps the copy); 1 a mistake
// in the call; 2 --render found no facts to write; 3 refused: a value the reader refuses, facts the reader
// would read before these, a status line already set, a target that isn't a plain file, or a folder that
// isn't a git checkout.

import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { isEntryPoint } from './entry.mjs';
import { Absent, Refused, Usage, absentMessage, cloneFactsFile, configDir, gitPlaces, parseFacts, parsePreferences, readPreferences, readProjectFacts } from './facts.mjs';

const KEYS = ['gate', 'base_branch', 'queue', 'protected_paths', 'backlog'];

/** A value as the facts reader reads it back: plain where it can be, double-quoted where YAML would read syntax. */
export function yamlValue(v) {
  const quote = v === '' || /^[\s"'[\]{}|>&*!%@`#,-]/.test(v) || /\s#/.test(v) || /\s$/.test(v) || /:\s/.test(v);
  return quote ? `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"` : v;
}

/** The frontmatter for `facts`, one key per line and one `- glob` line per protected path. */
export function frontmatter(facts) {
  const rows = ['---', `gate: ${yamlValue(facts.gate)}`, `base_branch: ${yamlValue(facts.base_branch)}`, `queue: ${yamlValue(facts.queue)}`];
  if (facts.protected_paths.length) rows.push('protected_paths:', ...facts.protected_paths.map((g) => `  - ${yamlValue(g)}`));
  else rows.push('protected_paths: none');
  rows.push(`backlog: ${yamlValue(facts.backlog)}`, '---');
  return rows.join('\n');
}

/** The queue in words, for the committed file's body. */
function queueWords(q) {
  if (q === 'open') return 'every open issue';
  if (q === 'milestone') return 'the issues of the open milestone due next';
  if (q.startsWith('label:')) return `the open issues labelled \`${q.slice(6)}\``;
  const [board, column] = q.slice(6).split(/\/(.*)/s);
  return `the \`${column}\` column of the repo's board ${board}`;
}

/** The clone's draft: the frontmatter and a short note on where the file lives and how it reaches the repo. */
export function draftText(facts) {
  return `${frontmatter(facts)}

# This clone's facts for xp

Saved by \`/xp:setup\` on your OK. They live only in this clone, where every worktree of it reads them, until
a pull request commits them as \`.claude/xp.md\`. Type \`/xp:setup\` again to offer that pull request.
`;
}

/** The committed file: the frontmatter, and each fact in plain words for whoever reads the repo. */
export function committedText(facts) {
  const gate = facts.gate === 'none' ? 'There is no gate yet (`none`), so every report says the work is unverified.' : `The gate runs \`${facts.gate}\`.`;
  const paths = facts.protected_paths.length ? `xp asks before it edits ${facts.protected_paths.map((g) => `\`${g}\``).join(', ')}.` : 'No path is protected (`none`).';
  const backlog = facts.backlog === 'none' ? 'There is no backlog (`none`): a finding nobody fixes or files goes into the pull request\'s body.' : `A finding nobody fixes or files is written down in \`${facts.backlog}\`.`;
  return `${frontmatter(facts)}

# The facts xp reads about this repo

xp reads only the lines between the two \`---\` above, through its facts reader. Here they say:

- ${gate}
- Quests branch from \`${facts.base_branch}\`, and open their pull requests against it.
- A quest with no issue named picks from ${queueWords(facts.queue)}.
- ${paths}
- ${backlog}

Written by \`/xp:setup\`. Change a fact here in a pull request, like any other change to the repo.
`;
}

/** Whether two answers hold the same facts. */
const same = (a, b) => KEYS.every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));

/**
 * Writes `text` to `file` through a sibling that is renamed over it, then reads it back and checks the facts
 * in it are `facts`. Refuses a target that is a link or a folder; with `fresh`, any target already there.
 */
export function writeChecked(file, text, facts, { fresh = false } = {}) {
  const how = replaceFile(file, text, { fresh });
  const back = parseFacts(readFileSync(file, 'utf8'), file);
  if (!same(back, facts)) throw new Refused(`${file} was written, but doesn't read back as the facts it was given`);
  return how;
}

/**
 * Writes `text` to `file` through a sibling that is renamed over it, so a write that fails halfway leaves the
 * old file whole: `created` or `replaced`. Refuses a target that is a link or a folder; with `fresh`, any
 * target already there.
 */
function replaceFile(file, text, { fresh = false } = {}) {
  let existed = false;
  try {
    const s = lstatSync(file);
    if (s.isSymbolicLink() || !s.isFile()) throw new Refused(`${file} is ${s.isSymbolicLink() ? 'a link' : 'not a plain file'}, so nothing was written there`);
    existed = true;
  } catch (err) {
    if (err instanceof Refused) throw err;
    if (err.code !== 'ENOENT') throw new Refused(`${file} can't be checked (${err.code ?? err.message}), so nothing was written`);
  }
  if (existed && fresh) throw new Refused(`${file} is already there, and this never replaces one`);
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.xp-tmp-${process.pid}`;
  try {
    writeFileSync(temp, text, { flag: 'wx' });
    renameSync(temp, file);
  } catch (err) {
    try {
      unlinkSync(temp);
    } catch {
      // never made, or already gone: either way it isn't left behind
    }
    throw new Refused(`${file} could not be written (${err.code ?? err.message}); ${existed ? 'the file there is as it was' : 'nothing is there'}`);
  }
  return existed ? 'replaced' : 'created';
}

/** A file's text, or null where there is no file; refuses one that can't be read. */
function readIfThere(file) {
  try {
    return readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw new Refused(`${file} can't be read (${err.code ?? err.message}), so nothing was written`);
  }
}

/** Whether `.gitignore` ignores the facts PR's worktree folder in `root`, by git's own reading. */
function worktreesIgnored(root) {
  const r = spawnSync('git', ['-C', root, 'check-ignore', '-q', '--', '.worktrees/'], { encoding: 'utf8', timeout: 60_000, windowsHide: true });
  if (r.status === 0 || r.status === 1) return r.status === 0;
  throw new Refused(`git couldn't say whether .worktrees/ is ignored in ${root}, so .gitignore was left as it is`);
}

/** `.gitignore` in `root` with `.worktrees/` added as its last line, kept in the file's own line endings. */
function ignoreWorktrees(root, dryRun) {
  if (worktreesIgnored(root)) return '';
  const file = join(root, '.gitignore');
  const text = readIfThere(file) ?? '';
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  if (dryRun) return `WOULD ADD: .worktrees/ to ${file}\n`;
  replaceFile(file, `${text}${text && !text.endsWith('\n') ? eol : ''}.worktrees/${eol}`);
  return `IGNORED: .worktrees/ in ${file}\n`;
}

/**
 * A facts file the reader would read before the clone's, as its own order says: the checkout's, or from a
 * linked worktree the main checkout's untracked one. With either there, a draft in the clone is never read.
 */
function readFirst(root, places) {
  const own = join(root, '.claude', 'xp.md');
  if (existsSync(own)) return own;
  if (!places.main) return null;
  const theirs = join(places.main, '.claude', 'xp.md');
  const tracked = spawnSync('git', ['-C', places.main, 'ls-files', '--error-unmatch', '--', '.claude/xp.md'], { encoding: 'utf8', timeout: 60_000, windowsHide: true }).status === 0;
  return existsSync(theirs) && !tracked ? theirs : null;
}

function draft(root, given, dryRun) {
  const places = gitPlaces(root);
  if (!places) throw new Refused(`${root} is not a git checkout, so it has no clone to save facts in`);
  const shadow = readFirst(root, places);
  if (shadow) throw new Refused(`xp reads ${shadow} before this clone's facts, so facts saved here would never be read: change that file instead`);
  const facts = { ...given };
  const text = draftText(facts);
  const parsed = parseFacts(text, 'these facts');
  if (!same(parsed, facts)) throw new Refused('these facts would not read back as given, so nothing was written');
  const file = cloneFactsFile(places.common);
  if (dryRun) return `WOULD WRITE: ${file}\n${text}`;
  return `WROTE: ${file} (${writeChecked(file, text, facts)})\n`;
}

function render(root, dryRun) {
  const found = readProjectFacts(root);
  if (found.source === 'checkout') throw new Refused(`${join(root, '.claude', 'xp.md')} is already in this checkout, so there is nothing to render`);
  const text = committedText(found.facts);
  const file = join(root, '.claude', 'xp.md');
  if (dryRun) return `WOULD WRITE: ${file}\nFROM: ${found.file}\n${ignoreWorktrees(root, true)}${text}`;
  const wrote = `WROTE: ${file} (${writeChecked(file, text, found.facts, { fresh: true })})\nFROM: ${found.file}\n`;
  return `${wrote}${ignoreWorktrees(root, false)}`;
}

function retireClone(root, dryRun) {
  const places = gitPlaces(root);
  if (!places) throw new Refused(`${root} is not a git checkout, so it has no clone copy to retire`);
  const copy = cloneFactsFile(places.common);
  if (!existsSync(copy)) return 'NO CLONE COPY\n';
  const own = join(root, '.claude', 'xp.md');
  const tracked = spawnSync('git', ['-C', root, 'ls-files', '--error-unmatch', '--', '.claude/xp.md'], { encoding: 'utf8', timeout: 60_000, windowsHide: true }).status === 0;
  if (!tracked || !existsSync(own)) return `KEPT: ${copy}: ${own} isn't committed here, so this copy may hold the only facts\n`;
  let committed;
  let saved;
  try {
    committed = parseFacts(readFileSync(own, 'utf8'), own);
    saved = parseFacts(readFileSync(copy, 'utf8'), copy);
  } catch (err) {
    if (err instanceof Refused) return `KEPT: ${copy}: ${err.message}\n`;
    throw err;
  }
  if (!same(committed, saved)) return `KEPT: ${copy}: it holds other facts than ${own}, which xp reads first; delete it once nothing in it is needed\n`;
  if (dryRun) return `WOULD RETIRE: ${copy}\n`;
  unlinkSync(copy);
  return `RETIRED: ${copy}: ${own} holds the same facts, and xp reads it first\n`;
}

/** The body of a preferences file setup starts: where the rest of the keys are explained. */
const PREFERENCES_BODY = `
# Your preferences for xp

Written by \`/xp:setup\`. Every key is optional, and one left out is its default: the plugin's
\`templates/preferences.md\` lists them all, with what each one does.
`;

/** `raw` with `line` in place of its frontmatter's `key:` line, or added as the frontmatter's last line. */
function withLine(raw, key, line, file) {
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const rows = raw.split(/\r?\n/);
  const end = rows[0].replace(/^\uFEFF/, '') === '---' ? rows.findIndex((r, i) => i > 0 && /^---[ \t]*$/.test(r)) : -1;
  if (end < 0) throw new Refused(`${file}: has no \`---\` frontmatter at its top, so nothing was written there`);
  const at = rows.findIndex((r, i) => i > 0 && i < end && new RegExp(`^${key}[ \\t]*:`).test(r));
  if (at > 0) rows[at] = line;
  else rows.splice(end, 0, line);
  return rows.join(eol);
}

function preference(pair, dryRun, dir = configDir()) {
  const m = /^([A-Za-z_][\w-]*)=(.+)$/s.exec(pair);
  if (!m || /[\r\n]/.test(m[2])) throw new Usage('`--preference` takes one `key=value` on one line, such as `class=knight`');
  const [, key, value] = m;
  const file = join(dir, 'xp', 'preferences.md');
  const raw = readIfThere(file);
  const line = `${key}: ${yamlValue(value)}`;
  const text = raw === null ? `---\n${line}\n---\n${PREFERENCES_BODY}` : withLine(raw, key, line, file);
  if (parsePreferences(text, file)[key] !== value) throw new Refused(`${file}: \`${key}\` would not read back as given, so nothing was written`);
  if (dryRun) return `WOULD WRITE: ${file}\n${text}`;
  const how = replaceFile(file, text);
  if (readPreferences(dir).preferences[key] !== value) throw new Refused(`${file} was written, but \`${key}\` doesn't read back as given`);
  return `WROTE: ${file} (${how === 'created' ? 'created' : `\`${key}\` set, every other line kept`})\n`;
}

/** The status line command for your settings: node on the copy in the plugin's data folder, with forward slashes. */
export const statusLineCommand = (data) => `node "${join(resolve(data), 'statusline', 'statusline.mjs').replaceAll('\\', '/')}"`;

function statusLine(data, dryRun, dir = configDir()) {
  const copy = join(data, 'statusline', 'statusline.mjs');
  let isFile = false;
  try {
    isFile = lstatSync(copy).isFile();
  } catch {
    // said below
  }
  if (!isFile) throw new Refused(`${copy} isn't there: the status line's copy appears in the plugin's data folder once a session has started with xp loaded`);
  const file = join(dir, 'settings.json');
  const raw = readIfThere(file);
  let settings = {};
  if (raw !== null) {
    try {
      settings = JSON.parse(raw.replace(/^\uFEFF/, ''));
    } catch {
      throw new Refused(`${file} isn't JSON this can read, so nothing was written there`);
    }
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Refused(`${file} doesn't hold a JSON object, so nothing was written there`);
    if (Object.hasOwn(settings, 'statusLine')) throw new Refused(`${file} already sets a status line, and setup never replaces one`);
  }
  const command = statusLineCommand(data);
  if (dryRun) return `WOULD WRITE: ${file}\nSTATUS LINE: ${command}\n`;
  const how = replaceFile(file, `${JSON.stringify({ ...settings, statusLine: { type: 'command', command } }, null, 2)}\n`);
  if (JSON.parse(readFileSync(file, 'utf8')).statusLine?.command !== command) throw new Refused(`${file} was written, but its status line doesn't read back as given`);
  return `WROTE: ${file} (${how === 'created' ? 'created' : '`statusLine` added, every other setting kept'})\nSTATUS LINE: ${command}\n`;
}

const SYNOPSIS = [
  'write-facts.mjs --draft --root <checkout> --gate <command> --base-branch <branch> --queue <queue> --protect <glob>... --backlog <backlog> [--dry-run]',
  'write-facts.mjs --render --root <checkout> [--dry-run]',
  'write-facts.mjs --retire-clone --root <checkout> [--dry-run]',
  'write-facts.mjs --preference <key>=<value> [--dry-run]',
  'write-facts.mjs --status-line --data <folder> [--dry-run]',
];
const MODES = ['--draft', '--render', '--retire-clone', '--preference', '--status-line'];
const VALUED = { '--root': 'root', '--gate': 'gate', '--base-branch': 'base_branch', '--queue': 'queue', '--backlog': 'backlog', '--data': 'data' };
const WITH_ROOT = ['draft', 'render', 'retire-clone'];

/** The call, read: the mode, the root, the facts given, and whether this is a dry run. */
export function parseArgs(argv) {
  const out = { mode: null, dryRun: false, protect: [], values: {}, pair: null };
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (MODES.includes(tok)) {
      if (out.mode) throw new Usage(`give one of ${MODES.map((m) => `\`${m}\``).join(', ')}, once`);
      out.mode = tok.slice(2);
      if (tok === '--preference') {
        const v = argv[i + 1];
        if (v === undefined || v.startsWith('--')) throw new Usage('`--preference` needs a `key=value`');
        out.pair = v;
        i++;
      }
    } else if (tok === '--dry-run') {
      out.dryRun = true;
    } else if (tok === '--protect' || Object.hasOwn(VALUED, tok)) {
      const v = argv[i + 1];
      // an empty --data would resolve to the working folder
      if (v === undefined || v.startsWith('--') || (tok === '--data' && !v.trim())) throw new Usage(`\`${tok}\` needs a value`);
      i++;
      if (tok === '--protect') out.protect.push(v);
      else if (Object.hasOwn(out.values, VALUED[tok])) throw new Usage(`\`${tok}\` was given twice: which one did you mean?`);
      else out.values[VALUED[tok]] = v;
    } else {
      throw new Usage(`unknown argument \`${tok.length > 40 ? `${tok.slice(0, 40)}…` : tok}\``);
    }
  }
  if (!out.mode) throw new Usage(`give one of ${MODES.map((m) => `\`${m}\``).join(', ')}`);
  if (WITH_ROOT.includes(out.mode) && out.values.root === undefined) throw new Usage('`--root` is required');
  if (!WITH_ROOT.includes(out.mode) && out.values.root !== undefined) throw new Usage(`\`--${out.mode}\` writes into your configuration folder, which follows you from repo to repo: give it no \`--root\``);
  if ((out.mode === 'status-line') !== (out.values.data !== undefined)) throw new Usage(out.mode === 'status-line' ? '`--data` is required: the plugin\'s data folder' : '`--data` goes only with `--status-line`');
  const facts = Object.keys(out.values).filter((k) => k !== 'root' && k !== 'data');
  if (out.mode !== 'draft' && (facts.length || out.protect.length)) {
    throw new Usage(out.mode === 'render' ? '`--render` takes its facts from the clone: give it no facts of its own' : `\`--${out.mode}\` takes no facts`);
  }
  if (out.mode === 'draft') {
    for (const [flag, key] of Object.entries(VALUED)) {
      if (KEYS.includes(key) && out.values[key] === undefined) throw new Usage(`\`${flag}\` is required: xp saves no fact it was not given (rule 2)`);
    }
    if (!out.protect.length) throw new Usage('`--protect` is required: one per glob, or `--protect none`');
    if (out.protect.includes('none') && out.protect.length > 1) throw new Usage('`--protect none` stands alone: none means no glob at all');
  }
  return out;
}

function main(argv) {
  try {
    const call = parseArgs(argv);
    if (call.mode === 'preference') {
      process.stdout.write(preference(call.pair, call.dryRun));
      return 0;
    }
    if (call.mode === 'status-line') {
      process.stdout.write(statusLine(resolve(call.values.data), call.dryRun));
      return 0;
    }
    const root = resolve(call.values.root);
    let isDir = false;
    try {
      isDir = lstatSync(root).isDirectory();
    } catch {
      // said below
    }
    if (!isDir) throw new Usage(`\`--root\` names ${root}, which is not a folder`);
    const given = { ...call.values, protected_paths: call.protect.includes('none') ? [] : call.protect };
    delete given.root;
    const write = { draft: () => draft(root, given, call.dryRun), render: () => render(root, call.dryRun), 'retire-clone': () => retireClone(root, call.dryRun) };
    process.stdout.write(write[call.mode]());
    return 0;
  } catch (err) {
    if (err instanceof Usage) {
      process.stderr.write(`write-facts.mjs: ${err.message}\n`);
      SYNOPSIS.forEach((form, i) => process.stderr.write(`${i === 0 ? 'usage: ' : '       '}${form}\n`));
      return 1;
    }
    if (err instanceof Absent) {
      process.stderr.write(`${absentMessage(err)}\n`);
      return 2;
    }
    process.stderr.write(`${err instanceof Refused ? err.message : `write-facts.mjs could not complete: ${err?.message ?? String(err)}`}\n`);
    return 3;
  }
}

if (isEntryPoint(import.meta.url)) process.exitCode = main(process.argv.slice(2));
