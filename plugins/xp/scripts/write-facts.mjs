#!/usr/bin/env node
// write-facts.mjs: the one writer of xp's facts, for setup (D45).
//
//   node write-facts.mjs --draft --root <checkout> --gate <command> --base-branch <branch> --queue <queue>
//                        --protect <glob> [--protect <glob> ...] --backlog <file, folder/ or none> [--dry-run]
//   node write-facts.mjs --render --root <checkout> [--dry-run]
//
// --draft saves this clone's facts, `xp/facts.md` in the git folder every worktree of the clone shares, from
// the answers setup gathered. They stay there, out of the history, until a pull request commits them.
// `--protect none` alone says nothing is protected. With --dry-run it prints the file it would write, and
// writes nothing: setup shows you that, and the same command without the flag writes exactly it.
//
// --render writes `.claude/xp.md` into a checkout, the facts pull request's worktree, from the facts the
// reader finds for it: the main checkout's untracked file or the clone's. It never replaces one already there.
//
// WHY A SCRIPT. A file the reader then refuses would stop every run, so nothing is written that the reader
// hasn't read back first: the text is parsed by the facts reader's own rules before it is written, and
// again from the disk after. The write goes to a sibling file that is renamed over the target, so a write
// that fails halfway leaves the old file whole, and a target that is a link or a folder is refused rather
// than followed. The technique is the author's earlier plugin's, from the script that stamped its facts file.
//
// Exit codes: 0 written (or, with --dry-run, shown); 1 a mistake in the call; 2 --render found no facts to
// write; 3 refused: a value the reader refuses, facts the reader would read before these, a target that
// isn't a plain file, or a folder that isn't a git checkout.

import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { isEntryPoint } from './entry.mjs';
import { Absent, Refused, Usage, absentMessage, cloneFactsFile, gitPlaces, parseFacts, readProjectFacts } from './facts.mjs';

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
  const back = parseFacts(readFileSync(file, 'utf8'), file);
  if (!same(back, facts)) throw new Refused(`${file} was written, but doesn't read back as the facts it was given`);
  return existed ? 'replaced' : 'created';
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
  if (dryRun) return `WOULD WRITE: ${file}\nFROM: ${found.file}\n${text}`;
  return `WROTE: ${file} (${writeChecked(file, text, found.facts, { fresh: true })})\nFROM: ${found.file}\n`;
}

const SYNOPSIS = [
  'write-facts.mjs --draft --root <checkout> --gate <command> --base-branch <branch> --queue <queue> --protect <glob>... --backlog <backlog> [--dry-run]',
  'write-facts.mjs --render --root <checkout> [--dry-run]',
];
const VALUED = { '--root': 'root', '--gate': 'gate', '--base-branch': 'base_branch', '--queue': 'queue', '--backlog': 'backlog' };

/** The call, read: the mode, the root, the facts given, and whether this is a dry run. */
export function parseArgs(argv) {
  const out = { mode: null, dryRun: false, protect: [], values: {} };
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === '--draft' || tok === '--render') {
      if (out.mode) throw new Usage('give one of `--draft` or `--render`, once');
      out.mode = tok.slice(2);
    } else if (tok === '--dry-run') {
      out.dryRun = true;
    } else if (tok === '--protect' || Object.hasOwn(VALUED, tok)) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Usage(`\`${tok}\` needs a value`);
      i++;
      if (tok === '--protect') out.protect.push(v);
      else if (Object.hasOwn(out.values, VALUED[tok])) throw new Usage(`\`${tok}\` was given twice: which one did you mean?`);
      else out.values[VALUED[tok]] = v;
    } else {
      throw new Usage(`unknown argument \`${tok.length > 40 ? `${tok.slice(0, 40)}…` : tok}\``);
    }
  }
  if (!out.mode) throw new Usage('give `--draft` or `--render`');
  if (out.values.root === undefined) throw new Usage('`--root` is required');
  const facts = Object.keys(out.values).filter((k) => k !== 'root');
  if (out.mode === 'render' && (facts.length || out.protect.length)) throw new Usage('`--render` takes its facts from the clone: give it no facts of its own');
  if (out.mode === 'draft') {
    for (const [flag, key] of Object.entries(VALUED)) {
      if (key !== 'root' && out.values[key] === undefined) throw new Usage(`\`${flag}\` is required: xp saves no fact it was not given (rule 2)`);
    }
    if (!out.protect.length) throw new Usage('`--protect` is required: one per glob, or `--protect none`');
    if (out.protect.includes('none') && out.protect.length > 1) throw new Usage('`--protect none` stands alone: none means no glob at all');
  }
  return out;
}

function main(argv) {
  try {
    const call = parseArgs(argv);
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
    process.stdout.write(call.mode === 'draft' ? draft(root, given, call.dryRun) : render(root, call.dryRun));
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
