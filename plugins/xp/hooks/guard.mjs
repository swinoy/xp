#!/usr/bin/env node
// guard.mjs: xp's guards (D35, D50). Claude Code runs it before every command a tool runs (the Bash,
// PowerShell and Monitor tools) and every file edit, and it answers in one of three ways, as PreToolUse
// JSON on stdout:
//
//   deny     a destructive command, in every class (rule 4), and a push that lands another branch on the
//            base branch (rule 3)
//   ask      a push or a pull request merge (rule 1); an edit inside one of the repo's protected_paths or
//            to a facts file, made by an edit tool or through the shell; and a line it can't read to the end
//   nothing  which leaves Claude Code's own permission flow exactly as it was
//
// A DENY NEEDS A HARM THAT CAN'T BE UNDONE (D50): uncommitted work thrown away, a tree deleted, a branch
// overwritten, work landed on the base branch past its pull request. Anything less asks or passes. It never
// answers "allow": an allow would skip a prompt you would otherwise see.
//
// IT FAILS CLOSED. An input it can't read, or an error inside it, exits 2, which blocks the tool call;
// hooks.json sets `onFailure: "block"`, so a guard that can't start or runs out of time blocks too. It
// runs in exec form, with no shell between Claude Code and Node.
//
// COMMANDS ARE READ AS WORDS, the way their shell reads them (shell.mjs), not matched as text. So
// `git -C . push --force`, `>/dev/null git push -f` and `git commit -anm "msg"` are seen for what they
// are, and `git commit -m "explain rm -rf"` deletes nothing. A script handed to a shell is read too: through
// `bash -c`, `pwsh -Command` (encoded or not), `cmd /c`, `eval`, `Invoke-Expression`, a here-document, a
// here-string, or a pipe from `echo`, `printf` or `cat`. A script piped from anything else, a program named
// by a variable, or a line nested deeper than the guard reads is where its reading stops, and there it
// asks. What no hook can see into, an alias, a script file or a payload in another language such as
// `python -c`, is beyond it: the guards are local and can be stepped around, which is why a rule on GitHub
// is still recommended.
//
// THE DENY LIST began as the author's earlier plugin's, cross-checked against `git-guardrails-claude-code`
// in mattpocock/skills, which added `git branch -D`, `git checkout .` and `git restore .`. That list blocks
// every `git push`; here a push asks instead, because turn-in pushes once, behind your typed OK. D50 added
// git's other ways to throw uncommitted work away, every long option under any prefix git accepts (gitcli:
// an unambiguous prefix stands for the whole option), and recursion judged by its target: a recursive
// delete is denied whatever `-f` says, unless each target is a throwaway folder named exactly (THROWAWAY)
// or a single file.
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
// and macOS, as their file systems do. A write through the shell is judged as an edit is: a redirection's
// target, and the files `tee`, `sed -i`, `cp`, `mv`, `dd`, `Set-Content` and their kin write.

import { lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isEntryPoint } from '../scripts/entry.mjs';
import { Absent, Refused, readProjectFacts } from '../scripts/facts.mjs';
import { MAX_DEPTH, PIPED_GROUP, commandsIn, parse } from './shell.mjs';

export { commandsIn };

const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// ---------------------------------------------------------------------------------------------------
// Where a call runs
// ---------------------------------------------------------------------------------------------------

/**
 * What the guard knows about a call: the folder it runs in, the platform, the environment, your home and
 * configuration folders, and the plugin's own folder. `given` overrides any of them, for a test.
 */
export function contextFor(payload = {}, given = {}) {
  const env = given.env ?? process.env;
  const home = given.home ?? homedir();
  return {
    kind: 'context',
    platform: given.platform ?? process.platform,
    env,
    home,
    cwd: given.cwd ?? (typeof payload?.cwd === 'string' && payload.cwd ? payload.cwd : process.cwd()),
    pluginRoot: given.pluginRoot ?? PLUGIN_ROOT,
    configDir: given.configDir ?? (env.CLAUDE_CONFIG_DIR || join(home, '.claude')),
    dataDir: given.dataDir !== undefined ? given.dataDir : env.CLAUDE_PLUGIN_DATA || null,
  };
}
const contextOf = (given) => (given?.kind === 'context' ? given : contextFor({}, typeof given === 'string' ? { platform: given } : given ?? {}));
const nocaseOf = (ctx) => ctx.platform === 'win32' || ctx.platform === 'darwin';

// ---------------------------------------------------------------------------------------------------
// The answers
// ---------------------------------------------------------------------------------------------------

const RULE4 = 'Rule 4: destructive commands are denied in every class. If it is really meant, only the user can run it, in a terminal.';
const denied = (what) => ({ decision: 'deny', reason: `xp's guard denies ${what}. ${RULE4}` });
const ASK_PUSH = { decision: 'ask', reason: 'xp asks before every push: the push waits for your typed OK (rule 1).' };
const ASK_MERGE = { decision: 'ask', reason: 'xp asks before a pull request is merged: a person merges (rule 1).' };
const ONTO_BASE = {
  decision: 'deny',
  reason: "xp's guard denies a push from another branch onto the base branch: it lands the work there without a pull request (rule 3). If it is really meant, only the user can run it, in a terminal.",
};
const atLimit = (why) => ({ decision: 'ask', reason: `xp's guard can't read this command to the end (${why}), so it asks rather than let it pass unchecked.` });

/** Folders a recursive delete may take by name: each is rebuilt by a tool, and holds no work of anyone's. */
export const THROWAWAY = Object.freeze(['node_modules', 'dist', 'build', 'coverage', '.cache', '__pycache__', '.pytest_cache', '.next']);
const TREE = `a recursive delete, which deletes a whole tree for good: only a throwaway folder named exactly (${THROWAWAY.join(', ')}), a single file, or a folder the same command made with mktemp and names whole, in quotes ("$D" after D=$(mktemp -d)), passes`;
const FIND_FILTERS = "what find's tests will match, and it deletes each match";

// ---------------------------------------------------------------------------------------------------
// Words, variables and paths
// ---------------------------------------------------------------------------------------------------

/** A program's name as typed, in any folder, in any case, without a Windows extension. */
const programName = (w) => w.split(/[\\/]/).pop().toLowerCase().replace(/\.(?:exe|cmd|bat|com)$/, '');

/** Whether `word` stands for the long option `full`: git, coreutils and PowerShell take any prefix that is unambiguous. */
const isPrefix = (word, full, min = 3) => word.length >= min && full.startsWith(word);

const UNKNOWN = '\u0000';

/** A variable's value as the line set it or the guard knows it; null when it can't be known. */
function lookup(name, scope, ctx, ps) {
  const key = ps ? name.toLowerCase() : name;
  if (Object.hasOwn(scope.vars, key)) return scope.vars[key];
  const upper = name.toUpperCase();
  if (upper === 'HOME' || upper === 'USERPROFILE') return ctx.home;
  if (upper === 'PWD') return scope.cwd;
  if (upper === 'CLAUDE_CONFIG_DIR') return ctx.env.CLAUDE_CONFIG_DIR ?? '';
  return null;
}

/** A word with what the line set and what the guard knows put in: `{ text, open }`, `open` where a part couldn't be known. */
function expand(word, scope, ctx, dialect) {
  const ps = dialect === 'powershell';
  const value = (name) => lookup(name, scope, ctx, ps) ?? UNKNOWN;
  let text = word.replace(/\$\(\(…\)\)|\$\(…\)|`…`|[<>]\(…\)|@?\(…\)|@"…"@/g, UNKNOWN);
  if (ps) {
    text = text.replace(/\$\{env:(\w+)\}|\$env:(\w+)|\$\{(\w+)\}|\$(\w+)/gi, (m, a, b, c, d) => value(a ?? b ?? c ?? d));
  } else if (dialect === 'cmd') {
    text = text.replace(/%(\w+)%/g, (m, a) => value(a));
  } else {
    // `${NAME:-word}` is the word when NAME is unset or empty; any other `${...}` form, and a positional or
    // special parameter (`$1`, `$@`, `$?`), can't be known
    text = text.replace(/\$\{(\w+):?-([^}]*)\}|\$\{(\w+)\}|\$([A-Za-z_]\w*)/g, (m, a, dflt, b, c) => (a ? lookup(a, scope, ctx, false) || expand(dflt, scope, ctx, dialect).text : value(b ?? c)));
    text = text.replace(/\$\{[^}]*\}|\$[\d@*#?$!-]/g, UNKNOWN);
  }
  if (text === '~' || /^~[\\/]/.test(text)) text = ctx.home + text.slice(1);
  return { text, open: text.includes(UNKNOWN) };
}

/** A path written for the shell, as this machine names it: on Windows, Git Bash's drive folder at the root is that drive. */
function nativePath(text, ctx) {
  return ctx.platform === 'win32' && /^\/[A-Za-z](?:\/|$)/.test(text) ? `${text[1]}:${text.slice(2) || '/'}` : text;
}

/**
 * Where a word points: `{ abs, glob }` once it is known, or `{ open, tail }` where a variable, a
 * substitution or an unknown folder hides where it starts, `tail` the names after that.
 */
function pathOf(word, scope, ctx, dialect) {
  const { text, open } = expand(word, scope, ctx, dialect);
  if (!text) return null;
  const names = (s) => s.split(/[\\/]+/).filter(Boolean);
  if (open) return { open: true, tail: names(text.slice(text.lastIndexOf(UNKNOWN) + 1)) };
  const native = nativePath(text, ctx);
  if (!isAbsolute(native) && !scope.cwd) return { open: true, tail: names(native) };
  return { abs: isAbsolute(native) ? resolve(native) : resolve(scope.cwd, native), glob: /[*?[]/.test(text) || (dialect !== 'powershell' && /\{[^}]*,[^}]*\}/.test(text)) };
}

/** A folder change's target, from `scope`'s folder: null where it can't be known. */
function folderFrom(scope, word, ctx, dialect) {
  if (word === undefined) return ctx.home;
  if (word === '-') return null;
  const p = pathOf(word, scope, ctx, dialect);
  return p && !p.open ? p.abs : null;
}

/**
 * Whether `word` names a throwaway folder exactly: no `..` and no variable in it, and a last name on
 * THROWAWAY, plain. A glob may pick the folders above (`packages/*\/node_modules`): each match is still one.
 */
function throwaway(word, ctx) {
  if (!word || word.startsWith('-') || /[{}$`\0]/.test(word)) return false;
  let w = word.replace(/[\\/]+/g, '/').replace(/^(?:[A-Za-z]:)?\/|^~\//, '');
  w = w.replace(/^(?:\.\/)+/, '').replace(/\/+$/, '');
  const names = w.split('/');
  if (names.some((n) => n === '' || n === '.' || n === '..' || n === '~') || /[*?[\]]/.test(names.at(-1))) return false;
  const last = nocaseOf(ctx) ? names.at(-1).toLowerCase() : names.at(-1);
  return THROWAWAY.includes(last);
}

/** Whether `word` names one existing file, which a recursive delete removes as a plain one does. */
function singleFile(word, scope, ctx, dialect, links) {
  if (/[\\/]$/.test(word)) return false;
  const p = pathOf(word, scope, ctx, dialect);
  if (!p || p.open || p.glob) return false;
  try {
    const st = lstatSync(p.abs);
    return st.isFile() || (links && st.isSymbolicLink());
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------------------------------
// Files closed to Claude
// ---------------------------------------------------------------------------------------------------

// What these files hold is kept from the session on purpose, and the reasons say so: told only that a file was
// closed, an eval run that went looking concluded there was nothing to find, and said so as a fact.
const CLOSED = {
  decision: 'deny',
  reason: "xp's guard keeps this file closed to Claude: only xp's own hooks read or write it, and what it holds is kept from this session on purpose. Carry on without it.",
};
const CLOSED_BELOW = {
  decision: 'deny',
  reason: "xp's guard keeps some files below this folder closed to Claude, and this would read them: what they hold is kept from this session on purpose. Name a folder or file that holds none of them.",
};
const CLOSED_TAIL = {
  decision: 'ask',
  reason: "xp's guard can't tell where this path starts, and its end names a file the guard keeps closed to Claude, whose contents are kept from this session on purpose, so it asks.",
};

/** hooks/closed.json: the files only xp's hooks read. Read, never imported, and no answer quotes it. */
let closedList = null;
const closedEntries = () => (closedList ??= JSON.parse(readFileSync(join(PLUGIN_ROOT, 'hooks', 'closed.json'), 'utf8')));

/**
 * A path's names from its root, as the file system holds and compares them: by their real names, so a link
 * or a Windows short name reaches the file it points at; a `*` in a name stays a pattern.
 */
function namesOf(path, ctx) {
  const names = resolve(canonical(resolve(path))).split(/[\\/]+/).filter((n, i) => i === 0 || n !== '');
  return nocaseOf(ctx) ? names.map((n) => n.toLowerCase()) : names;
}

/** One closed area: a folder, everything below it, or a file, from its base folder and its entry in the list. */
function areaOf(base, entry, ctx) {
  const tail = entry.split('/').filter(Boolean);
  return { names: [...namesOf(base, ctx), ...(nocaseOf(ctx) ? tail.map((n) => n.toLowerCase()) : tail)], folder: entry === '' || entry.endsWith('/') };
}

/**
 * Every area closed for this call: the list's entries in the plugin's folder, your configuration folder and
 * the plugin's data folder. An installed copy also closes its other versions beside it, and the
 * marketplace's clone of the repo it ships from, whose docs and tests describe what the list holds.
 */
export function closedAreas(given = {}) {
  const ctx = contextOf(given);
  const list = closedEntries();
  const bases = [ctx.pluginRoot];
  const areas = [];
  const cache = namesOf(join(ctx.configDir, 'plugins', 'cache'), ctx);
  const root = namesOf(ctx.pluginRoot, ctx);
  if (root.length === cache.length + 3 && cache.every((n, k) => n === root[k])) {
    const [market, plugin] = root.slice(cache.length);
    bases.push(join(ctx.configDir, 'plugins', 'cache', market, plugin, '*'));
    areas.push(areaOf(join(ctx.configDir, 'plugins', 'marketplaces', market), '', ctx));
  }
  for (const base of bases) for (const entry of list.plugin) areas.push(areaOf(base, entry, ctx));
  for (const entry of list.config) areas.push(areaOf(ctx.configDir, entry, ctx));
  // the data folder this session's hooks were given, and the plugin's others: one for each way it is loaded
  const data = [ctx.dataDir, join(ctx.configDir, 'plugins', 'data', 'xp-*')].filter(Boolean);
  for (const dir of data) for (const entry of list.data) areas.push(areaOf(dir, entry, ctx));
  return areas;
}

const nameIs = (pattern, name) => /[*?]/.test(name) || nameMatch(pattern, name, (a, b) => a === b);
const insideArea = (names, area) =>
  (area.folder ? names.length >= area.names.length : names.length === area.names.length) && area.names.every((p, k) => nameIs(p, names[k]));
const aboveArea = (names, area) => names.length < area.names.length && names.every((n, k) => nameIs(area.names[k], n));

/** Where a path lies against the closed areas: 'inside' one (or it is one), 'above' one, or null. */
function closedWhere(path, areas, ctx) {
  const names = namesOf(path, ctx);
  if (areas.some((a) => insideArea(names, a))) return 'inside';
  return areas.some((a) => aboveArea(names, a)) ? 'above' : null;
}

/** Whether names that follow an unknown start end on a closed file, or pass through a closed folder. */
function tailCloses(tail, areas, ctx) {
  const t = nocaseOf(ctx) ? tail.map((n) => n.toLowerCase()) : tail;
  return areas.some(({ names: a, folder }) =>
    folder
      ? t.some((n, k) => nameIs(a.at(-1), n) && (k === 0 || nameIs(a.at(-2), t[k - 1])))
      : t.length >= 2 && nameIs(a.at(-2), t.at(-2)) && nameIs(a.at(-1), t.at(-1)),
  );
}

/** One name of a glob as a regular expression: `*`, `?`, `[...]` and `{a,b}`. */
function nameRegex(glob) {
  let re = '';
  for (let k = 0; k < glob.length; k++) {
    const c = glob[k];
    const close = c === '[' ? glob.indexOf(']', k + 2) : c === '{' ? glob.indexOf('}', k + 1) : -1;
    if (c === '*') re += '.*';
    else if (c === '?') re += '.';
    else if (c === '[' && close > k) {
      re += `[${glob.slice(k + 1, close).replace(/^!/, '^').replace(/\\/g, '\\\\')}]`;
      k = close;
    } else if (c === '{' && close > k) {
      re += `(?:${glob.slice(k + 1, close).split(',').map((s) => s.replace(/[.+^$()|\\]/g, '\\$&').replace(/\*/g, '.*')).join('|')})`;
      k = close;
    } else re += c.replace(/[.+^$()|\\[\]{}]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

/** Whether glob names `g` match the names `f`; with `below`, also a folder above them, which a recursive read reads whole. */
function globMatches(g, f, below, i = 0, j = 0) {
  if (i === g.length) return j === f.length || below;
  if (g[i] === '**') return globMatches(g, f, below, i + 1, j) || (j < f.length && globMatches(g, f, below, i, j + 1));
  return j < f.length && (/[*?]/.test(f[j]) || nameRegex(g[i]).test(f[j])) && globMatches(g, f, below, i + 1, j + 1);
}

const listNames = (names) => {
  try {
    return readdirSync(names.join('/') || '/', { withFileTypes: true });
  } catch {
    return [];
  }
};

/** The files an area holds now, as names, its own wildcards read from the disk; null when there are too many to list. */
function filesIn(area, ctx) {
  const fold = (n) => (nocaseOf(ctx) ? n.toLowerCase() : n);
  let paths = [[]];
  for (const name of area.names) {
    paths = /[*?]/.test(name) ? paths.flatMap((p) => listNames(p).filter((e) => nameIs(name, fold(e.name))).map((e) => [...p, fold(e.name)])) : paths.map((p) => [...p, name]);
  }
  if (!area.folder) return paths;
  const files = [];
  const walk = (p, depth) => {
    for (const e of listNames(p)) {
      if (files.length > 400) return;
      if (e.isDirectory()) {
        if (depth < 6) walk([...p, fold(e.name)], depth + 1);
      } else {
        files.push([...p, fold(e.name)]);
      }
    }
  };
  for (const p of paths) walk(p, 0);
  return files.length > 400 ? null : files;
}

/** Whether a path holding wildcards could name a closed file, or with `below` a folder above one. */
function globCloses(path, areas, ctx, below) {
  const g = namesOf(path, ctx);
  const first = g.findIndex((n) => /[*?[{]/.test(n));
  const fixed = first === -1 ? g : g.slice(0, first);
  return areas.some((area) => {
    if (insideArea(fixed, area)) return true;
    if (!aboveArea(fixed, area)) return false;
    const files = filesIn(area, ctx);
    if (files === null) return true; // too many to tell apart: a glob that reaches this far may read them
    return files.some((f) => globMatches(g, f, below)) || (below && globMatches(g, area.names, true));
  });
}

/** Commands that read a whole folder below the one they are given. */
function readsBelow(prog, args, dialect) {
  if (dialect === 'powershell') return ['copy-item', 'cpi', 'copy', 'cp'].includes(prog) && args.some((a) => /^-r(?:e(?:c(?:u(?:r(?:s(?:e)?)?)?)?)?)?(?::\$true)?$/i.test(a));
  const o = scan(args, { short: 'efmABCd', long: ['--regexp', '--file', '--max-count', '--directories'] });
  switch (prog) {
    case 'grep':
    case 'egrep':
    case 'fgrep':
    case 'zgrep':
      return o.shorts.has('r') || o.shorts.has('R') || has(o, '--recursive', '--dereference-recursive') || /^recurse$/.test(optionValue(args, 'd', '--directories') ?? '');
    case 'rg':
    case 'ag':
    case 'ack':
    case 'ugrep':
    case 'rsync':
      return true;
    case 'find':
      return args.some((a) => /^-(?:exec|execdir|ok|okdir|fprint0?|fprintf|fls)$/.test(a));
    case 'cp':
    case 'scp':
      return o.shorts.has('r') || o.shorts.has('R') || o.shorts.has('a') || has(o, '--recursive', '--archive');
    case 'tar':
      return /^[A-Za-z]*[cru]/.test(args[0] ?? '') || args.some((a) => /^-[A-Za-z]*[cru]/.test(a) || ['--create', '--append', '--update'].some((l) => isPrefix(a, l)));
    case 'zip':
      return args.some((a) => /^-[A-Za-z]*r/.test(a));
    case '7z':
    case '7za':
      return args[0] === 'a';
    default:
      return false;
  }
}

/** Commands that list a folder's files whole, so a command they feed through a pipe reads what they name. */
function listsBelow(prog, args, dialect) {
  if (prog === 'find' || prog === 'tree') return true;
  if (dialect === 'powershell') return ['get-childitem', 'gci', 'ls', 'dir'].includes(prog) && args.some((a) => /^-r(?:e(?:c(?:u(?:r(?:s(?:e)?)?)?)?)?)?$/i.test(a));
  return (prog === 'ls' && args.some((a) => /^-[A-Za-z]*R/.test(a))) || (prog === 'dir' && args.some((a) => /^\/s$/i.test(a)));
}
const ITEM_READERS = new Set(['get-content', 'gc', 'cat', 'type', 'select-string', 'sls', 'foreach-object', '%', 'foreach', 'copy-item', 'cpi', 'copy', 'cp', 'import-csv', 'ipcsv']);

/** Programs that run code handed to them as an argument or on standard input, in a language the guard doesn't read. */
const INTERPRETERS = new Set(['python', 'python3', 'py', 'node', 'deno', 'bun', 'ruby', 'perl', 'php', 'lua', 'osascript', 'jshell']);
/** Commands that only print the words they are given. */
const PRINTS_ONLY = new Set(['echo', 'printf', 'write-host', 'write-output', 'basename', 'dirname']);

/**
 * What reading a command's words calls for: a word that names a closed file or a folder below one, a
 * glob that could match one, a folder above one handed to a command that reads all below it, or a path
 * whose start a variable hides and whose end names one. In a payload of another language, which the
 * guard doesn't parse, every piece that looks like a path is checked the same way.
 */
function closedReads(prog, args, words, cmd, dialect, ctx, scope, viaItems) {
  const areas = closedAreas(ctx);
  const found = [];
  const recursive = readsBelow(prog, args, dialect);
  const lists = listsBelow(prog, args, dialect);
  const check = (word, payload) => {
    const p = pathOf(word, scope, ctx, dialect);
    if (!p) return;
    if (p.open || payload) {
      // a payload's own folder and variables are its language's, so where its path starts can't be known either
      if (!p.open && closedWhere(p.abs, areas, ctx) === 'inside') found.push(CLOSED);
      else if (tailCloses(p.open ? p.tail : word.split(/[\\/]+/).filter(Boolean), areas, ctx)) found.push(CLOSED_TAIL);
      return;
    }
    if (p.glob) {
      if (globCloses(p.abs, areas, ctx, recursive || lists)) found.push(recursive || lists ? CLOSED_BELOW : CLOSED);
      return;
    }
    const where = closedWhere(p.abs, areas, ctx);
    if (where === 'inside') found.push(CLOSED);
    else if (where === 'above' && recursive) found.push(CLOSED_BELOW);
    if (where && lists) cmd.listsClosed = true;
  };
  if (!PRINTS_ONLY.has(prog)) for (const w of words) check(w, false);
  if (INTERPRETERS.has(prog)) {
    const stdin = stdinOf(cmd, dialect);
    for (const code of [...args, stdin?.text ?? '']) for (const piece of code.split(/[\s'"`;,()[\]{}+=<>|&]+/)) if (/[\\/]/.test(piece)) check(piece, true);
  }
  if (cmd.upstream?.listsClosed && (viaItems || (dialect === 'powershell' && ITEM_READERS.has(prog)))) found.push(CLOSED_BELOW);
  return found;
}

/** What Read, Grep and Glob call for: a closed file read, or a search that would read or list one. */
export function decideRead(tool, input, given = {}) {
  const ctx = contextOf(given);
  const areas = closedAreas(ctx);
  const at = (p) => (isAbsolute(p) ? resolve(p) : resolve(ctx.cwd, p));
  if (tool === 'Read') {
    if (typeof input?.file_path !== 'string') throw new Error('the Read call carries no file to read');
    return closedWhere(at(input.file_path), areas, ctx) === 'inside' ? CLOSED : null;
  }
  const root = at(typeof input?.path === 'string' && input.path.trim() ? input.path : '.');
  const where = closedWhere(root, areas, ctx);
  if (where === 'inside') return CLOSED;
  if (tool === 'Glob') {
    const pattern = typeof input?.pattern === 'string' ? input.pattern : '*';
    return globCloses(isAbsolute(pattern) ? pattern : join(root, pattern), areas, ctx, false) ? CLOSED_BELOW : null;
  }
  if (where !== 'above') return null;
  const filter = typeof input?.glob === 'string' ? input.glob.trim() : '';
  if (!filter || filter.startsWith('!') || input?.type) return CLOSED_BELOW; // every file below, or a filter the guard doesn't read
  // ripgrep's glob: without a `/`, it matches a file's name at any depth; with one, its path from the search's folder
  const glob = filter.includes('/') ? join(root, filter) : join(root, '**', filter);
  return globCloses(glob, areas, ctx, false) ? CLOSED_BELOW : null;
}

// ---------------------------------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------------------------------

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
      if (eq === -1 && takes.long.some((l) => isPrefix(name, l))) i++;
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

/** Whether a scanned command has an option: a letter among its short ones, or a long one by any prefix. */
const has = (o, ...names) => names.some((n) => (n.startsWith('--') ? [...o.longs].some((w) => isPrefix(w, n)) : o.shorts.has(n)));

/** The value of a short or long option, joined (`-tdir`, `--target=dir`) or as the next word. */
function optionValue(args, short, long) {
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') break;
    if (short && !a.startsWith('--') && new RegExp(`^-[A-Za-z]*${short}$`).test(a)) return args[i + 1] ?? null; // `-sSLo file`
    if (short && !a.startsWith('--') && new RegExp(`^-[A-Za-z]*${short}.`).test(a)) return a.slice(a.indexOf(short) + 1); // `-ofile`
    if (long && a.startsWith('--')) {
      const eq = a.indexOf('=');
      const name = eq === -1 ? a : a.slice(0, eq);
      if (isPrefix(name, long)) return eq === -1 ? args[i + 1] ?? null : a.slice(eq + 1);
    }
  }
  return null;
}

/** A wrapper's options skipped: `values` the letters that take a value, `optional` those whose value is the rest of their cluster. */
function skipOptions(args, { values = '', optional = '', long = [], assignments = false } = {}) {
  let i = 0;
  while (i < args.length) {
    const a = args[i];
    if (a === '--') return args.slice(i + 1);
    if (assignments && /^[A-Za-z_]\w*=/.test(a)) {
      i++;
      continue;
    }
    if (!a.startsWith('-') || a === '-') break;
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      i += eq === -1 && long.some((l) => isPrefix(a, l)) ? 2 : 1;
      continue;
    }
    let width = 1;
    for (let k = 1; k < a.length; k++) {
      if (values.includes(a[k])) {
        if (k === a.length - 1) width = 2;
        break;
      }
      if (optional.includes(a[k])) break;
    }
    i += width;
  }
  return args.slice(i);
}

// ---------------------------------------------------------------------------------------------------
// Commands that run the command after their own options
// ---------------------------------------------------------------------------------------------------

/** `env`: its assignments and options, and `-S`, whose string is split into the words that follow. */
function envWrapper(args) {
  const words = [...args];
  let i = 0;
  while (i < words.length) {
    const a = words[i];
    if (a === '--') {
      i++;
      break;
    }
    if (/^[A-Za-z_]\w*=/.test(a)) {
      i++;
      continue;
    }
    if (!a.startsWith('-') || a === '-') break;
    let split = null;
    let width = 1;
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      const name = eq === -1 ? a : a.slice(0, eq);
      if (isPrefix(name, '--split-string')) {
        split = eq === -1 ? words[i + 1] ?? '' : a.slice(eq + 1);
        width = eq === -1 ? 2 : 1;
      } else if (eq === -1 && ['--unset', '--chdir'].some((l) => isPrefix(name, l))) {
        width = 2;
      }
    } else {
      for (let k = 1; k < a.length; k++) {
        if (a[k] === 'S') {
          split = k === a.length - 1 ? words[i + 1] ?? '' : a.slice(k + 1);
          width = k === a.length - 1 ? 2 : 1;
          break;
        }
        if ('uC'.includes(a[k])) {
          if (k === a.length - 1) width = 2;
          break;
        }
      }
    }
    if (split !== null) {
      words.splice(i, width, ...(parse(split).commands[0]?.words ?? []));
      continue; // the split words are env's own again, options and all
    }
    i += width;
  }
  return { words: words.slice(i) };
}

/** `su -c` and `runuser -c` hand a script to a shell; without one they start a shell to type into. */
function suWrapper(args) {
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--command=')) return { script: a.slice(10) };
    if (isPrefix(a, '--command') || /^-[A-Za-z]*c$/.test(a)) return { script: args[i + 1] ?? '' };
  }
  return { words: [] };
}

/** `runuser -u <user> [--] <command>` runs the command itself; with `-c`, or with no `-u`, it is `su`. */
function runuserWrapper(args) {
  const shell = suWrapper(args);
  if (shell.script !== undefined || !args.some((a) => /^-[A-Za-z]*u/.test(a) || isPrefix(a, '--user'))) return shell;
  return { words: skipOptions(args, { values: 'ugGsw', long: ['--user', '--group', '--supp-group', '--shell', '--whitelist-environment'] }) };
}

/** `flock [options] <file> <command>`, or `flock [options] <file> -c <script>`. */
function flockWrapper(args) {
  const after = skipOptions(args, { values: 'wE', long: ['--timeout', '--conflict-exit-code'] }).slice(1);
  if (after[0] === '-c' || isPrefix(after[0] ?? '', '--command')) return { script: after[1] ?? '' };
  return { words: after };
}

/** `watch`: its words joined and run by `sh -c`, unless `-x` runs them as they are. */
function watchWrapper(args) {
  const rest = skipOptions(args, { values: 'n', long: ['--interval'] });
  const direct = args.slice(0, args.length - rest.length).some((a) => isPrefix(a, '--exec') || /^-[A-Za-z]*x/.test(a));
  return direct ? { words: rest } : { script: rest.join(' ') };
}

/** A package named with its version, `rimraf@5` or `@scope/name@1.2`, by its name alone. */
const unversioned = (words) => (words.length ? [words[0].replace(/^(@?[^@]+)@[^/]*$/, '$1').replace(/==.*$/, ''), ...words.slice(1)] : words);

/** `npx <package> <args>`, or `npx -c <script>`. */
function npxWrapper(args) {
  for (let i = 0; i < args.length; i++) if (args[i] === '-c' || isPrefix(args[i], '--call')) return { script: args[i + 1] ?? '' };
  return { words: unversioned(skipOptions(args, { values: 'p', long: ['--package'] })) };
}

/** A package manager's own runner: `pnpm exec`, `pnpm dlx`, `yarn dlx`, `npm exec --`, `bun x`, `uv run`; anything else runs no command of yours. */
const runner = (subs, values = '', long = []) => (args) => (subs.includes(args[0]) ? { words: unversioned(skipOptions(args.slice(1), { values, long })) } : null);

/** `wsl [options] <command>`: the command line goes to the distribution's shell, unless `-e` runs it as it is. */
function wslWrapper(args) {
  const rest = skipOptions(args, { values: 'du', long: ['--distribution', '--user', '--cd', '--shell-type'] });
  const direct = args.slice(0, args.length - rest.length).some((a) => a === '-e' || isPrefix(a, '--exec'));
  return direct ? { words: rest } : { script: rest.join(' ') };
}

/** PowerShell's `Start-Process [-FilePath] <program> [[-ArgumentList] <args>]`. */
function startProcessWrapper(args) {
  let file = null;
  let list = null;
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const m = /^-([A-Za-z]+)(?::(.*))?$/.exec(args[i]);
    if (!m) {
      positional.push(args[i]);
      continue;
    }
    const name = m[1].toLowerCase();
    const value = () => m[2] ?? args[++i] ?? '';
    if (isPrefix(name, 'filepath', 2) || name === 'path') file = value();
    else if (isPrefix(name, 'argumentlist', 1) || name === 'args') list = value();
    else if (!['passthru', 'wait', 'nonewwindow', 'usenewenvironment', 'loaduserprofile'].some((s) => isPrefix(name, s, 2))) value();
  }
  file ??= positional.shift() ?? null;
  list ??= positional.join(' ');
  if (/\(…\)/.test(`${file} ${list}`)) return { limit: 'the program or the arguments Start-Process gets, built by an expression' };
  return { words: file ? [file, ...String(list).split(/[\s,]+/).filter(Boolean)] : [] };
}

const WRAPPERS = {
  sudo: (a) => ({ words: skipOptions(a, { values: 'ugphCDrtUTR', long: ['--user', '--group', '--host', '--prompt', '--close-from', '--chdir', '--role', '--type', '--other-user', '--command-timeout', '--chroot'] }) }),
  doas: (a) => ({ words: skipOptions(a, { values: 'uC' }) }),
  env: envWrapper,
  command: (a) => ({ words: skipOptions(a) }),
  builtin: (a) => ({ words: a }),
  exec: (a) => ({ words: skipOptions(a, { values: 'a' }) }),
  nohup: (a) => ({ words: skipOptions(a) }),
  setsid: (a) => ({ words: skipOptions(a) }),
  unbuffer: (a) => ({ words: skipOptions(a) }),
  caffeinate: (a) => ({ words: skipOptions(a, { values: 'tw' }) }),
  time: (a) => ({ words: skipOptions(a, { values: 'fo', long: ['--format', '--output'] }) }),
  nice: (a) => ({ words: skipOptions(a, { values: 'n', long: ['--adjustment'] }) }),
  ionice: (a) => ({ words: skipOptions(a, { values: 'cnpPu', long: ['--class', '--classdata', '--pid', '--pgid', '--uid'] }) }),
  timeout: (a) => ({ words: skipOptions(a, { values: 'sk', long: ['--signal', '--kill-after'] }).slice(1) }), // and the duration
  stdbuf: (a) => ({ words: skipOptions(a, { values: 'ioe', long: ['--input', '--output', '--error'] }) }),
  xargs: (a) => ({ words: skipOptions(a, { values: 'nIdaELPs', optional: 'iel', long: ['--max-args', '--replace', '--delimiter', '--arg-file', '--eof', '--max-lines', '--max-procs', '--max-chars', '--process-slot-var'] }) }),
  busybox: (a) => ({ words: a }),
  su: suWrapper,
  runuser: runuserWrapper,
  flock: flockWrapper,
  watch: watchWrapper,
  npx: npxWrapper,
  pnpx: npxWrapper,
  bunx: npxWrapper,
  uvx: npxWrapper,
  pnpm: runner(['exec', 'dlx', 'x']),
  yarn: runner(['exec', 'dlx']),
  npm: runner(['exec', 'x'], 'p', ['--package']),
  bun: runner(['x']),
  uv: runner(['run'], '', ['--with', '--python', '--project', '--directory', '--env-file', '--package', '--extra', '--group', '--index']),
  'cross-env': (a) => ({ words: skipOptions(a, { assignments: true }) }),
  'cross-env-shell': (a) => ({ script: a.filter((w) => !/^[A-Za-z_]\w*=/.test(w)).join(' ') }),
  shx: (a) => ({ words: skipOptions(a) }),
  coproc: (a) => ({ words: a }),
  wsl: wslWrapper,
};
const PS_WRAPPERS = { 'start-process': startProcessWrapper, saps: startProcessWrapper, start: startProcessWrapper };
const wrapperOf = (prog, dialect) => (Object.hasOwn(WRAPPERS, prog) ? WRAPPERS[prog] : dialect === 'powershell' && Object.hasOwn(PS_WRAPPERS, prog) ? PS_WRAPPERS[prog] : null);

// ---------------------------------------------------------------------------------------------------
// Shells, and the scripts they are handed
// ---------------------------------------------------------------------------------------------------

const SH = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh', 'ash', 'mksh', 'fish']);
const PWSH = new Set(['pwsh', 'powershell']);

/**
 * What a bash-like shell runs: `{ script }` handed by `-c` (in a cluster too, past the values `-o` and `-O`
 * take, as bash reads `-oc pipefail "..."`), `{ file }`, or `{ stdin }`.
 */
function shInvocation(args) {
  let script = false;
  let stdin = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--' || a === '-') {
      const operand = args[i + 1];
      return script ? { script: operand ?? '' } : operand === undefined || stdin ? { stdin: true } : { file: operand };
    }
    if (/^[-+][A-Za-z]+$/.test(a)) {
      for (const ch of a.slice(1)) {
        if (ch === 'c') script = true;
        else if (ch === 's') stdin = true;
        else if (ch === 'o' || ch === 'O') i++; // the option's name
      }
      continue;
    }
    if (a === '--rcfile' || a === '--init-file') {
      i++;
      continue;
    }
    if (a.startsWith('--')) continue;
    if (script) return { script: a };
    return stdin ? { stdin: true } : { file: a };
  }
  return script ? { script: '' } : { stdin: true };
}

/** What PowerShell runs: `-Command` (by any prefix, `-` for standard input), `-EncodedCommand`, `-File`, or a script given bare. */
function pwshInvocation(args) {
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (/^-(?:c|co|com|comm|comma|comman|command)$/i.test(a)) {
      const rest = args.slice(i + 1);
      return rest.length === 1 && rest[0] === '-' ? { stdin: true } : { script: rest.join(' ') };
    }
    if (/^-(?:e|ec|en|enc|enco|encod|encode|encoded|encodedc|encodedco|encodedcom|encodedcomm|encodedcomma|encodedcomman|encodedcommand)$/i.test(a)) {
      return { script: Buffer.from(args[i + 1] ?? '', 'base64').toString('utf16le') };
    }
    if (/^-(?:f|fi|fil|file)$/i.test(a)) return args[i + 1] === '-' ? { stdin: true } : { file: args[i + 1] };
    if (/^-(?:ex|ep|exe|exec|execu|execut|executi|executio|execution|executionp|executionpo|executionpol|executionpoli|executionpolic|executionpolicy|w|wi|win|windowstyle|wd|workingdirectory|config|configurationname|o|of|outputformat|if|inputformat|settingsfile|custompipename|v|version)$/i.test(a)) {
      i++;
      continue;
    }
    if (a === '-') return { stdin: true };
    if (a.startsWith('-')) continue;
    return /\.ps1$/i.test(a) ? { file: a } : { script: args.slice(i).join(' ') };
  }
  return { stdin: true };
}

/** What `cmd` runs: the script after `/c`, `/k` or `/r` (`//c` from Git Bash, which rewrites a lone `/c`), else what its standard input brings. */
function cmdInvocation(args) {
  const at = args.findIndex((a) => /^\/\/?[ckr]$/i.test(a));
  return at === -1 ? { stdin: true } : { script: args.slice(at + 1).join(' ') };
}

/** The escapes `printf` and `echo -e` turn into characters: `\n`, `\t`, `\\`, octal `\055` and hex `\x2d`. */
const printEscapes = (s) =>
  s.replace(/\\(?:x([0-9a-fA-F]{1,2})|0?([0-7]{1,3})|(.))/g, (m, hex, oct, c) =>
    hex ? String.fromCharCode(parseInt(hex, 16)) : oct ? String.fromCharCode(parseInt(oct, 8)) : { n: '\n', t: '\t', r: '\r', '\\': '\\' }[c] ?? m,
  );

/** What a process substitution's commands print, where the guard can know it; null otherwise. */
function procOutput(cmd, dialect) {
  if (cmd.procs.length !== 1) return null;
  return outputOf(cmd.procs[0].at(-1), dialect);
}

/** What a command's own output is, where the guard can know it without running anything; null otherwise. */
function outputOf(up, dialect) {
  const ps = dialect === 'powershell';
  if (!up?.words?.length) return null;
  if (ps && up.words.length === 1 && up.literals.length === 1) return up.literals[0];
  if (ps && up.words.length === 1 && up.quoted[0] && up.sep !== '&') return up.words[0]; // a string, not a program
  const prog = programName(up.words[0]);
  const args = up.words.slice(1);
  if (prog === 'echo' || (ps && (prog === 'write-output' || prog === 'write'))) {
    let k = 0;
    let escapes = false;
    if (!ps) {
      for (; k < args.length && /^-[neE]+$/.test(args[k]); k++) escapes = /e[^E]*$/.test(args[k]);
    }
    const text = args.slice(k).join(ps ? '\n' : ' ');
    return escapes ? printEscapes(text) : text;
  }
  if (!ps && prog === 'printf') {
    const rest = args[0] === '--' ? args.slice(1) : args;
    const [format = '', ...values] = rest;
    let n = 0;
    return printEscapes(format.replace(/%[-+ #0-9.]*[a-zA-Z%]/g, (m) => (m === '%%' ? '%' : m.endsWith('b') ? printEscapes(values[n++] ?? '') : values[n++] ?? '')));
  }
  if (prog === 'cat' && !args.length) return stdinOf(up, dialect)?.text ?? null;
  return null;
}

/** A command's standard input: `{ text }`, `{ why }` where it comes from somewhere the guard can't read, or null for none or a file. */
function stdinOf(cmd, dialect) {
  for (const r of [...cmd.redirects].reverse()) {
    if (r.fd !== null && r.fd !== '0') continue;
    if (r.op === '<<') return { text: r.doc.body };
    if (r.op === '<<<') return { text: r.target ?? '' };
    if ((r.op === '<' || r.op === '<>') && /^[<>]\(…\)$/.test(r.target ?? '')) {
      const text = procOutput(cmd, dialect); // `bash < <(echo ...)`: what the process substitution prints
      return text === null ? { why: "a script read from a process substitution whose output it can't know" } : { text };
    }
    if (r.op === '<' || r.op === '<>') return null; // a script file, beyond the guard as `bash script.sh` is
  }
  if (!cmd.upstream) return null;
  if (cmd.upstream === PIPED_GROUP) return { why: 'a script piped into a shell from a group of commands' };
  const text = outputOf(cmd.upstream, dialect);
  return text === null ? { why: "a script piped into a shell from a command whose output it can't know" } : { text };
}

/** The script a shell reads from its standard input, judged as commands; at the guard's limit, an ask. */
function fromStdin(cmd, lineDialect, shellDialect, ctx, depth, scope) {
  const input = stdinOf(cmd, lineDialect);
  if (!input) return [];
  if (input.why) return [atLimit(input.why)];
  return judge(input.text, shellDialect, ctx, depth + 1, inner(scope));
}

/** The script a shell runs from a process substitution, `bash <(echo ...)`, judged as commands; from a download, an ask. */
function fromProc(cmd, lineDialect, shellDialect, ctx, depth, scope) {
  const text = procOutput(cmd, lineDialect);
  if (text === null) return [atLimit("a script run from a process substitution whose output it can't know")];
  return judge(text, shellDialect, ctx, depth + 1, inner(scope));
}

const inner = (scope) => ({ cwd: scope.cwd, vars: { ...scope.vars }, fresh: new Set(scope.fresh) });

// ---------------------------------------------------------------------------------------------------
// git, gh
// ---------------------------------------------------------------------------------------------------

const GIT_GLOBAL_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--config-env', '--super-prefix', '--attr-source']);
const COMMIT_VALUES = { short: 'mFCct', long: ['--message', '--file', '--reuse-message', '--reedit-message', '--fixup', '--squash', '--author', '--date', '--template', '--trailer', '--cleanup'] };
/** The subcommands besides commit and push whose `--no-verify` skips a hook. */
const HOOKED = new Set(['merge', 'rebase', 'am', 'pull']);

/**
 * Whether a pathspec names the whole tree, so restoring it throws away every uncommitted change: `.`, `./.`,
 * `*`, `:/`, `:(top)`, or the checkout's own folder by its path. Null where a variable hides it.
 */
function wholeTree(p, scope, ctx, dialect, root) {
  const { text, open } = expand(p, scope, ctx, dialect);
  if (open) return null;
  let s = text.replace(/\\/g, '/');
  s = s.replace(/^:(?:\/|\([^)]*\))/, '');
  s = s.replace(/^(?:\.\/)+/, '').replace(/(?:\/\.)+\/?$|\/+$/, '');
  if (s === '' || s === '.' || s === '*') return true;
  if (!root) return false;
  const native = nativePath(s, ctx);
  const key = (x) => (nocaseOf(ctx) ? resolve(x).toLowerCase() : resolve(x));
  return isAbsolute(native) && key(native) === key(root);
}

/** A checkout's or a restore's pathspecs: denied when one names the whole tree, asked when a variable hides one. */
function pathspecVerdict(operands, what, scope, ctx, dialect, dir) {
  const root = dir ? checkoutOf(dir) : null;
  const verdicts = operands.map((p) => wholeTree(p, scope, ctx, dialect, root));
  if (verdicts.includes(true)) return [denied(`${what}, which throws away every uncommitted change`)];
  return verdicts.includes(null) ? [atLimit('which files it restores, named by a variable or a substitution')] : [];
}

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

const readText = (file) => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};

/** A checkout's branch and its base branches, from its own files: HEAD, the facts, the remote's HEAD. Null when unreadable. */
function branchesOf(dir) {
  const root = dir ? checkoutOf(dir) : null;
  if (!root) return null;
  let gitDir = join(root, '.git');
  const pointer = /^gitdir:\s*(.+)$/m.exec(readText(gitDir) ?? '');
  if (pointer) gitDir = resolve(root, pointer[1].trim());
  const head = /^ref:\s*refs\/heads\/(.+)$/m.exec(readText(join(gitDir, 'HEAD')) ?? '');
  const common = resolve(gitDir, (readText(join(gitDir, 'commondir')) ?? '.').trim());
  let base = null;
  try {
    base = readProjectFacts(root).facts.base_branch;
  } catch {
    // no facts, or facts the reader refuses: the remote's HEAD then
  }
  base ??= /^ref:\s*refs\/remotes\/[^/]+\/(.+)$/m.exec(readText(join(common, 'refs', 'remotes', 'origin', 'HEAD')) ?? '')?.[1]?.trim() ?? null;
  return { branch: head?.[1]?.trim() ?? null, bases: new Set(base ? [base] : ['main', 'master']) };
}

/** A push whose refspec lands on the base branch: denied from another branch or deleting it, asked from the base itself. */
function ontoBase(o, dir) {
  const refspecs = o.operands.slice(1);
  if (!refspecs.length) return [];
  const where = branchesOf(dir);
  const bases = where?.bases ?? new Set(['main', 'master']);
  const deleting = o.shorts.has('d') || has(o, '--delete');
  const found = [];
  for (const raw of refspecs) {
    const spec = raw.replace(/^\+/, '');
    const colon = spec.indexOf(':');
    let src = deleting ? '' : colon === -1 ? spec : spec.slice(0, colon);
    let dst = (deleting || colon === -1 ? spec : spec.slice(colon + 1)).replace(/^(?:refs\/)?heads\//, ''); // git reads `heads/main` as `refs/heads/main`
    if (dst === 'HEAD' || dst === '@') dst = where?.branch ?? dst;
    if (!bases.has(dst)) continue;
    if (src === '') {
      found.push(denied('a push that deletes the base branch on the remote'));
      continue;
    }
    src = src === 'HEAD' || src === '@' ? where?.branch ?? null : src.replace(/^(?:refs\/)?heads\//, '');
    if (src === null) found.push(atLimit('which branch HEAD is, for a push onto the base branch'));
    else if (!bases.has(src)) found.push(ONTO_BASE);
  }
  return found;
}

function gitRules(args, scope, ctx, dialect, depth) {
  let i = 0;
  let dir = scope.cwd;
  const configs = []; // `-c key=value`, each as [key in lower case, value]
  while (i < args.length && args[i].startsWith('-')) {
    if (args[i] === '-C') dir = folderFrom({ ...scope, cwd: dir }, args[i + 1] ?? '.', ctx, dialect);
    if (args[i] === '-c') {
      const m = /^([^=]+)=?(.*)$/s.exec(args[i + 1] ?? '');
      if (m) configs.push([m[1].toLowerCase(), m[2]]);
    }
    i += GIT_GLOBAL_VALUE.has(args[i]) ? 2 : 1;
  }
  const sub = args[i];
  const rest = args.slice(i + 1);
  const config = (key) => configs.filter(([k]) => (typeof key === 'string' ? k === key : key.test(k))).map(([, v]) => v);
  const on = (key) => config(key).some((v) => /^(?:true|yes|on|1|)$/i.test(v));
  const found = [];
  // An alias the line defines runs as what it stands for: a git command, or with `!` a shell script.
  const alias = sub === undefined ? [] : config(`alias.${sub.toLowerCase()}`);
  if (alias.length) {
    if (depth > MAX_DEPTH) return [atLimit(`the command nests more than ${MAX_DEPTH} levels deep`)];
    const value = alias.at(-1);
    if (value.startsWith('!')) return judge(`${value.slice(1)} ${rest.join(' ')}`, 'bash', ctx, depth + 1, inner(scope));
    return gitRules([...args.slice(0, i), ...value.split(/\s+/).filter(Boolean), ...rest], scope, ctx, dialect, depth + 1);
  }
  if (config('core.hookspath').length && (sub === 'commit' || sub === 'push' || HOOKED.has(sub))) {
    found.push(denied(`git -c core.hooksPath=… ${sub}, which skips git's hooks as --no-verify does`));
  }
  if (sub === 'push') {
    const o = scan(rest, { short: 'o', long: ['--repo', '--push-option', '--receive-pack', '--exec'] });
    if (!(o.shorts.has('n') || has(o, '--dry-run'))) {
      if (o.shorts.has('f') || has(o, '--force', '--force-with-lease', '--force-if-includes') || o.operands.some((r) => r.startsWith('+'))) {
        found.push(denied('a force push, in any of its spellings'));
      }
      if (has(o, '--mirror') || on(/^remote\..+\.mirror$/)) found.push(denied('git push --mirror, which overwrites and deletes branches on the remote'));
      if (has(o, '--no-verify')) found.push(denied("git push --no-verify, which skips git's hooks"));
      found.push(...ontoBase(o, dir));
    }
    found.push(ASK_PUSH);
    return found;
  }
  if (sub === 'commit') {
    const o = scan(rest, COMMIT_VALUES, 'Su');
    if (o.shorts.has('n') || has(o, '--no-verify')) found.push(denied("git commit --no-verify (or -n), which skips git's hooks"));
    return found;
  }
  if (sub === 'reset') {
    if (has(scan(rest), '--hard')) found.push(denied('git reset --hard, which throws away uncommitted work'));
  } else if (sub === 'clean') {
    const o = scan(rest, { short: 'e', long: ['--exclude'] });
    const dry = o.shorts.has('n') || has(o, '--dry-run');
    const forced = o.shorts.has('f') || has(o, '--force') || config('clean.requireforce').some((v) => /^(?:false|no|off|0)$/i.test(v));
    if (forced && !dry) found.push(denied('git clean -f, which deletes untracked files for good'));
  } else if (sub === 'branch') {
    const o = scan(rest, { short: 'u', long: ['--set-upstream-to'] });
    const force = o.shorts.has('f') || has(o, '--force');
    if (o.shorts.has('D') || ((o.shorts.has('d') || has(o, '--delete')) && force)) {
      found.push(denied('git branch -D, which deletes a branch whether or not it was merged'));
    }
  } else if (sub === 'checkout') {
    const o = scan(rest, { short: 'bB', long: ['--orphan'] });
    if (o.shorts.has('f') || has(o, '--force')) found.push(denied('git checkout --force, which throws away uncommitted changes'));
    const dash = rest.indexOf('--');
    const paths = dash === -1 ? o.operands.filter((p) => /^[.:*]|[\\/]/.test(p)) : rest.slice(dash + 1); // without `--`, a bare name is a branch
    found.push(...pathspecVerdict(paths, 'git checkout .', scope, ctx, dialect, dir));
  } else if (sub === 'switch') {
    const o = scan(rest, { short: 'cC', long: ['--create', '--force-create', '--orphan'] });
    if (o.shorts.has('f') || has(o, '--force', '--discard-changes')) found.push(denied('git switch --discard-changes, which throws away uncommitted changes'));
  } else if (sub === 'restore') {
    const o = scan(rest, { short: 's', long: ['--source'] });
    const staged = o.shorts.has('S') || has(o, '--staged');
    const worktree = o.shorts.has('W') || has(o, '--worktree');
    if (worktree || !staged) found.push(...pathspecVerdict(o.operands, 'git restore .', scope, ctx, dialect, dir));
  } else if (sub === 'rm') {
    const o = scan(rest);
    const force = o.shorts.has('f') || has(o, '--force');
    if (force && (o.shorts.has('r') || o.shorts.has('R')) && !has(o, '--cached')) found.push(...treeTargets(o.operands, scope, ctx, dialect));
  } else if (sub === 'checkout-index') {
    const o = scan(rest);
    if ((o.shorts.has('a') || has(o, '--all')) && (o.shorts.has('f') || has(o, '--force'))) found.push(denied('git checkout-index --all --force, which overwrites every uncommitted change'));
  } else if (sub === 'read-tree') {
    const o = scan(rest);
    if (o.shorts.has('u') && has(o, '--reset')) found.push(denied('git read-tree -u --reset, which throws away uncommitted work'));
  } else if (sub === 'update-ref') {
    const o = scan(rest);
    const ref = o.operands[0] ?? '';
    if (o.shorts.has('d') && /^refs\/(?:stash$|heads\/)/.test(ref)) found.push(denied('git update-ref -d on a branch or the stash, which deletes it whatever it holds'));
  } else if (sub === 'stash') {
    if (rest[0] === 'clear') found.push(denied('git stash clear, which drops every stash for good'));
  } else if (sub === 'worktree') {
    if (rest[0] === 'remove') {
      const o = scan(rest.slice(1));
      if (o.shorts.has('f') || has(o, '--force')) found.push(denied('git worktree remove --force, which deletes a worktree and its uncommitted work'));
    }
  } else if (sub === 'submodule' && rest[0] === 'foreach') {
    const script = skipOptions(rest.slice(1)).join(' '); // each submodule runs this script in a shell
    found.push(...judge(script, 'bash', ctx, depth + 1, inner(scope)));
  } else if (sub === 'bisect' && rest[0] === 'run') {
    found.push(...judge(rest.slice(1).join(' '), 'bash', ctx, depth + 1, inner(scope)));
  }
  if (sub === 'rebase') {
    for (let k = 0; k < rest.length; k++) {
      const exec = rest[k] === '-x' || isPrefix(rest[k], '--exec') ? rest[k + 1] : /^--exec=/.test(rest[k]) ? rest[k].slice(7) : /^-x./.test(rest[k]) ? rest[k].slice(2) : null;
      if (exec !== null && exec !== undefined) found.push(...judge(exec, 'bash', ctx, depth + 1, inner(scope)));
    }
  }
  if (HOOKED.has(sub) && has(scan(rest, { short: 'msXx', long: ['--message', '--strategy', '--strategy-option', '--exec'] }), '--no-verify')) {
    found.push(denied(`git ${sub} --no-verify, which skips git's hooks`));
  }
  return found;
}

/** gh: a pull request merged, or the base branch deleted, force-moved or merged into through the API. */
function ghRules(args, scope) {
  const words = [];
  for (let k = 0; k < args.length; k++) {
    if (args[k] === '-R' || args[k] === '--repo') k++; // the repo a command acts on, before or after its subcommand
    else if (!args[k].startsWith('--repo=')) words.push(args[k]);
  }
  if (words[0] === 'pr' && words[1] === 'merge') return [ASK_MERGE];
  if (words[0] !== 'api') return [];
  if (words.some((a) => /(?:^|\/)pulls\/\d+\/merge(?:$|\?)/.test(a))) return [ASK_MERGE];
  const fields = {};
  let endpoint = null;
  let method = null;
  for (let k = 1; k < words.length; k++) {
    const a = words[k];
    if (a === '-X' || isPrefix(a, '--method')) method = words[++k];
    else if (/^-X./.test(a)) method = a.slice(2);
    else if (a === '-f' || a === '-F' || isPrefix(a, '--raw-field') || isPrefix(a, '--field')) {
      const m = /^([^=]+)=(.*)$/.exec(words[++k] ?? '');
      if (m) fields[m[1]] = m[2];
    } else if (/^-(?:H|q|t|p)$|^--(?:header|jq|template|preview|input|hostname|cache)$/.test(a)) k++;
    else if (!a.startsWith('-') && endpoint === null) endpoint = a;
  }
  method = (method ?? (Object.keys(fields).length ? 'POST' : 'GET')).toUpperCase();
  const bases = branchesOf(scope.cwd)?.bases ?? new Set(['main', 'master']);
  const ref = /(?:^|\/)git\/refs\/heads\/(.+?)(?:\?|$)/.exec(endpoint ?? '');
  if (ref && (method === 'DELETE' || (method !== 'GET' && /^(?:true|1)$/i.test(fields.force ?? '')))) {
    return bases.has(ref[1]) ? [denied('deleting or force-moving the base branch through the GitHub API')] : [ASK_PUSH];
  }
  if (/(?:^|\/)merges$/.test(endpoint ?? '') && method === 'POST' && bases.has(fields.base ?? '')) return [ONTO_BASE];
  return [];
}

// ---------------------------------------------------------------------------------------------------
// Deletes: recursion judged by its target
// ---------------------------------------------------------------------------------------------------

const REMOVE_ITEM = new Set(['remove-item', 'ri', 'rm', 'del', 'erase', 'rd', 'rmdir']);

/** A recursive delete's targets: each a throwaway folder named exactly, one file, or what mktemp made for this line; otherwise denied. */
function treeTargets(words, scope, ctx, dialect, { links = true, find = null, cmd = null } = {}) {
  if (!words.length) return [denied(TREE)]; // its targets come from somewhere the guard can't read
  for (const w of words) {
    if (find && w.includes('{}')) {
      const verdict = find();
      if (verdict.length) return verdict;
      continue;
    }
    if ((dialect === 'bash' && madeHere(w, scope, cmd)) || throwaway(w, ctx) || singleFile(w, scope, ctx, dialect, links)) continue;
    return [denied(TREE)];
  }
  return [];
}

/** Remove-Item's switches; every other parameter it takes has a value, `-ErrorAction SilentlyContinue` among them. */
const REMOVE_ITEM_SWITCHES = ['recurse', 'force', 'whatif', 'confirm', 'verbose', 'debug'];

/** PowerShell's Remove-Item: whether it recurses, whether it only says what it would do, its targets, and whether a variable splats more. */
function removeItemParams(args) {
  let recurse = false;
  let whatIf = false;
  let splat = false;
  const paths = [];
  for (let i = 0; i < args.length; i++) {
    if (/^@\w+$/.test(args[i])) {
      splat = true; // parameters splatted from a variable, which the guard can't see
      continue;
    }
    const m = /^-([A-Za-z]+)(?::(.*))?$/.exec(args[i]);
    if (!m) {
      paths.push(...args[i].split(',').filter(Boolean));
      continue;
    }
    const name = m[1].toLowerCase();
    const value = m[2] === '' ? args[++i] ?? '' : m[2]; // `-Recurse: $true`, with a space after the colon
    const flag = REMOVE_ITEM_SWITCHES.find((s) => isPrefix(name, s, 1));
    if (flag) {
      const on = value === undefined || /^\$true$/i.test(value);
      if (flag === 'recurse') recurse = on;
      if (flag === 'whatif') whatIf = on;
    } else if (isPrefix(name, 'path', 1) || isPrefix(name, 'literalpath', 1) || name === 'pspath' || name === 'lp') {
      paths.push(...String(value ?? args[++i] ?? '').split(',').filter(Boolean));
    } else if (value === undefined) {
      i++;
    }
  }
  return { recurse, whatIf, paths, splat };
}

/** Whether a pipe feeds Remove-Item only throwaway folders: `Get-ChildItem -Recurse -Filter node_modules`. */
function throwawayItems(up, ctx) {
  if (!up?.words?.length || !['get-childitem', 'gci', 'ls', 'dir'].includes(programName(up.words[0]))) return false;
  const filter = up.words.findIndex((w) => /^-f(?:i(?:l(?:t(?:e(?:r)?)?)?)?)?$/i.test(w));
  return filter > 0 && throwaway(up.words[filter + 1] ?? '', ctx);
}

const FIND_TESTS = /^-(?:name|iname|path|ipath|wholename|iwholename|regex|iregex|type|xtype|newer\w*|[acm]min|[acm]time|[acm]newer|size|empty|user|group|nouser|nogroup|perm|links|inum|samefile|lname|ilname|uid|gid|readable|writable|executable|fstype|used|prune|maxdepth|mindepth)$/;

/** `find`: `-delete`, and the command each `-exec`, `-execdir`, `-ok` or `-okdir` runs on a match. */
function findRules(args, cmd, dialect, ctx, depth, scope) {
  let k = 0;
  while (k < args.length && /^-(?:[HLP]|D|O\d*)$/.test(args[k])) k += args[k] === '-D' ? 2 : 1;
  const starts = [];
  while (k < args.length && !/^[-(!)]/.test(args[k])) starts.push(args[k++]);
  if (!starts.length) starts.push('.');
  const expr = args.slice(k);
  const filtered = expr.some((a) => FIND_TESTS.test(a));
  const verdict = () => (starts.every((s) => throwaway(s, ctx) || (dialect === 'bash' && madeHere(s, scope, cmd))) ? [] : filtered ? [atLimit(FIND_FILTERS)] : [denied(TREE)]);
  const found = expr.includes('-delete') ? verdict() : [];
  for (let e = 0; e < expr.length; e++) {
    if (!/^-(?:exec|execdir|ok|okdir)$/.test(expr[e])) continue;
    let end = e + 1;
    while (end < expr.length && expr[end] !== ';' && expr[end] !== '+') end++;
    found.push(...judgeWords(expr.slice(e + 1, end), { ...cmd, redirects: [], upstream: null }, dialect, ctx, depth + 1, scope, { find: verdict }));
    e = end;
  }
  return found;
}

function deleteRules(prog, args, cmd, dialect, ctx, depth, scope, opts) {
  const ps = dialect === 'powershell';
  if ((prog === 'rm' || prog === 'unlink') && !ps) {
    const o = scan(args);
    if (prog === 'rm' && (o.shorts.has('r') || o.shorts.has('R') || has(o, '--recursive'))) return treeTargets(o.operands, scope, ctx, dialect, { ...opts, cmd });
    return opts.find && o.operands.some((w) => w.includes('{}')) ? opts.find() : []; // `find ... -exec rm {} +` deletes what find picks
  }
  if (prog === 'rimraf') return treeTargets(args.filter((a) => !a.startsWith('-')), scope, ctx, dialect, { ...opts, cmd });
  if (prog === 'remove-item' || (ps && REMOVE_ITEM.has(prog))) {
    const p = removeItemParams(args);
    if (p.splat && !p.recurse) return [atLimit('the parameters Remove-Item gets, splatted from a variable')];
    if (!p.recurse || p.whatIf) return [];
    if (!p.paths.length && throwawayItems(cmd.upstream, ctx)) return [];
    return treeTargets(p.paths, scope, ctx, dialect, { ...opts, links: false });
  }
  if (['rd', 'rmdir', 'del', 'erase'].includes(prog) && args.some((a) => a.startsWith('/') && a.split('/').some((s) => /^s$/i.test(s)))) {
    return treeTargets(args.filter((a) => !a.startsWith('/')), scope, ctx, dialect, { ...opts, links: false });
  }
  if (prog === 'find') return findRules(args, cmd, dialect, ctx, depth, scope);
  return [];
}

// ---------------------------------------------------------------------------------------------------
// Writes through the shell
// ---------------------------------------------------------------------------------------------------

const NOWHERE = /^(?:\/dev\/(?:null|stdout|stderr|tty|fd\/\d+)|nul|\$null)$/i;
const WRITE_OPS = new Set(['>', '>>', '>|', '&>', '&>>', '<>']);

/** The files a command's redirections write. */
const redirectWrites = (cmd) => cmd.redirects.filter((r) => WRITE_OPS.has(r.op) && r.target && !NOWHERE.test(r.target)).map((r) => r.target);

/** A copy or a move: the destination, and each source's name inside it, for a destination that is a folder. */
function copyTargets(args) {
  const o = scan(args, { short: 'tS', long: ['--target-directory', '--suffix'] });
  const folder = optionValue(args, 't', '--target-directory');
  const dest = folder ?? o.operands.at(-1);
  if (!dest) return [];
  const sources = folder ? o.operands : o.operands.slice(0, -1);
  return [dest, ...sources.map((s) => `${dest}/${s.split(/[\\/]/).filter(Boolean).pop() ?? ''}`)];
}

/** PowerShell: the target a cmdlet names, by parameter (any unambiguous prefix) or at its place among the positional ones. */
function psTarget(args, params, place) {
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const m = /^-([A-Za-z]+)(?::(.*))?$/.exec(args[i]);
    if (!m) {
      positional.push(args[i]);
      continue;
    }
    const name = m[1].toLowerCase();
    if (params.some((p) => isPrefix(name, p, 1))) return [m[2] || args[i + 1] || ''];
    if (m[2] === undefined && !/^(?:force|append|nonewline|passthru|whatif|confirm|recurse|container|noclobber|asbytestream|usebasicparsing|verbose|debug)/.test(name)) i++;
  }
  return place < 0 || positional[place] === undefined ? [] : [positional[place]];
}

const PS_WRITERS = {
  'set-content': [['path', 'literalpath'], 0],
  sc: [['path', 'literalpath'], 0],
  'add-content': [['path', 'literalpath'], 0],
  ac: [['path', 'literalpath'], 0],
  'clear-content': [['path', 'literalpath'], 0],
  clc: [['path', 'literalpath'], 0],
  'out-file': [['filepath', 'literalpath'], 0],
  'new-item': [['path'], 0],
  ni: [['path'], 0],
  'tee-object': [['filepath', 'literalpath'], 0],
  tee: [['filepath', 'literalpath'], 0],
  'copy-item': [['destination'], 1],
  copy: [['destination'], 1],
  cpi: [['destination'], 1],
  cp: [['destination'], 1],
  'move-item': [['destination'], 1],
  move: [['destination'], 1],
  mi: [['destination'], 1],
  mv: [['destination'], 1],
  'remove-item': [['path', 'literalpath'], 0],
  ri: [['path', 'literalpath'], 0],
  rm: [['path', 'literalpath'], 0],
  del: [['path', 'literalpath'], 0],
  erase: [['path', 'literalpath'], 0],
};

/** A download's target: PowerShell's `-OutFile`, or curl's `-o` and wget's `-O`. */
const DOWNLOADERS = new Set(['invoke-webrequest', 'iwr', 'invoke-restmethod', 'irm', 'curl', 'wget']);

/** The files a command writes by its own arguments, as each program reads them. */
function writeTargets(prog, args, dialect) {
  if (dialect === 'powershell') {
    if (DOWNLOADERS.has(prog)) {
      return [...psTarget(args, ['outfile'], -1), optionValue(args, 'o', '--output'), optionValue(args, 'O', '--output-document')].filter(Boolean);
    }
    if (prog === 'rename-item' || prog === 'ren' || prog === 'rni') {
      const [from] = psTarget(args, ['path', 'literalpath'], 0);
      const [to] = psTarget(args, ['newname'], 1);
      return from && to ? [from, `${from.replace(/[^\\/]*$/, '')}${to}`] : [from].filter(Boolean);
    }
    if (!Object.hasOwn(PS_WRITERS, prog)) return writeTargets(prog, args, 'bash'); // a native program, as bash would run it
    const [params, place] = PS_WRITERS[prog];
    const moved = ['move-item', 'move', 'mi', 'mv'].includes(prog) ? psTarget(args, ['path', 'literalpath'], 0) : []; // a move changes its source too
    return [...psTarget(args, params, place), ...moved].flatMap((t) => t.split(',')).filter(Boolean);
  }
  switch (prog) {
    case 'tee':
    case 'rm':
    case 'unlink':
      return scan(args).operands;
    case 'truncate':
      return scan(args, { short: 'sr', long: ['--size', '--reference'] }).operands;
    case 'sed': {
      const o = scan(args, { short: 'efl', long: ['--expression', '--file', '--line-length'] }, 'i');
      if (!o.shorts.has('i') && !has(o, '--in-place')) return [];
      return o.shorts.has('e') || o.shorts.has('f') || has(o, '--expression', '--file') ? o.operands : o.operands.slice(1);
    }
    case 'perl':
      return args.some((a) => /^-[A-Za-z]*i/.test(a)) ? scan(args, { short: 'eEIMmx', long: [] }, 'i').operands : [];
    case 'cp':
    case 'install':
    case 'ln':
      return copyTargets(args);
    case 'mv': {
      // a move changes its sources too: moving a protected file away edits it as surely as writing it
      const o = scan(args, { short: 'tS', long: ['--target-directory', '--suffix'] });
      return [...copyTargets(args), ...(optionValue(args, 't', '--target-directory') ? o.operands : o.operands.slice(0, -1))];
    }
    case 'copy':
    case 'xcopy':
      return args.filter((a) => !a.startsWith('/')).slice(-1);
    case 'move':
      return args.filter((a) => !a.startsWith('/'));
    case 'dd':
      return args.filter((a) => a.startsWith('of=')).map((a) => a.slice(3));
    case 'curl':
      return [optionValue(args, 'o', '--output')].filter(Boolean);
    case 'wget':
      return [optionValue(args, 'O', '--output-document')].filter(Boolean);
    default:
      return [];
  }
}

/** What writing to `word` calls for: the same answer an edit tool's call would get. */
function writeAnswer(word, scope, ctx, dialect) {
  const p = pathOf(word, scope, ctx, dialect);
  if (!p) return [];
  // A target whose start a variable hides is beyond the guard, as a script's own writes are, unless its end names a closed file.
  if (p.open) return tailCloses(p.tail, closedAreas(ctx), ctx) ? [CLOSED_TAIL] : [];
  const answer = decideEditPath(p.abs, ctx);
  return answer ? [answer] : [];
}

/** What a redirection that reads a file calls for: a closed file is denied, as a word naming it is. */
function redirectReads(cmd, scope, ctx, dialect) {
  const found = [];
  for (const r of cmd.redirects) {
    if ((r.op !== '<' && r.op !== '<>') || !r.target) continue;
    const p = pathOf(r.target, scope, ctx, dialect);
    if (p && !p.open && closedWhere(p.abs, closedAreas(ctx), ctx) === 'inside') found.push(CLOSED);
    else if (p?.open && tailCloses(p.tail, closedAreas(ctx), ctx)) found.push(CLOSED_TAIL);
  }
  return found;
}

// ---------------------------------------------------------------------------------------------------
// Judging each command
// ---------------------------------------------------------------------------------------------------

const CHANGE_FOLDER = new Set(['cd', 'chdir', 'pushd', 'set-location', 'sl', 'push-location']);
const DECLARE = new Set(['export', 'declare', 'local', 'readonly', 'typeset']);
/** bash's reserved words: those a command follows (`then git push`), and those that start no command at all. */
const BEFORE_A_COMMAND = new Set(['if', 'then', 'else', 'elif', 'do', 'while', 'until', '!']);
const NO_COMMAND = new Set(['for', 'select', 'case', 'in', 'esac', 'fi', 'done', 'function', ';;']);

/** `NAME=value` into the scope: its value as far as the guard can know it, or nothing where it can't. */
function assign(scope, word, ctx, dialect, ps = false) {
  const eq = word.indexOf('=');
  const name = word.slice(0, eq).replace(/^\$/, '');
  const { text, open } = expand(word.slice(eq + 1), scope, ctx, dialect);
  const key = ps ? name.toLowerCase() : name;
  scope.vars[key] = open ? null : text;
  scope.fresh?.delete(key);
}

/** A bash word that sets a variable: `NAME=value`, and `NAME+=value` and `NAME[i]=value`, which change what it holds. */
const SETS = /^([A-Za-z_]\w*)(\[[^\]]*\])?(\+?)=/;

/** A name whose value the guard can no longer know. */
function forget(scope, name) {
  scope.vars[name] = null;
  scope.fresh?.delete(name);
}

/** The words that may name variables a command sets without `NAME=value`: `for NAME in`, `read NAME`, `unset NAME`, `printf -v NAME` and their kin. */
function rebound(words) {
  const [head, ...rest] = words;
  if (head === 'for' || head === 'select') return rest.slice(0, 1);
  if (head === 'printf') return rest.flatMap((w, k) => (w === '-v' ? [rest[k + 1]] : []));
  return ['read', 'unset', 'mapfile', 'readarray', 'getopts', 'let', 'local', 'declare', 'typeset'].includes(head) ? rest : [];
}

/**
 * Whether `word`, with the commands of its substitution, sets a name to what mktemp printed: `D=$(mktemp -d)`.
 * That is a path mktemp has just made, or reserved, under a name of its own, so whatever it holds the line put
 * there; or, where mktemp failed, nothing at all.
 */
function madeByMktemp(word, subs) {
  if (!/^[A-Za-z_]\w*=(?:\$\(…\)|`…`)$/.test(word) || subs?.length !== 1) return false;
  return ['mktemp', '/usr/bin/mktemp', '/bin/mktemp'].includes(subs[0].words[0]);
}

/**
 * Whether `word` is a name this line set to what mktemp made, whole and in quotes: `"$D"`. Never `"$D/x"` or
 * `$D` unquoted: an empty D, where mktemp failed, turns the one into `/x`, and bash splits the other.
 */
function madeHere(word, scope, cmd) {
  const m = /^\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*))$/.exec(word);
  if (!m || !scope.fresh?.has(m[1] ?? m[2]) || !cmd) return false;
  const at = cmd.words.flatMap((w, j) => (w === word ? [j] : []));
  return at.length > 0 && at.every((j) => cmd.bare?.[j] === false);
}

/** bash's brace expansion of an unquoted word, `--{hard,quiet}` into two, a few dozen words at most. */
function braces(word) {
  const m = /^(.*?)(?<!\$)\{([^{}]*,[^{}]*)\}(.*)$/s.exec(word);
  return m ? m[2].split(',').flatMap((alt) => braces(`${m[1]}${alt}${m[3]}`)).slice(0, 32) : [word];
}

/**
 * A command's words as its shell hands them to the program, as far as the guard can know them: braces
 * expanded, and a variable the line set put in, an unquoted one split into words (`G="git reset --hard"; $G`).
 * A word with a part it can't know stays as written.
 */
function expandWords(words, quoted, scope, ctx, dialect) {
  const out = [];
  words.forEach((w, k) => {
    for (const b of dialect === 'bash' && !quoted[k] ? braces(w) : [w]) {
      const e = /\$|%\w+%/.test(b) ? expand(b, scope, ctx, dialect) : null;
      if (!e || e.open) out.push(b);
      else if (!quoted[k] && dialect !== 'powershell' && /^\$\{?\w+\}?$/.test(b)) out.push(...e.text.split(/\s+/).filter(Boolean));
      else out.push(e.text);
    }
  });
  return out;
}

/** The words of one command, after its assignments and wrappers: what the command calls for. */
function judgeWords(words, cmd, dialect, ctx, depth, scope, opts = {}) {
  const found = [];
  let viaItems = false; // xargs runs its command on the names its input brings
  for (let n = 0; n < 16 && words.length; n++) {
    const wrapper = wrapperOf(programName(words[0]), dialect);
    const r = wrapper ? wrapper(words.slice(1)) : null;
    if (!r) break;
    if (r.limit) return [...found, atLimit(r.limit)];
    if (programName(words[0]) === 'xargs') viaItems = true;
    if (r.script !== undefined) return [...found, ...judge(r.script, 'bash', ctx, depth + 1, inner(scope))];
    words = r.words;
    while (words.length && /^[A-Za-z_]\w*=/.test(words[0])) words = words.slice(1); // `time GIT_TRACE=1 git ...`: an assignment, then the program
  }
  if (!words.length) return found;
  // A program in a folder a variable names (`$X/bin/git`) is still known by its name; one a variable names whole is not.
  const head = expand(words[0], scope, ctx, dialect);
  const known = head.open ? head.text.slice(head.text.lastIndexOf(UNKNOWN) + 1) : head.text;
  if (head.open && !/[\\/][^\\/]+$/.test(known)) return [atLimit('which program it runs, named by a variable or a substitution')];
  const prog = programName(known);
  const args = words.slice(1);
  found.push(...closedReads(prog, args, words, cmd, dialect, ctx, scope, viaItems));
  if (prog === 'claude' && args[0] === 'plugin' && /^(?:disable|uninstall|remove|rm)$/.test(args[1] ?? '') && args.slice(2).some((a) => /^xp(?:@|$)/i.test(a))) {
    found.push(OWN_REMOVAL);
  }
  if (CHANGE_FOLDER.has(prog)) {
    const named = args.findIndex((a) => /^-(?:path|literalpath)$/i.test(a));
    const to = folderFrom(scope, named >= 0 ? args[named + 1] : args.find((a) => a === '-' || !a.startsWith('-')), ctx, dialect);
    scope.cwd = cmd.grouped ? null : to; // a folder change inside `( )` ends with it, so after one the folder is unknown
    return found;
  }
  if (SH.has(prog) || PWSH.has(prog) || prog === 'cmd') {
    const inv = prog === 'cmd' ? cmdInvocation(args) : PWSH.has(prog) ? pwshInvocation(args) : shInvocation(args);
    const shellDialect = PWSH.has(prog) ? 'powershell' : prog === 'cmd' ? 'cmd' : 'bash';
    if (inv.script !== undefined) found.push(...judge(inv.script, shellDialect, ctx, depth + 1, inner(scope)));
    else if (inv.stdin || inv.file === '/dev/stdin') found.push(...fromStdin(cmd, dialect, shellDialect, ctx, depth, scope));
    else if (/^[<>]\(…\)$/.test(inv.file ?? '')) found.push(...fromProc(cmd, dialect, shellDialect, ctx, depth, scope));
    return found;
  }
  if ((prog === 'source' || prog === '.') && dialect === 'bash' && /^[<>]\(…\)$/.test(args[0] ?? '')) {
    return [...found, ...fromProc(cmd, dialect, 'bash', ctx, depth, scope)]; // `source <(curl ...)`
  }
  if (prog === 'trap' && dialect === 'bash') {
    const pick = (list) => list.find((a) => a !== '--' && !/^-[lp]$/.test(a));
    const action = pick(args);
    if (!action || action === '-') return found;
    // read now, with the variables as they stand, and again once the line is read, as written
    scope.traps?.push(cmd.words[0] === 'trap' ? pick(cmd.words.slice(1)) : action);
    return [...found, ...judge(action, 'bash', ctx, depth + 1, inner(scope))];
  }
  if (prog === 'eval' || prog === 'invoke-expression' || prog === 'iex') {
    const ps = prog !== 'eval';
    const parts = args.filter((a) => !ps || !/^-(?:c|co|com|comm|comma|comman|command)$/i.test(a)).map((a) => expand(a, scope, ctx, dialect));
    if (parts.some((p) => p.open)) return [...found, atLimit('a script built at run time, from a variable or a substitution')];
    if (parts.length) return [...found, ...judge(parts.map((p) => p.text).join(' '), ps ? 'powershell' : 'bash', ctx, depth + 1, scope)];
    return [...found, ...fromStdin(cmd, dialect, ps ? 'powershell' : 'bash', ctx, depth, scope)];
  }
  if (prog === 'git') found.push(...gitRules(args, scope, ctx, dialect, depth));
  else if (prog === 'gh') found.push(...ghRules(args, scope));
  found.push(...deleteRules(prog, args, cmd, dialect, ctx, depth, scope, opts));
  for (const target of writeTargets(prog, args, dialect)) found.push(...writeAnswer(target, scope, ctx, dialect));
  return found;
}

/** One command: its assignments, the files its redirections write, then its words. */
function judgeCommand(cmd, dialect, ctx, depth, scope) {
  const found = [];
  const ps = dialect === 'powershell';
  let words = cmd.words;
  let quoted = cmd.quoted;
  let subs = cmd.subs ?? [];
  const drop = (n) => {
    words = words.slice(n);
    quoted = quoted.slice(n);
    subs = subs.slice(n);
  };
  /** One bash assignment word into the scope; true where it set a name to what mktemp made. */
  const set = (word, sub) => {
    const [, name, index, plus] = SETS.exec(word);
    if (index || plus) forget(scope, name);
    else assign(scope, word, ctx, dialect);
    return !index && !plus && madeByMktemp(word, sub);
  };
  if (dialect === 'bash') {
    const made = new Map();
    while (words.length && (BEFORE_A_COMMAND.has(words[0]) || SETS.test(words[0]))) {
      if (!BEFORE_A_COMMAND.has(words[0])) made.set(SETS.exec(words[0])[1], set(words[0], subs[0]));
      drop(1);
    }
    // An assignment before a program sets the name for that program alone: only a line of assignments keeps one.
    if (!words.length) for (const [name, ok] of made) if (ok) scope.fresh?.add(name);
    for (const w of rebound(words)) {
      const name = /^[A-Za-z_]\w*/.exec(w ?? '')?.[0];
      if (name) forget(scope, name);
    }
    if (NO_COMMAND.has(words[0])) drop(words.length);
    if (DECLARE.has(words[0])) {
      words.slice(1).forEach((w, k) => {
        if (SETS.test(w) && set(w, subs[k + 1])) scope.fresh?.add(SETS.exec(w)[1]);
      });
      drop(words.length);
    }
  } else if (ps) {
    // `$x = 'a value'` sets a variable, and so does `$x='a value'`; `$x = git push -f`, `$x=git push -f` and
    // `$x =git push -f` run the command and keep its output
    const glued = /^\$([\w:]+)=(.*)$/s.exec(words[0] ?? '');
    if (/^\$[\w:]+$/.test(words[0] ?? '') && words[1]?.startsWith('=')) {
      if (words[1] === '=' && words.length === 3 && quoted[2]) {
        assign(scope, `${words[0]}=${words[2]}`, ctx, dialect, true);
        drop(words.length);
      } else if (words[1] === '=') {
        drop(2);
      } else {
        words = [words[1].slice(1), ...words.slice(2)];
        quoted = [false, ...quoted.slice(2)];
      }
    } else if (glued) {
      if (words.length === 1 && (quoted[0] || !glued[2])) {
        assign(scope, words[0], ctx, dialect, true);
        drop(1);
      } else if (glued[2]) {
        words = [glued[2], ...words.slice(1)];
      } else {
        drop(1);
      }
    }
    if (words[0] === '.') drop(1); // dot-sourcing a program runs it
  }
  for (const target of redirectWrites(cmd)) found.push(...writeAnswer(target, scope, ctx, dialect));
  found.push(...redirectReads(cmd, scope, ctx, dialect));
  if (!words.length) return found;
  if (ps && /^[$(@]/.test(words[0]) && cmd.sep !== '&') return found; // an expression, not a program, unless `&` calls it
  found.push(...judgeWords(expandWords(words, quoted, scope, ctx, dialect), cmd, dialect, ctx, depth, scope));
  return found;
}

/**
 * What each command in a line calls for: a list of deny and ask answers, empty when it calls for none.
 * `scope` carries the folder and the variables the line has set so far.
 */
export function judge(line, dialect = 'bash', given = {}, depth = 0, scope = null) {
  const ctx = contextOf(given);
  if (depth > MAX_DEPTH) return [atLimit(`the command nests more than ${MAX_DEPTH} levels deep`)];
  const { commands, limits } = parse(line, dialect);
  const found = limits.map(atLimit);
  const here = scope ?? { cwd: ctx.cwd, vars: {}, fresh: new Set() };
  // A trap runs when its shell exits, with the variables as the line left them: its commands are read again then.
  const own = here.traps === undefined;
  if (own) here.traps = [];
  for (const cmd of commands) found.push(...judgeCommand(cmd, dialect, ctx, depth, here));
  if (own) for (const action of here.traps.splice(0)) found.push(...judge(action, 'bash', ctx, depth + 1, inner(here)));
  return found;
}

/** The answer for a shell command: the first deny, else the first ask, else null. */
export function decideCommand(command, dialect = 'bash', given = {}) {
  const found = judge(command, dialect, contextOf(given));
  return found.find((f) => f.decision === 'deny') ?? found.find((f) => f.decision === 'ask') ?? null;
}

// ---------------------------------------------------------------------------------------------------
// Edits inside protected paths
// ---------------------------------------------------------------------------------------------------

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

/**
 * A path as the file system holds it: the deepest folder that exists, by its real long name, then the rest.
 * So `CLAUDE~1\xp.md`, Windows' short name for `.claude\xp.md`, or a link to a protected file is judged as the
 * file it reaches.
 */
function canonical(file) {
  const rest = [];
  for (let dir = file; ; dir = dirname(dir)) {
    try {
      const real = realpathSync.native(dir);
      // the same name in another case is left as written: whether case matters is the platform's call
      if (!rest.length && basename(real).toLowerCase() === basename(file).toLowerCase()) return join(dirname(real), basename(file));
      return join(real, ...rest.reverse());
    } catch {
      if (dirname(dir) === dir) return file;
      rest.push(basename(dir));
    }
  }
}

const OWN_PLUGIN = { decision: 'ask', reason: "xp asks before every edit to its own plugin's files: they hold the guards this session runs under." };
const OWN_SETTINGS = { decision: 'ask', reason: "xp asks before every edit to Claude Code's settings: they decide which hooks run, xp's guards among them." };
const OWN_REMOVAL = { decision: 'ask', reason: "xp asks before it is turned off or removed: its guards go with it." };

/** The rules this guard keeps: the plugin's own files, and Claude Code's settings in any `.claude` folder or your configuration folder. */
function ownRules(file, ctx) {
  const names = namesOf(file, ctx);
  const plugin = namesOf(ctx.pluginRoot, ctx);
  if (names.length > plugin.length && plugin.every((n, k) => n === names[k])) return OWN_PLUGIN;
  if (!/^settings[^\\/]*\.json$/i.test(names.at(-1) ?? '')) return null;
  const folder = names.slice(0, -1);
  return folder.at(-1) === '.claude' || folder.join('/') === namesOf(ctx.configDir, ctx).join('/') ? OWN_SETTINGS : null;
}

/**
 * The answer for an edit to one file, by a tool or through the shell: deny a file xp keeps closed; ask for
 * the guard's own rules, a facts file or a protected path; else null. The file is judged by its real name.
 */
function decideEditPath(given, ctx) {
  const file = canonical(given);
  if (closedWhere(file, closedAreas(ctx), ctx) === 'inside') return CLOSED;
  const own = ownRules(file, ctx);
  if (own) return own;
  const eq = nocaseOf(ctx) ? (a, b) => a.toLowerCase() === b.toLowerCase() : (a, b) => a === b;
  const root = checkoutOf(dirname(file));
  const factsFile = factsFileOf(file, root, eq);
  if (factsFile) return { decision: 'ask', reason: `xp asks before every edit to ${factsFile}: setup writes the facts, and a person reviews them (D45).` };
  if (!root) return null;
  let globs;
  try {
    globs = readProjectFacts(root).facts.protected_paths;
  } catch (err) {
    if (err instanceof Absent) return null;
    if (err instanceof Refused) return { decision: 'ask', reason: `xp can't read this repo's protected paths (${err.message}), so it asks before every edit there.` };
    throw err;
  }
  const names = relative(root, file).split(/[\\/]/);
  const hit = globs.find((g) => globCovers(g, names, ctx.platform));
  return hit ? { decision: 'ask', reason: `${names.join('/')} matches \`${hit}\` in this repo's protected_paths, so xp asks before editing it.` } : null;
}

/** The answer for an edit tool's call: the first ask among the files it names, else null. */
export function decideEdit(input, given = {}) {
  const ctx = contextOf(given);
  const targets = [input?.file_path, input?.notebook_path, ...(Array.isArray(input?.edits) ? input.edits.map((e) => e?.file_path) : [])].filter(
    (p) => typeof p === 'string' && p.trim() !== '',
  );
  for (const target of targets) {
    const answer = decideEditPath(isAbsolute(target) ? target : resolve(ctx.cwd, target), ctx);
    if (answer) return answer;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------
// The hook
// ---------------------------------------------------------------------------------------------------

/** The tools that run a command, and the shell each one's command is written for. */
export const COMMAND_TOOLS = Object.freeze({ Bash: 'bash', PowerShell: 'powershell', Monitor: 'bash' });
/** The tools that edit a file. */
export const EDIT_TOOLS = Object.freeze(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
/** The tools that read a file, or search or list a folder's. */
export const READ_TOOLS = Object.freeze(['Read', 'Grep', 'Glob']);

/** The guard's answer for one PreToolUse payload: `{ decision, reason }`, or null to stay silent. */
export function decide(payload, given = {}) {
  const tool = payload?.tool_name;
  const input = payload?.tool_input;
  const ctx = contextFor(payload, typeof given === 'string' ? { platform: given } : given);
  if (Object.hasOwn(COMMAND_TOOLS, tool)) {
    if (tool === 'Monitor' && typeof input?.command !== 'string' && input?.ws !== undefined) return null; // a WebSocket watch runs no command
    if (typeof input?.command !== 'string') throw new Error(`the ${tool} call carries no command to read`);
    return decideCommand(input.command, COMMAND_TOOLS[tool], ctx);
  }
  if (EDIT_TOOLS.includes(tool)) return decideEdit(input, ctx);
  if (READ_TOOLS.includes(tool)) return decideRead(tool, input, ctx);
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
