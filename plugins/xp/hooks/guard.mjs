#!/usr/bin/env node
// guard.mjs: xp's guards (D35). Claude Code runs it before every shell command (the Bash and PowerShell
// tools) and every file edit, and it answers in one of three ways, as PreToolUse JSON on stdout:
//
//   deny     a destructive command, in every class (rule 4)
//   ask      a push or a pull request merge (rule 1), or an edit inside one of the repo's protected_paths
//   nothing  which leaves Claude Code's own permission flow exactly as it was
//
// It never answers "allow": an allow would skip a prompt you would otherwise see.
//
// IT FAILS CLOSED. An input it can't read, or an error inside it, exits 2, which blocks the tool call;
// hooks.json sets `onFailure: "block"`, so a guard that can't start or runs out of time blocks too. It
// runs in exec form, with no shell between Claude Code and Node.
//
// COMMANDS ARE READ AS WORDS, the way a shell splits them, not matched as text. So `git -C . push
// --force`, `git push -fu origin x` and `git commit -anm "msg"` are seen for what they are, and
// `git commit -m "explain rm -rf"` deletes nothing. It reads every command a line runs: each one in a
// `&&`, `;` or `|` chain, inside `$(...)`, backticks and a here-document's substitutions, and the script
// handed to `bash -c`, `sh -c`, `pwsh -Command` (encoded or not), `cmd /c`, `eval` or `Invoke-Expression`.
// What it can't see into, an alias, a script file or a variable, is beyond what a hook can know: the
// guards are local and can be stepped around, which is why a rule on GitHub is still recommended.
//
// THE DENY LIST is the author's earlier plugin's, cross-checked against `git-guardrails-claude-code` in
// mattpocock/skills, which added `git branch -D`, `git checkout .` and `git restore .`. That list blocks
// every `git push`; here a push asks instead, because turn-in pushes once, behind your typed OK.
//
// THE FACTS FILES themselves, `.claude/xp.md` in any checkout and the clone's `xp/facts.md` in its git
// folder, ask before every edit, whatever the protected paths say: setup writes them, and a person reviews
// them (D45).
//
// PROTECTED PATHS come from the facts of the repo that holds the edited file: the nearest folder above it
// with a `.git`, read in the facts reader's own order, so a worktree reads its own copy of `.claude/xp.md`,
// or else the main checkout's untracked one or the clone's. A repo with no facts protects nothing; facts
// the reader refuses make every edit there ask. The glob dialect: `*` is any run of characters inside one
// folder, `?` one character, `**` any run of folders; a glob without a `/` matches a name at any depth,
// and one with a `/` matches from the repo's root; a glob also covers everything under a folder it names.
// Matched without a regular expression, so no glob can make it slow, and without regard to case on Windows
// and macOS, as their file systems do.

import { readFileSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';

import { isEntryPoint } from '../scripts/entry.mjs';
import { Absent, Refused, readProjectFacts } from '../scripts/facts.mjs';

const MAX_DEPTH = 8;

// ---------------------------------------------------------------------------------------------------
// Reading a command line into the commands it runs
// ---------------------------------------------------------------------------------------------------

/** The simple commands `line` runs, each as its words with quotes taken off. `dialect`: `bash` or `powershell`. */
export function commandsIn(line, dialect = 'bash', depth = 0) {
  const out = [];
  lex(line, 0, dialect, depth, out, false);
  return out;
}

/**
 * Reads `src` from `start`, adding each simple command to `out`, and returns where it stopped: the end,
 * or just past the `)` that closes a `$(` when `inSub` is set.
 */
function lex(src, start, dialect, depth, out, inSub) {
  if (depth > MAX_DEPTH) throw new Error(`the command nests more than ${MAX_DEPTH} levels deep, so the guard can't read it`);
  const ps = dialect === 'powershell';
  let words = [];
  let word = null;
  let parens = 0;
  let pending = []; // here-documents opened on this line, read once it ends
  const endWord = () => {
    if (word !== null) words.push(word);
    word = null;
  };
  const endCommand = () => {
    endWord();
    if (words.length) out.push(words);
    words = [];
  };
  const add = (s) => {
    word = (word ?? '') + s;
  };
  let i = start;
  while (i < src.length) {
    const c = src[i];
    const next = src[i + 1];
    if (c === '\n') {
      endCommand();
      i = pending.length ? hereDocs(src, i + 1, pending, depth, out) : i + 1;
      pending = [];
    } else if (c === ' ' || c === '\t' || c === '\r') {
      endWord();
      i++;
    } else if (c === '#' && word === null) {
      while (i < src.length && src[i] !== '\n') i++; // a comment, to the end of the line
    } else if (ps && c === '<' && next === '#') {
      const end = src.indexOf('#>', i + 2); // a PowerShell block comment
      i = end === -1 ? src.length : end + 2;
    } else if (c === ';' || c === '&' || c === '|') {
      endCommand();
      i++;
    } else if (c === '(') {
      endCommand();
      parens++;
      i++;
    } else if (c === ')') {
      endCommand();
      i++;
      if (parens === 0 && inSub) return i;
      parens = Math.max(0, parens - 1);
    } else if ((c === '{' || c === '}') && word === null) {
      endCommand();
      i++;
    } else if (c === '$' && next === '(') {
      add('$(…)');
      i = lex(src, i + 2, dialect, depth + 1, out, true);
    } else if (!ps && c === '`') {
      add('`…`');
      i = backticks(src, i + 1, depth, out);
    } else if (c === "'" || (!ps && c === '$' && next === "'")) {
      const [text, end] = singleQuoted(src, c === '$' ? i + 2 : i + 1, ps, c === '$');
      add(text);
      i = end;
    } else if (c === '"') {
      const [text, end] = doubleQuoted(src, i + 1, dialect, depth, out);
      add(text);
      i = end;
    } else if (ps && c === '@' && (next === '"' || next === "'") && word === null && /^[ \t]*\r?\n/.test(src.slice(i + 2, i + 64))) {
      const close = `\n${next}@`;
      const end = src.indexOf(close, i + 2);
      if (next === '"') scanSubstitutions(src.slice(i + 2, end === -1 ? src.length : end), depth, out);
      add('@"…"@');
      i = end === -1 ? src.length : end + close.length;
    } else if (!ps && c === '<' && next === '<' && src[i + 2] !== '<') {
      endWord();
      const [doc, end] = hereDocOpener(src, i + 2);
      pending.push(doc);
      i = end;
    } else if (!ps && c === '\\') {
      if (next !== '\n') add(next ?? '');
      i += 2; // an escaped character, or a line that continues
    } else if (ps && c === '`') {
      if (next !== '\n' && next !== '\r') add(next ?? '');
      i += next === '\r' && src[i + 2] === '\n' ? 3 : 2;
    } else {
      add(c);
      i++;
    }
  }
  endCommand();
  if (pending.length) hereDocs(src, src.length, pending, depth, out);
  return i;
}

/** A single-quoted string from `i` (just past the quote): [its text, the index past the closing quote]. */
function singleQuoted(src, i, ps, ansi) {
  let text = '';
  for (; i < src.length; i++) {
    if (ansi && src[i] === '\\') {
      text += src[++i] ?? '';
    } else if (src[i] === "'") {
      if (ps && src[i + 1] === "'") {
        text += "'";
        i++;
      } else {
        return [text, i + 1];
      }
    } else {
      text += src[i];
    }
  }
  return [text, i];
}

/** A double-quoted string from `i`, reading the substitutions inside it: [its text, the index past it]. */
function doubleQuoted(src, i, dialect, depth, out) {
  const ps = dialect === 'powershell';
  let text = '';
  while (i < src.length) {
    const c = src[i];
    if (c === '"') {
      if (ps && src[i + 1] === '"') {
        text += '"';
        i += 2;
        continue;
      }
      return [text, i + 1];
    }
    if (!ps && c === '\\' && '"\\$`\n'.includes(src[i + 1])) {
      if (src[i + 1] !== '\n') text += src[i + 1];
      i += 2;
    } else if (ps && c === '`') {
      text += src[i + 1] ?? '';
      i += 2;
    } else if (c === '$' && src[i + 1] === '(') {
      text += '$(…)';
      i = lex(src, i + 2, dialect, depth + 1, out, true);
    } else if (!ps && c === '`') {
      text += '`…`';
      i = backticks(src, i + 1, depth, out);
    } else {
      text += c;
      i++;
    }
  }
  return [text, i];
}

/** A backtick substitution from `i`: reads the commands inside it, and returns the index past it. */
function backticks(src, i, depth, out) {
  let inner = '';
  for (; i < src.length; i++) {
    if (src[i] === '\\' && i + 1 < src.length) inner += src[++i];
    else if (src[i] === '`') break;
    else inner += src[i];
  }
  lex(inner, 0, 'bash', depth + 1, out, false);
  return i + 1;
}

/** The commands inside every `$(...)` of a text that is otherwise data, such as an expandable here-string. */
function scanSubstitutions(text, depth, out, dialect = 'powershell') {
  for (let k = 0; k < text.length; k++) {
    if (text[k] === '$' && text[k + 1] === '(') k = lex(text, k + 2, dialect, depth + 1, out, true) - 1;
    else if (dialect === 'bash' && text[k] === '`') k = backticks(text, k + 1, depth, out) - 1;
    else if (dialect === 'bash' && text[k] === '\\') k++;
  }
}

/** A here-document's opener after `<<`: [{ delimiter, strip, quoted }, the index past it]. */
function hereDocOpener(src, i) {
  let strip = false;
  if (src[i] === '-') {
    strip = true;
    i++;
  }
  while (src[i] === ' ' || src[i] === '\t') i++;
  let delimiter = '';
  let quoted = false;
  while (i < src.length && !/[\s;&|()<>]/.test(src[i])) {
    const q = src[i];
    if (q === "'" || q === '"') {
      quoted = true;
      const end = src.indexOf(q, i + 1);
      delimiter += src.slice(i + 1, end === -1 ? src.length : end);
      i = end === -1 ? src.length : end + 1;
    } else if (q === '\\') {
      quoted = true;
      delimiter += src[i + 1] ?? '';
      i += 2;
    } else {
      delimiter += q;
      i++;
    }
  }
  return [{ delimiter, strip, quoted }, i];
}

/**
 * The bodies of the here-documents opened on the line that just ended, from `i`. A body is data, not
 * commands; only an unquoted one runs the substitutions inside it. Returns the index past the last body.
 */
function hereDocs(src, i, docs, depth, out) {
  for (const doc of docs) {
    while (i < src.length) {
      let end = src.indexOf('\n', i);
      if (end === -1) end = src.length;
      const line = src.slice(i, end).replace(/\r$/, '');
      i = end + 1;
      if ((doc.strip ? line.replace(/^\t+/, '') : line) === doc.delimiter) break;
      if (!doc.quoted) scanSubstitutions(line, depth, out, 'bash');
    }
  }
  return Math.min(i, src.length);
}

// ---------------------------------------------------------------------------------------------------
// Judging each command
// ---------------------------------------------------------------------------------------------------

const RULE4 = 'Rule 4: destructive commands are denied in every class. If it is really meant, only the user can run it, in a terminal.';
const denied = (what) => ({ decision: 'deny', reason: `xp's guard denies ${what}. ${RULE4}` });
const ASK_PUSH = { decision: 'ask', reason: 'xp asks before every push: the push waits for your typed OK (rule 1).' };
const ASK_MERGE = { decision: 'ask', reason: 'xp asks before a pull request is merged: a person merges (rule 1).' };

/** A program's name as typed, in any folder, in any case, without a Windows extension. */
const programName = (w) => w.split(/[\\/]/).pop().toLowerCase().replace(/\.(?:exe|cmd|bat|com)$/, '');

/** Commands that run the command after their own options, and those options that take a value. */
const WRAPPERS = {
  sudo: ['-u', '-g', '-h', '-p', '-C', '-D', '-r', '-t', '-U', '-T'],
  doas: ['-u', '-C'],
  env: ['-u', '-C', '-S', '--unset', '--chdir', '--split-string'],
  command: [],
  builtin: [],
  exec: ['-a'],
  nohup: [],
  time: ['-f', '-o'],
  nice: ['-n'],
  timeout: ['-s', '-k', '--signal', '--kill-after'],
  xargs: ['-n', '-I', '-i', '-d', '-a', '-E', '-e', '-L', '-l', '-P', '-s'],
  stdbuf: ['-i', '-o', '-e'],
};

/** The command a wrapper runs: its words after the wrapper's options (and env's assignments, timeout's duration). */
function unwrap(prog, args) {
  let i = 0;
  while (i < args.length && ((args[i].startsWith('-') && args[i] !== '-') || (prog === 'env' && /^[A-Za-z_]\w*=/.test(args[i])))) {
    i += WRAPPERS[prog].includes(args[i]) ? 2 : 1;
  }
  if (prog === 'timeout') i++; // the duration
  return args.slice(i);
}

/** The script a shell is handed to run, or null when it runs a file or nothing this guard can read. */
function shellScript(prog, args) {
  if (prog === 'cmd') {
    const at = args.findIndex((a) => /^\/[ck]$/i.test(a));
    return at === -1 ? null : { dialect: 'bash', script: args.slice(at + 1).join(' ') };
  }
  if (prog === 'pwsh' || prog === 'powershell') {
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (/^-(?:c|co|com|comm|comma|comman|command)$/i.test(a)) return { dialect: 'powershell', script: args.slice(i + 1).join(' ') };
      if (/^-(?:e|ec|en|enc|enco|encod|encode|encoded|encodedc|encodedco|encodedcom|encodedcomm|encodedcomma|encodedcomman|encodedcommand)$/i.test(a)) {
        return { dialect: 'powershell', script: Buffer.from(args[i + 1] ?? '', 'base64').toString('utf16le') };
      }
      if (/^-(?:f|fi|fil|file)$/i.test(a)) return null;
      if (/^-(?:ex|ep|exe|exec|execu|execut|executi|executio|execution|executionp|executionpo|executionpol|executionpoli|executionpolic|executionpolicy|w|wi|win|windowstyle|wd|workingdirectory|config|configurationname|o|of|outputformat|if|inputformat|settingsfile|custompipename|v|version)$/i.test(a)) {
        i++;
        continue;
      }
      if (a.startsWith('-')) continue;
      return /\.ps1$/i.test(a) ? null : { dialect: 'powershell', script: args.slice(i).join(' ') };
    }
    return null;
  }
  let runsScript = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (/^[-+]O?o$/.test(a) || a === '--rcfile' || a === '--init-file') {
      i++;
    } else if (/^-[A-Za-z]+$/.test(a)) {
      if (a.includes('c')) runsScript = true;
    } else if (!a.startsWith('-') && !a.startsWith('+')) {
      return runsScript ? { dialect: 'bash', script: a } : null;
    }
  }
  return null;
}
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh', 'ash', 'mksh', 'pwsh', 'powershell', 'cmd']);

/**
 * A command's options and operands, read the way git and coreutils read them: `takes` names the short
 * options (letters) and long ones that take the next word as their value, and `attached` the short ones
 * whose value, if any, is the rest of their cluster. A `--` ends the options.
 */
function scan(args, takes = { short: '', long: [] }, attached = '') {
  const shorts = new Set();
  const longs = new Set();
  const operands = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') {
      operands.push(...args.slice(i + 1));
      break;
    }
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      const name = eq === -1 ? a : a.slice(0, eq);
      longs.add(name);
      if (eq === -1 && takes.long.includes(name)) i++;
    } else if (a.startsWith('-') && a.length > 1) {
      for (let k = 1; k < a.length; k++) {
        shorts.add(a[k]);
        if (attached.includes(a[k])) break;
        if (takes.short.includes(a[k])) {
          if (k === a.length - 1) i++;
          break;
        }
      }
    } else {
      operands.push(a);
    }
  }
  return { shorts, longs, operands };
}

const GIT_GLOBAL_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--config-env', '--super-prefix']);
const COMMIT_VALUES = { short: 'mFCct', long: ['--message', '--file', '--reuse-message', '--reedit-message', '--fixup', '--squash', '--author', '--date', '--template', '--trailer', '--cleanup'] };
/** A pathspec that names the whole tree, so restoring it throws away every uncommitted change. */
const wholeTree = (p) => ['.', './', ':/', ':/.', ':(top)', '*', ':/*'].includes(p);

function gitRules(args) {
  let i = 0;
  while (i < args.length && args[i].startsWith('-')) i += GIT_GLOBAL_VALUE.has(args[i]) ? 2 : 1;
  const sub = args[i];
  const rest = args.slice(i + 1);
  const found = [];
  if (sub === 'push') {
    const o = scan(rest, { short: 'o', long: ['--repo', '--push-option', '--receive-pack', '--exec'] });
    if (o.shorts.has('f') || ['--force', '--force-with-lease', '--force-if-includes'].some((l) => o.longs.has(l)) || o.operands.some((r) => r.startsWith('+'))) {
      found.push(denied('a force push, in any of its spellings'));
    }
    if (o.longs.has('--mirror')) found.push(denied('git push --mirror, which overwrites and deletes branches on the remote'));
    if (o.longs.has('--no-verify')) found.push(denied("git push --no-verify, which skips git's hooks"));
    found.push(ASK_PUSH);
  } else if (sub === 'commit') {
    const o = scan(rest, COMMIT_VALUES, 'Su');
    if (o.shorts.has('n') || o.longs.has('--no-verify')) found.push(denied("git commit --no-verify (or -n), which skips git's hooks"));
  } else if (sub === 'reset') {
    if (scan(rest).longs.has('--hard')) found.push(denied('git reset --hard, which throws away uncommitted work'));
  } else if (sub === 'clean') {
    const o = scan(rest, { short: 'e', long: ['--exclude'] });
    if (o.shorts.has('f') || o.longs.has('--force')) found.push(denied('git clean -f, which deletes untracked files for good'));
  } else if (sub === 'branch') {
    const o = scan(rest, { short: 'u', long: ['--set-upstream-to'] });
    const force = o.shorts.has('f') || o.longs.has('--force');
    if (o.shorts.has('D') || ((o.shorts.has('d') || o.longs.has('--delete')) && force)) {
      found.push(denied('git branch -D, which deletes a branch whether or not it was merged'));
    }
  } else if (sub === 'checkout') {
    if (scan(rest, { short: 'bB', long: ['--orphan'] }).operands.some(wholeTree)) found.push(denied('git checkout ., which throws away every uncommitted change'));
  } else if (sub === 'restore') {
    const o = scan(rest, { short: 's', long: ['--source'] });
    const staged = o.shorts.has('S') || o.longs.has('--staged');
    const worktree = o.shorts.has('W') || o.longs.has('--worktree');
    if ((worktree || !staged) && o.operands.some(wholeTree)) found.push(denied('git restore ., which throws away every uncommitted change'));
  } else if (sub !== undefined) {
    if (scan(rest, { short: 'm', long: ['--message'] }).longs.has('--no-verify')) found.push(denied(`git ${sub} --no-verify, which skips git's hooks`));
  }
  return found;
}

function ghRules(args) {
  if (args[0] === 'pr' && args[1] === 'merge') return [ASK_MERGE];
  if (args[0] === 'api' && args.some((a) => /(?:^|\/)pulls\/\d+\/merge(?:$|\?)/.test(a))) return [ASK_MERGE];
  return [];
}

const REMOVE_ITEM = new Set(['remove-item', 'ri', 'rm', 'del', 'erase', 'rd', 'rmdir']);

function removeRules(prog, args, dialect) {
  if (prog === 'rm') {
    const o = scan(args);
    const recursive = o.shorts.has('r') || o.shorts.has('R') || o.longs.has('--recursive');
    if (recursive && (o.shorts.has('f') || o.longs.has('--force'))) return [denied('rm -rf, which deletes a whole tree for good')];
  }
  if (prog === 'remove-item' || (dialect === 'powershell' && REMOVE_ITEM.has(prog))) {
    // PowerShell takes any unambiguous prefix of a parameter's name: -r for -Recurse, -fo for -Force.
    const recurse = args.some((a) => /^-r(?:e(?:c(?:u(?:r(?:s(?:e)?)?)?)?)?)?(?::\$true)?$/i.test(a));
    const force = args.some((a) => /^-fo(?:r(?:c(?:e)?)?)?(?::\$true)?$/i.test(a));
    if (recurse && force) return [denied('Remove-Item -Recurse -Force, which deletes a whole tree for good')];
  }
  return [];
}

/** What each command in a line calls for: a list of deny and ask answers, empty when it calls for none. */
export function judge(line, dialect = 'bash', depth = 0) {
  if (depth > MAX_DEPTH) throw new Error(`the command nests more than ${MAX_DEPTH} levels deep, so the guard can't read it`);
  const found = [];
  for (let words of commandsIn(line, dialect, depth)) {
    while (words.length && /^[A-Za-z_]\w*=/.test(words[0])) words = words.slice(1); // VAR=value before a command
    while (words.length && Object.hasOwn(WRAPPERS, programName(words[0]))) words = unwrap(programName(words[0]), words.slice(1));
    if (!words.length) continue;
    const prog = programName(words[0]);
    const args = words.slice(1);
    if (SHELLS.has(prog)) {
      const inner = shellScript(prog, args);
      if (inner) found.push(...judge(inner.script, inner.dialect, depth + 1));
    } else if (prog === 'eval' || prog === 'invoke-expression' || prog === 'iex') {
      found.push(...judge(args.join(' '), prog === 'eval' ? 'bash' : 'powershell', depth + 1));
    } else if (prog === 'git') {
      found.push(...gitRules(args));
    } else if (prog === 'gh') {
      found.push(...ghRules(args));
    } else {
      found.push(...removeRules(prog, args, dialect));
    }
  }
  return found;
}

/** The answer for a shell command: the first deny, else the first ask, else null. */
export function decideCommand(command, dialect = 'bash') {
  const found = judge(command, dialect);
  return found.find((f) => f.decision === 'deny') ?? found.find((f) => f.decision === 'ask') ?? null;
}

// ---------------------------------------------------------------------------------------------------
// Edits inside protected paths
// ---------------------------------------------------------------------------------------------------

/** The nearest folder at or above `dir` that holds a `.git`, file or folder: the checkout a file is in. */
function checkoutOf(dir) {
  for (let d = dir; ; d = dirname(d)) {
    try {
      statSync(join(d, '.git'));
      return d;
    } catch {
      // not here; look higher
    }
    if (dirname(d) === d) return null;
  }
}

/** `*` and `?` within one name, by two pointers, so no glob can make it slow. */
function nameMatch(p, t, eq) {
  let i = 0;
  let j = 0;
  let star = -1;
  let mark = 0;
  while (i < t.length) {
    if (j < p.length && (p[j] === '?' || eq(p[j], t[i]))) {
      i++;
      j++;
    } else if (j < p.length && p[j] === '*') {
      star = j++;
      mark = i;
    } else if (star >= 0) {
      j = star + 1;
      i = ++mark;
    } else {
      return false;
    }
  }
  while (j < p.length && p[j] === '*') j++;
  return j === p.length;
}

/** Whether a glob's names match a prefix of the path's: once the glob runs out, everything below is covered. */
function namesMatch(P, S, eq) {
  let i = 0;
  let j = 0;
  let star = -1;
  let mark = 0;
  for (;;) {
    if (j === P.length) return true;
    if (P[j] === '**') {
      star = j++;
      mark = i;
    } else if (i < S.length && nameMatch(P[j], S[i], eq)) {
      i++;
      j++;
    } else if (star >= 0 && mark < S.length) {
      j = star + 1;
      i = ++mark;
    } else {
      return false;
    }
  }
}

/** Whether `glob` covers the path whose names are `names`, from the repo's root. */
export function globCovers(glob, names, platform = process.platform) {
  let g = glob.startsWith('./') ? glob.slice(2) : glob;
  g = g.replace(/\/+$/, '');
  const anchored = g.includes('/'); // a slash at the start or in the middle; a trailing one names a folder
  g = g.replace(/^\/+/, '');
  if (!g) return false;
  const nocase = platform === 'win32' || platform === 'darwin';
  const eq = nocase ? (a, b) => a.toLowerCase() === b.toLowerCase() : (a, b) => a === b;
  return namesMatch(anchored ? g.split('/') : ['**', g], names, eq);
}

/** Whether `dir` is a git folder: one that holds a `HEAD` file and an `objects` folder. */
function isGitDir(dir) {
  try {
    return statSync(join(dir, 'HEAD')).isFile() && statSync(join(dir, 'objects')).isDirectory();
  } catch {
    return false;
  }
}

/** Which facts file `file` is, by name: `.claude/xp.md` in its checkout, or the clone's; null for any other file. */
function factsFileOf(file, root, eq) {
  if (eq(basename(file), 'facts.md') && eq(basename(dirname(file)), 'xp') && isGitDir(dirname(dirname(file)))) return "this clone's facts";
  const names = root ? relative(root, file).split(/[\\/]/) : [];
  return names.length === 2 && eq(names[0], '.claude') && eq(names[1], 'xp.md') ? '.claude/xp.md' : null;
}

/** The answer for an edit: ask when a target is a facts file or inside its repo's protected paths, else null. */
export function decideEdit(input, cwd, platform = process.platform) {
  const targets = [input?.file_path, input?.notebook_path, ...(Array.isArray(input?.edits) ? input.edits.map((e) => e?.file_path) : [])].filter(
    (p) => typeof p === 'string' && p.trim() !== '',
  );
  const nocase = platform === 'win32' || platform === 'darwin';
  const eq = nocase ? (a, b) => a.toLowerCase() === b.toLowerCase() : (a, b) => a === b;
  for (const target of targets) {
    const file = isAbsolute(target) ? target : resolve(cwd || process.cwd(), target);
    const root = checkoutOf(dirname(file));
    const factsFile = factsFileOf(file, root, eq);
    if (factsFile) return { decision: 'ask', reason: `xp asks before every edit to ${factsFile}: setup writes the facts, and a person reviews them (D45).` };
    if (!root) continue;
    let globs;
    try {
      globs = readProjectFacts(root).facts.protected_paths;
    } catch (err) {
      if (err instanceof Absent) continue;
      if (err instanceof Refused) {
        return { decision: 'ask', reason: `xp can't read this repo's protected paths (${err.message}), so it asks before every edit there.` };
      }
      throw err;
    }
    const names = relative(root, file).split(/[\\/]/);
    const hit = globs.find((g) => globCovers(g, names, platform));
    if (hit) return { decision: 'ask', reason: `${names.join('/')} matches \`${hit}\` in this repo's protected_paths, so xp asks before editing it.` };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------
// The hook
// ---------------------------------------------------------------------------------------------------

/** The guard's answer for one PreToolUse payload: `{ decision, reason }`, or null to stay silent. */
export function decide(payload, platform = process.platform) {
  const tool = payload?.tool_name;
  const input = payload?.tool_input;
  if (tool === 'Bash' || tool === 'PowerShell') {
    if (typeof input?.command !== 'string') throw new Error(`the ${tool} call carries no command to read`);
    return decideCommand(input.command, tool === 'PowerShell' ? 'powershell' : 'bash');
  }
  if (tool === 'Write' || tool === 'Edit' || tool === 'MultiEdit' || tool === 'NotebookEdit') return decideEdit(input, payload.cwd, platform);
  return null; // a tool hooks.json doesn't send here
}

function main() {
  try {
    const answer = decide(JSON.parse(readFileSync(0, 'utf8')));
    if (answer) {
      const output = { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: answer.decision, permissionDecisionReason: answer.reason } };
      process.stdout.write(`${JSON.stringify(output)}\n`);
    }
    return 0;
  } catch (err) {
    process.stderr.write(`xp's guard could not check this call (${err?.message ?? String(err)}), so it blocks it rather than let it through unchecked.\n`);
    return 2;
  }
}

if (isEntryPoint(import.meta.url)) process.exitCode = main();
