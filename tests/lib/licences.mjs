// The licences an installed copy carries (D24, D19). An install copies only the plugin's folder, so every
// licence a skill's footer points to, and xp's own, must sit inside it as a plain file, and every link a
// Markdown file there writes must land inside it too. Pure functions over a plugin folder, so the planted
// controls in tests/licences.test.mjs can feed them a tree of their own. Not a test file: `node --test` only
// runs `*.test.mjs`.

import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

const posix = (p) => p.split(sep).join('/');

/** Every Markdown file under `dir`, as paths relative to it, with `/` between names; eval results left out. */
function markdown(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = join(dir, entry.name);
    const rel = posix(relative(base, full));
    if (entry.isDirectory()) {
      if (rel !== 'evals/results') out.push(...markdown(full, base));
    } else if (entry.isFile() && entry.name.endsWith('.md')) out.push(rel);
  }
  return out.sort();
}

/** A link's target without its #anchor or ?query; null for one that names a scheme, a root or an anchor alone. */
function relativeTarget(href) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('/') || href.startsWith('#') || href.startsWith('\\')) return null;
  const path = href.replace(/[#?].*$/, '');
  return path ? decodeURIComponent(path) : null;
}

/**
 * Every relative link in the plugin's Markdown that an installed copy couldn't follow: one that leaves the
 * plugin's folder, or names no file there. Each as `<file>:<line> links <target>: <why>`.
 */
export function brokenLinks(plugin) {
  const root = resolve(plugin);
  const hits = [];
  for (const rel of markdown(root)) {
    readFileSync(join(root, rel), 'utf8')
      .split(/\r?\n/)
      .forEach((line, i) => {
        for (const m of line.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
          const target = relativeTarget(m[1]);
          if (!target) continue;
          const abs = resolve(dirname(join(root, rel)), target);
          const inside = abs === root || abs.startsWith(root + sep);
          const why = !inside ? 'outside the plugin, where an installed copy has nothing' : !existsSync(abs) ? 'no such file in the plugin' : null;
          if (why) hits.push(`${rel}:${i + 1} links ${m[1]}: ${why}`);
        }
      });
  }
  return hits;
}

/** Each "Derived from" footer in the plugin's Markdown, as `{ where, licence }`: the licence link it carries, or null. */
export function footers(plugin) {
  const root = resolve(plugin);
  const found = [];
  for (const rel of markdown(root)) {
    readFileSync(join(root, rel), 'utf8')
      .split(/\r?\n/)
      .forEach((line, i) => {
        if (!/Derived from \[/.test(line)) return;
        const link = [...line.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]).find((h) => relativeTarget(h) && /licen[cs]e/i.test(h));
        found.push({ where: `${rel}:${i + 1}`, licence: link ?? null });
      });
  }
  return found;
}

/** Why `file` isn't a plain file an install can copy, or null when it is: missing, a link, or a folder. */
export function notPlainFile(file) {
  let st;
  try {
    st = lstatSync(file);
  } catch {
    return 'missing';
  }
  if (st.isSymbolicLink()) return 'a symbolic link, which an install would copy as a link or not at all';
  return st.isFile() ? null : 'not a file';
}

/** The tracked paths under the plugin's eval results, which stay on the machine that ran them. */
export const trackedResults = (tracked) => tracked.filter((p) => /^plugins\/xp\/evals\/results\//.test(posix(p)));
