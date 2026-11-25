#!/usr/bin/env node
// propose.mjs: writes down a finding that nobody is fixing or filing, in the repo's backlog.
//
//   node propose.mjs --root <repo> --source "<what found it>" [--date <YYYY-MM-DD>] <<'FINDING'
//   <the finding, on one line>
//   FINDING
//   node propose.mjs --root <repo> --count-only
//   node propose.mjs --root <repo> --list
//
// Rule 6: every finding is fixed, filed or written down, and none is dropped. The `backlog` fact says
// where "written down" is, and this script reads it through facts.mjs, never from its caller, so a finding
// can't land where nobody looks:
//   - a file: one dated line appended to it, the file created with a title if it isn't there yet;
//   - a folder, ending in `/`: one new file per finding, never an overwrite, so two open branches never
//     edit the same file;
//   - `none`: the repo keeps no backlog, so nothing is written here, and the finding stays on the register
//     for the pull request's body.
//
// The finding arrives on stdin, not as an argument. It describes code, so it carries backticks and dollar
// signs, and inside a double-quoted shell argument those run as commands: a finding about `$HOME` would
// record a real path. A quoted heredoc passes them through untouched.
//
// Every entry is dated here, so a backlog can be read oldest first, and the count printed afterwards is
// measured, never remembered. The file is written but not committed: committing it is the caller's. Each
// finding written also leaves a `written` receipt in the clone's ledger (ledger.mjs), which holds where it
// went and never what it says.
//
// --list prints every finding the backlog holds, as JSON, oldest first: its day, the finding, what found
// it and its file. It reads, and writes nothing.
//
// Exit codes:
//   0  recorded, or with --count-only, counted, or with --list, listed
//   1  a mistake in the call: an unknown argument, a flag without its value, no finding, a finding on more
//      than one line
//   2  the repo has no .claude/xp.md
//   3  refused: the repo keeps no backlog, or the write didn't land as asked. An unexpected error exits 3 too.
//
// Ported from the author's earlier plugin, cut to the one destination the facts name.

import { createHash } from 'node:crypto';
import { appendFileSync, closeSync, mkdirSync, openSync, readdirSync, readFileSync, statSync, writeSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

import { isEntryPoint } from './entry.mjs';
import { Absent, Refused, Usage, absentMessage, readProjectFacts } from './facts.mjs';
import { append, fold, placeOf, questByBranch, read } from './ledger.mjs';

/** A dated entry, the one shape this script writes and counts. */
const ENTRY = /^- \*\*\d{4}-\d{2}-\d{2}\*\* — /;
const countIn = (text) => text.split(/\r?\n/).filter((l) => ENTRY.test(l)).length;
const plural = (n) => `${n} ${n === 1 ? 'entry' : 'entries'}`;

/** The line ending a file already uses, or null when it mixes CRLF and LF. */
function endingOf(text) {
  const crlf = (text.match(/\r\n/g) ?? []).length;
  const all = (text.match(/\n/g) ?? []).length;
  if (crlf === 0) return '\n';
  return crlf === all ? '\r\n' : null;
}

/** The finding's words as a file name: lowercase ASCII words joined by `-`, at most 60 characters. */
function slugOf(text) {
  const words = text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!words) return 'finding';
  if (words.length <= 60) return words;
  const cut = words.slice(0, 61);
  return (cut.lastIndexOf('-') > 0 ? cut.slice(0, cut.lastIndexOf('-')) : cut.slice(0, 60)).replace(/-+$/, '');
}

/** Where the backlog fact points, checked to lie inside the repo, with how it is spelled for a reader. */
function destination(root) {
  const { backlog } = readProjectFacts(root).facts;
  if (backlog === 'none') {
    throw new Refused('this repo keeps no backlog (`backlog: none`), so nothing was written: the finding stays on the register, for the pull request body');
  }
  const path = resolve(root, backlog);
  const inside = relative(resolve(root), path);
  if (!inside || inside.split(/[\\/]/)[0] === '..' || isAbsolute(inside)) {
    throw new Refused(`the backlog \`${backlog}\` doesn't lie inside the repo, so nothing was written`);
  }
  return { backlog, path, folder: backlog.endsWith('/') };
}

/** The dated entries the backlog holds now: a file's lines, or every `.md` file's lines in a folder. */
export function countEntries(root) {
  const { backlog, path, folder } = destination(root);
  if (!folder) {
    let text = '';
    try {
      text = readFileSync(path, 'utf8');
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    return { backlog, count: countIn(text) };
  }
  let names = [];
  try {
    names = readdirSync(path, { withFileTypes: true }).filter((e) => e.isFile() && /\.md$/i.test(e.name)).map((e) => e.name);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  return { backlog, count: names.reduce((n, name) => n + countIn(readFileSync(join(path, name), 'utf8')), 0) };
}

/** One dated entry read back: its day, the finding, and what found it, where the entry says. */
const ENTRY_PARTS = /^- \*\*(\d{4}-\d{2}-\d{2})\*\* — (.*?)(?: \*\(found by (.+)\)\*)?\s*$/;

/**
 * Every finding the backlog holds, oldest first: `{ backlog, entries: [{ date, text, source, file }] }`,
 * `file` being the backlog's own path for a file, or the entry's file in a folder. `/xp:side-quest` reads
 * them; the ledger's `written` receipts say only that a finding was written, never what it says.
 */
export function listEntries(root) {
  const { backlog, path, folder } = destination(root);
  const entries = [];
  const take = (text, file) => {
    for (const line of text.split(/\r?\n/)) {
      const m = ENTRY_PARTS.exec(line);
      if (m) entries.push({ date: m[1], text: m[2], source: m[3] ?? null, file });
    }
  };
  if (!folder) {
    try {
      take(readFileSync(path, 'utf8'), backlog);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  } else {
    let names = [];
    try {
      names = readdirSync(path, { withFileTypes: true }).filter((e) => e.isFile() && /\.md$/i.test(e.name)).map((e) => e.name).sort();
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    for (const name of names) take(readFileSync(join(path, name), 'utf8'), `${backlog}${name}`);
  }
  // A stable sort by day keeps a file's own order within a day.
  return { backlog, entries: entries.sort((a, b) => a.date.localeCompare(b.date)) };
}

/** Writes one finding where the backlog fact says. Returns what it wrote, and the count afterwards. */
export function propose({ root, text, source, date }) {
  const { backlog, path, folder } = destination(root);
  const entry = `- **${date}** — ${text}${source ? ` *(found by ${source})*` : ''}`;

  if (folder) {
    mkdirSync(path, { recursive: true });
    // The name carries a hash of the entry, so two branches that write different findings on the same day
    // never make the same file; within one checkout, `wx` moves a repeat on to -2, -3.
    const stem = `${date}-${slugOf(text)}-${createHash('sha256').update(entry).digest('hex').slice(0, 8)}`;
    for (let i = 1; i <= 99; i++) {
      const name = i === 1 ? `${stem}.md` : `${stem}-${i}.md`;
      let fd;
      try {
        fd = openSync(join(path, name), 'wx');
      } catch (err) {
        if (err.code === 'EEXIST') continue;
        throw err;
      }
      try {
        writeSync(fd, `${entry}\n`);
      } finally {
        closeSync(fd);
      }
      if (!readFileSync(join(path, name), 'utf8').includes(entry)) throw new Refused(`${backlog}${name} didn't hold the finding after it was written`);
      return { wrote: `${backlog}${name}`, ...countEntries(root) };
    }
    throw new Refused(`every name tried for ${stem}.md in ${backlog} was taken, so nothing was recorded`);
  }

  let current = null;
  try {
    if (statSync(path).isDirectory()) throw new Refused(`the backlog \`${backlog}\` is a folder, but the fact names a file (a folder ends in \`/\`)`);
    current = readFileSync(path, 'utf8');
  } catch (err) {
    if (err instanceof Refused) throw err;
    if (err.code !== 'ENOENT') throw err;
  }
  if (current === null || !current.trim()) {
    mkdirSync(dirname(path), { recursive: true });
    let fd;
    try {
      fd = openSync(path, current === null ? 'wx' : 'w');
    } catch (err) {
      // Another writer created it a moment ago: append to theirs instead.
      if (err.code !== 'EEXIST') throw err;
      return propose({ root, text, source, date });
    }
    try {
      writeSync(fd, `# Backlog\n\n${entry}\n`);
    } finally {
      closeSync(fd);
    }
  } else {
    const eol = endingOf(current);
    if (eol === null) throw new Refused(`${backlog} mixes CRLF and LF line endings, so no single form is safe to append in`);
    // An append, never a read and a rewrite: two runs writing at once each keep their line.
    appendFileSync(path, `${current.endsWith('\n') ? '' : eol}${entry}${eol}`);
  }
  const back = readFileSync(path, 'utf8');
  if (!back.includes(entry)) throw new Refused(`${backlog} didn't hold the finding after it was written`);
  if (endingOf(back) === null) throw new Refused(`the write left ${backlog} with mixed line endings`);
  return { wrote: backlog, ...countEntries(root) };
}

/**
 * A `written` receipt in the clone's ledger (D39): that a finding was written down, on this branch, at this
 * commit, and never the finding itself. Returns null, or why it couldn't be recorded.
 */
function receipt(root, backlog) {
  try {
    const place = placeOf(root);
    if (!place) return 'not a git repo';
    const quest = questByBranch(fold(read(place.ledger)), place.branch)?.id ?? null;
    append(place.ledger, { kind: 'written', quest, branch: place.branch, head: place.head, backlog });
    return null;
  } catch (err) {
    return err.code ?? err.message;
  }
}

const SYNOPSIS = [
  "propose.mjs --root <repo> --source \"<what found it>\" [--date <YYYY-MM-DD>] <<'FINDING'",
  '  <the finding, on one line>',
  '  FINDING',
  'propose.mjs --root <repo> --count-only',
  'propose.mjs --root <repo> --list',
];

function main(argv) {
  try {
    const opt = {};
    for (let i = 0; i < argv.length; i++) {
      const tok = argv[i];
      if (tok === '--count-only' || tok === '--list') {
        opt[tok === '--list' ? 'list' : 'countOnly'] = true;
        continue;
      }
      if (!['--root', '--source', '--date'].includes(tok)) throw new Usage(`unknown argument \`${tok.length > 40 ? `${tok.slice(0, 40)}…` : tok}\``);
      const v = argv[i + 1];
      if (v === undefined || ['--root', '--source', '--date', '--count-only', '--list'].includes(v)) throw new Usage(`\`${tok}\` needs a value`);
      const key = tok.slice(2);
      if (Object.hasOwn(opt, key)) throw new Usage(`\`${tok}\` was given twice: which one did you mean?`);
      opt[key] = v;
      i++;
    }
    if (!opt.root) throw new Usage('`--root` is required: the repo whose backlog it is');
    const root = resolve(opt.root);
    let isDir = false;
    try {
      isDir = statSync(root).isDirectory();
    } catch {
      // not there: said below
    }
    if (!isDir) throw new Usage(`\`--root\` names ${root}, which is not a folder`);

    if (opt.list) {
      if (opt.countOnly || opt.source !== undefined || opt.date !== undefined) throw new Usage('`--list` reads the backlog and records nothing: give it only `--root`');
      process.stdout.write(`${JSON.stringify(listEntries(root), null, 2)}\n`);
      return 0;
    }

    if (opt.countOnly) {
      // A question must not swallow a finding: a count with a finding beside it is a mistake in the call.
      if (opt.source !== undefined || opt.date !== undefined) throw new Usage('`--count-only` counts and records nothing: drop it to write the finding');
      const { backlog, count } = countEntries(root);
      process.stdout.write(`${plural(count)} · ${backlog}\n`);
      return 0;
    }

    const text = (process.stdin.isTTY ? '' : readFileSync(0, 'utf8')).trim();
    if (!text) throw new Usage('the finding is required, on stdin');
    if (!/^[^\u0000-\u001F\u007F]{1,300}$/.test(text)) throw new Usage('the finding must be one line of at most 300 characters, with no control characters');
    const source = (opt.source ?? '').trim();
    if (source && !/^[^\u0000-\u001F\u007F]{1,80}$/.test(source)) throw new Usage('`--source` must be one line of at most 80 characters');
    // The local day, not toISOString()'s UTC one, so an evening's entry isn't dated tomorrow.
    const now = new Date();
    const pad = (x) => String(x).padStart(2, '0');
    const date = opt.date ?? `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const [y, m, d] = date.split('-').map(Number);
    const real = new Date(Date.UTC(y, m - 1, d));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || real.getUTCFullYear() !== y || real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) {
      throw new Usage(`\`--date\` must be a real day, written YYYY-MM-DD`);
    }

    const r = propose({ root, text, source, date });
    process.stdout.write(`recorded · ${r.wrote} (${plural(r.count)} in ${r.backlog}, not committed yet)\n`);
    const unrecorded = receipt(root, r.backlog);
    if (unrecorded) process.stderr.write(`propose.mjs: the finding is written, but its receipt isn't (${unrecorded})\n`);
    return 0;
  } catch (err) {
    if (err instanceof Usage) {
      process.stderr.write(`propose.mjs: ${err.message}\n`);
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
    process.stderr.write(`propose.mjs could not complete: ${err?.message ?? String(err)}\n`);
    return 3;
  }
}

if (isEntryPoint(import.meta.url)) process.exitCode = main(process.argv.slice(2));
