// The skill budgets (D36). Every skill's description sits in every session's context, and its text is
// read on every run that starts it, so a skill that grows costs on every run. Pure functions over a
// skill folder's files, so the planted control in tests/budget.test.mjs can feed them an oversize skill.
// Raising a number here is a decision with its own entry in docs/decisions.md, not an edit.

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { lines } from './repo.mjs';

export const BUDGETS = Object.freeze({ skillLines: 150, descriptionChars: 1536, sidecarLines: 200, totalLines: 400 });

/** Lines as an editor numbers them: a final newline ends the last line rather than starting another. */
export const lineCount = (text) => (text === '' ? 0 : lines(text).length - (/\r?\n$/.test(text) ? 1 : 0));

/**
 * The `description:` in a SKILL.md's frontmatter, as YAML reads it, or null when there is none. A plain
 * or quoted value may continue on indented lines below it, folded with spaces; a block scalar (`|` or
 * `>`, with an optional `+` or `-`) is the indented lines below it, `|` keeping their line breaks and `>`
 * folding them. Counting only the first line would let a folded description run past its budget unseen.
 */
export function frontmatterDescription(text) {
  const fence = /^﻿?---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1];
  if (fence === undefined) return null;
  const all = lines(fence);
  const at = all.findIndex((l) => /^description[ \t]*:/.test(l));
  if (at === -1) return null;
  const first = all[at].replace(/^description[ \t]*:/, '').trim();
  const rest = [];
  for (const l of all.slice(at + 1)) {
    if (l.trim() !== '' && !/^[ \t]/.test(l)) break; // the next key
    rest.push(l.trim());
  }
  while (rest.length && rest.at(-1) === '') rest.pop();
  const block = /^([|>])[+-]?(?:\s+#.*)?$/.exec(first);
  if (block) {
    if (block[1] === '|') return rest.join('\n');
    // Folded: lines join with a space, and an empty line stays a line break.
    return rest.reduce((out, l) => (l === '' ? `${out}\n` : out === '' || out.endsWith('\n') ? out + l : `${out} ${l}`), '');
  }
  const value = [first, ...rest.filter(Boolean)].join(' ');
  const quoted = /^"((?:[^"\\]|\\.)*)"(?:\s+#.*)?$|^'((?:[^']|'')*)'(?:\s+#.*)?$/.exec(value);
  if (quoted) return quoted[1] !== undefined ? quoted[1].replace(/\\(.)/g, '$1') : quoted[2].replace(/''/g, "'");
  return value.replace(/\s+#.*$/, '');
}

/**
 * Every way one skill folder breaks a budget, as sentences; empty when it keeps them all.
 * @param {string} name  the skill's folder name under skills/
 * @param {Record<string, string|null>} files  each file's path inside the folder (with `/`) -> its text, or null when binary
 */
export function budgetProblems(name, files) {
  const problems = [];
  const where = (f) => `skills/${name}/${f}`;
  const skill = files['SKILL.md'];
  if (typeof skill !== 'string') {
    problems.push(`${where('SKILL.md')} is missing, so the skill has nothing to read`);
  } else {
    const n = lineCount(skill);
    if (n > BUDGETS.skillLines) problems.push(`${where('SKILL.md')} is ${n} lines, over its budget of ${BUDGETS.skillLines}`);
    const description = frontmatterDescription(skill);
    if (!description?.trim()) {
      problems.push(`${where('SKILL.md')} has no description, so Claude can't tell when to use it`);
    } else if (description.length > BUDGETS.descriptionChars) {
      problems.push(`${where('SKILL.md')}'s description is ${description.length} characters, over its budget of ${BUDGETS.descriptionChars}`);
    }
  }
  let total = 0;
  for (const [f, text] of Object.entries(files).toSorted(([a], [b]) => a.localeCompare(b))) {
    if (typeof text !== 'string') continue; // an image or other binary file has no lines to count
    const n = lineCount(text);
    total += n;
    if (f !== 'SKILL.md' && n > BUDGETS.sidecarLines) problems.push(`${where(f)} is ${n} lines, over a sidecar's budget of ${BUDGETS.sidecarLines}`);
  }
  if (total > BUDGETS.totalLines) problems.push(`skills/${name}/ is ${total} lines in all, over a skill's budget of ${BUDGETS.totalLines}`);
  return problems;
}

/** A skill folder's files on disk, every level down: path inside the folder (with `/`) -> text, or null when binary. */
export function skillFiles(dir) {
  const files = {};
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const full = join(entry.parentPath, entry.name);
    const buf = readFileSync(full);
    files[relative(dir, full).split(sep).join('/')] = buf.subarray(0, 8000).includes(0) ? null : buf.toString('utf8');
  }
  return files;
}

/** Every skill folder under a plugin's skills/: folder name -> its files. */
export function skillsOnDisk(pluginDir) {
  const home = join(pluginDir, 'skills');
  let entries;
  try {
    entries = readdirSync(home, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return {}; // no skills yet: nothing ships
    throw err;
  }
  return Object.fromEntries(entries.filter((d) => d.isDirectory()).map((d) => [d.name, skillFiles(join(home, d.name))]));
}
