#!/usr/bin/env node
// retire-worktree.mjs: takes a linked worktree away, and proves its folder is gone.
//
//   node retire-worktree.mjs --root <repo> --worktree <path>
//
// Why a script and not `git worktree remove` alone: on Windows, in a project whose package manager builds
// `node_modules` from directory junctions, git removes the files and its record of the worktree, exits 0,
// and leaves every junction behind, with the folders that hold them. The obvious finish, a recursive
// delete, is the one that can follow a junction out of the folder and empty whatever it points at.
//
// So this finishes the job without ever following a link:
//   1. It acts only on a folder git itself lists as a linked worktree of --root: never the main checkout,
//      never a folder that holds another checkout, never a path that is itself a link.
//   2. It checks every link inside the folder before git touches anything, and stops at the first whose
//      target lies outside. A directory whose real path isn't where it is listed (a Windows mount point,
//      which Node doesn't report as a link) counts as a link.
//   3. It runs `git worktree remove` without `--force`: uncommitted work, or a lock, stops it with git's
//      own reason, and nothing is deleted.
//   4. What git leaves, it checks again and removes bottom-up by hand: a link is unlinked as a link and
//      never entered, a file is unlinked, a directory is removed once empty.
//   5. It exits 0 only when nothing is left at the path.
//
// Exit codes: 0 removed · 1 refused, or a mistake in the call: the message says which, and what was left.
// This is deletion code, so it refuses far more than it removes.
//
// Ported from the author's earlier plugin.

import { spawnSync } from 'node:child_process';
import { chmodSync, lstatSync, readdirSync, readlinkSync, realpathSync, rmdirSync, unlinkSync } from 'node:fs';
import { basename, dirname, join, parse, resolve, sep } from 'node:path';

import { isEntryPoint } from './entry.mjs';

const WIN = process.platform === 'win32';

/** lstat, which never follows a link, or null when nothing is there. */
const entryAt = (p) => {
  try {
    return lstatSync(p);
  } catch {
    return null;
  }
};

/** One spelling of a path, with no trailing separator. Case is kept: a Windows folder can be case-sensitive. */
const key = (p) => {
  const q = resolve(p);
  return q.length > parse(q).root.length ? q.replace(/[\\/]+$/, '') : q;
};

const realOf = (p) => {
  try {
    return realpathSync.native(p);
  } catch {
    return realpathSync(p);
  }
};

/** Where `p` really lands: the real path of its deepest existing ancestor, with the rest as written. */
export function landing(p) {
  const rest = [];
  let cur = resolve(p);
  for (;;) {
    if (entryAt(cur) !== null) {
      try {
        return join(realOf(cur), ...rest.reverse());
      } catch {
        // a link at `cur` that leads nowhere: judge it by its parent, with its own name kept
      }
    }
    const up = dirname(cur);
    if (up === cur) return join(cur, ...rest.reverse());
    rest.push(cur.slice(up.length).replace(/^[\\/]+/, ''));
    cur = up;
  }
}

/** Whether `p` is `folder` or below it, compared with a separator, so `wt-1` isn't inside `wt`. */
export function inside(folder, p) {
  const f = key(folder);
  const q = key(p);
  return q === f || q.startsWith(f.endsWith(sep) ? f : f + sep);
}

/** Where a link leads, by real path; a dangling one is judged by the target it names. */
function linkTarget(link) {
  try {
    return realOf(link);
  } catch {
    const named = readlinkSync(link).replace(/^\\\\\?\\(?!UNC\\)/, '').replace(/^\\\?\?\\/, '');
    return landing(resolve(landing(dirname(link)), named));
  }
}

/** Null when directory `p`, listed as `name` in `realParent`, is where it is listed; else why it isn't. */
function elsewhere(realParent, p, name) {
  let real;
  try {
    real = realpathSync.native(p);
  } catch {
    return 'its real path cannot be read';
  }
  return real === join(realParent, name) ? null : `it leads to ${real}, which is not where it is listed`;
}

/** The folder's own real path, or the reason it is somewhere other than its name says. */
function startOf(dir) {
  const p = resolve(dir);
  let realParent;
  try {
    realParent = realpathSync.native(dirname(p));
  } catch {
    return { away: "its parent's real path cannot be read" };
  }
  const away = elsewhere(realParent, p, basename(p));
  return away ? { away } : { real: join(realParent, basename(p)) };
}

/** The first link (or mount point) below `folder` that leads outside it, or null when all stay inside. */
export function firstEscape(folder) {
  const start = startOf(folder);
  if (start.away) return { link: folder, why: start.away };
  const walk = (dir, realDir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      const st = entryAt(p);
      if (st === null) continue;
      if (st.isSymbolicLink()) {
        const target = linkTarget(p);
        if (!inside(start.real, target)) return { link: p, why: `it is a link to ${target}, outside the worktree` };
      } else if (st.isDirectory()) {
        const away = elsewhere(realDir, p, name);
        if (away) return { link: p, why: away };
        const hit = walk(p, join(realDir, name));
        if (hit) return hit;
      }
    }
    return null;
  };
  return walk(folder, start.real);
}

/** `fn`, retried briefly on the codes a Windows scanner holding a handle produces. */
const retrying = (fn) => {
  for (let i = 0; ; i++) {
    try {
      return fn();
    } catch (e) {
      if (i >= 3 || !['EBUSY', 'EPERM', 'ENOTEMPTY'].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100 * (i + 1));
    }
  }
};

/** Removes `dir` bottom-up, never following a link. The caller has proved every link stays inside. */
export function removeTree(dir) {
  const top = entryAt(dir);
  if (top === null || top.isSymbolicLink() || !top.isDirectory()) throw new Error(`${dir} is not a directory of its own, so it isn't walked`);
  const start = startOf(dir);
  if (start.away) throw new Error(`${dir}: ${start.away}, so it isn't walked`);
  const counts = { files: 0, directories: 0, links: 0 };
  const walk = (d, realD) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      const st = entryAt(p);
      if (st === null) continue;
      if (st.isSymbolicLink()) {
        // A Windows directory link that unlink won't take goes by rmdir, which removes the link only.
        retrying(() => {
          try {
            unlinkSync(p);
          } catch (e) {
            if (!WIN) throw e;
            rmdirSync(p);
          }
        });
        counts.links++;
      } else if (st.isDirectory()) {
        const away = elsewhere(realD, p, name);
        if (away) throw new Error(`${p}: ${away}, so it isn't entered`);
        walk(p, join(realD, name));
      } else {
        retrying(() => {
          try {
            unlinkSync(p);
          } catch (e) {
            if (e.code !== 'EPERM' && e.code !== 'EACCES') throw e;
            chmodSync(p, 0o666);
            unlinkSync(p);
          }
        });
        counts.files++;
      }
    }
    retrying(() => rmdirSync(d));
    counts.directories++;
  };
  walk(dir, start.real);
  return counts;
}

/** The worktrees git lists for `root`, the main checkout first, or git's error. */
function worktrees(root) {
  const r = spawnSync('git', ['-C', root, 'worktree', 'list', '--porcelain'], { encoding: 'utf8', timeout: 60_000 });
  if (r.error || r.status !== 0) return { error: (r.stderr || r.error?.message || `git exited ${r.status}`).trim() };
  return { list: r.stdout.split(/\r?\n/).filter((l) => l.startsWith('worktree ')).map((l) => l.slice('worktree '.length)) };
}

/** How two paths are compared: the real path where something is there, else the path as resolved. */
const ident = (p) => key(entryAt(p) === null ? resolve(p) : landing(p));

/** Removes the worktree; returns the counts of what git left behind, or throws with what stopped it. */
export function retire(rawRoot, rawWorktree) {
  const root = resolve(rawRoot);
  const folder = resolve(rawWorktree);
  const listed = worktrees(root);
  if (listed.error) throw new Error(`git cannot list the worktrees of ${root}: ${listed.error}`);
  const mine = ident(folder);
  const at = listed.list.findIndex((w) => ident(w) === mine);
  if (at < 0) throw new Error(`${folder} is not a worktree git lists for ${root}. Nothing was removed`);
  if (at === 0) throw new Error(`${folder} is the main checkout, not a linked worktree. Nothing was removed`);
  const before = entryAt(folder);
  if (before?.isSymbolicLink()) throw new Error(`${folder} is a link, not the worktree's folder. Nothing was removed`);
  if (before && !before.isDirectory()) throw new Error(`${folder} is not a directory. Nothing was removed`);
  for (const other of [root, ...listed.list.filter((_, i) => i !== at)]) {
    if (inside(mine, ident(other))) throw new Error(`${folder} holds ${other}, which isn't this worktree's to remove. Nothing was removed`);
  }
  if (before) {
    const hit = firstEscape(folder);
    if (hit) throw new Error(`${hit.link}: ${hit.why}. Nothing was removed, and git still lists the worktree: deal with that by hand, never with a recursive delete, then run this again`);
  }

  const g = spawnSync('git', ['-C', root, 'worktree', 'remove', listed.list[at]], { encoding: 'utf8', timeout: 600_000 });
  if (g.error || g.status !== 0) {
    throw new Error(`git refused to remove ${folder}, and this script deleted nothing:\n${(g.stderr || g.stdout || g.error?.message || `git exited ${g.status}`).trim()}`);
  }

  let counts = { files: 0, directories: 0, links: 0 };
  const after = entryAt(folder);
  if (after && (after.isSymbolicLink() || !after.isDirectory())) throw new Error(`git removed its record, but ${folder} is now a link or not a directory; this script removed nothing`);
  if (after) {
    const hit = firstEscape(folder);
    if (hit) throw new Error(`${hit.link}: ${hit.why}. git removed its record and its files; this script removed nothing more: remove the rest by hand, never with a recursive delete`);
    counts = removeTree(folder);
  }
  if (entryAt(folder) !== null) throw new Error(`the removal reported success, but ${folder} is still there: look at it by hand`);
  return counts;
}

function main(argv) {
  const value = (flag) => {
    const i = argv.indexOf(flag);
    return i === -1 ? undefined : argv[i + 1];
  };
  const root = value('--root');
  const worktree = value('--worktree');
  const known = new Set(['--root', '--worktree']);
  const stray = argv.find((a, i) => a.startsWith('--') && !known.has(a) && !known.has(argv[i - 1]));
  const problem =
    stray !== undefined ? `unknown argument \`${stray}\``
    : root === undefined ? '`--root <repo>` is required'
    : worktree === undefined ? '`--worktree <path>` is required'
    : root === '' || worktree === '' ? 'a path was given empty (an unset variable?)'
    : null;
  if (problem) {
    process.stderr.write(`retire-worktree: ${problem}. Nothing was removed\nusage: retire-worktree.mjs --root <repo> --worktree <path>\n`);
    return 1;
  }
  try {
    const c = retire(root, worktree);
    process.stdout.write(`removed: ${resolve(worktree)}\nleft by git and removed here: ${c.files} files · ${c.directories} directories · ${c.links} links\n`);
    return 0;
  } catch (err) {
    process.stderr.write(`retire-worktree: ${err.message}\n`);
    return 1;
  }
}

if (isEntryPoint(import.meta.url)) process.exitCode = main(process.argv.slice(2));
