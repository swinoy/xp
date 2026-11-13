// The promotion invariant: the plugin's `skills` array, the folders under plugins/xp/skills/ and the
// README's `## Skills` section name the same skills. The array is the ship list, so each half failing
// alone is silent: an entry with no folder ships a dangling skill, a folder with no entry ships work
// nobody can reach, and a skill with no README row ships undocumented. A pure function, so the planted
// control in tests/manifests.test.mjs can feed it bad input.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';

import { lines } from './repo.mjs';

/** The lines of a markdown document's `## Skills` section, up to the next heading of level 1 or 2; null if it has none. */
export function skillsSection(markdown) {
  const all = lines(markdown);
  const start = all.findIndex((l) => /^##\s+Skills\s*$/.test(l.trim()));
  if (start === -1) return null;
  const rest = all.slice(start + 1);
  const end = rest.findIndex((l) => /^#{1,2}\s/.test(l));
  return end === -1 ? rest : rest.slice(0, end);
}

/** The skill names a section's table rows link to: `| [`/xp:name`](...) |` or `| [`name`](...) |`. */
export const readmeSkills = (section) =>
  section.map((l) => l.trim().match(/^\|\s*\[`(?:\/xp:)?([^`]+)`\]/)?.[1]).filter(Boolean);

/** The `name:` in a SKILL.md's frontmatter, or null. */
export function frontmatterName(text) {
  const fence = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const m = fence?.[1].match(/^name:\s*(.+?)\s*$/m);
  return m ? m[1].replace(/^(['"])(.*)\1$/, '$2') : null;
}

/**
 * Every way the three lists disagree, as sentences; empty when they agree.
 * @param {object} input
 * @param {string} input.pluginDir   the plugin's folder, which `skills` entries resolve against
 * @param {string[]} input.entries   the `skills` array as written
 * @param {Record<string, string|null>} input.folders  folder name under skills/ -> its SKILL.md's name (null if none)
 * @param {string[]|null} input.readme  the README's skill rows, or null if it has no `## Skills` section
 */
export function promotionProblems({ pluginDir, entries, folders, readme }) {
  const problems = [];
  const home = join(pluginDir, 'skills');
  const shipped = [];
  for (const e of entries) {
    const rel = typeof e === 'string' && e.startsWith('./') ? relative(home, resolve(pluginDir, e)) : '';
    if (rel === '' || isAbsolute(rel) || rel === '..' || rel.split(/[\\/]/).length !== 1) {
      problems.push(`skills[] entry ${JSON.stringify(e)} is not a ./skills/<name> folder directly under skills/`);
      continue;
    }
    if (shipped.includes(rel)) problems.push(`skills[] lists "${rel}" twice`);
    shipped.push(rel);
  }
  for (const s of shipped) {
    if (!(s in folders)) problems.push(`skills[] ships "${s}", but skills/${s}/ doesn't exist`);
    else if (folders[s] !== s) problems.push(`skills/${s}/SKILL.md has name: ${folders[s] ?? '(none)'}, not "${s}"`);
  }
  for (const f of Object.keys(folders)) {
    if (!shipped.includes(f)) problems.push(`skills/${f}/ exists, but skills[] doesn't ship it`);
  }
  if (readme === null) {
    problems.push("README.md has no '## Skills' section");
  } else {
    for (const s of shipped) if (!readme.includes(s)) problems.push(`"${s}" ships, but the README's Skills section has no row for it`);
    for (const r of readme) if (!shipped.includes(r)) problems.push(`the README's Skills section lists "${r}", which doesn't ship`);
  }
  return problems;
}

/** The three lists as they are on disk. */
export function promotionOnDisk(repo, pluginDir, manifest) {
  const home = join(pluginDir, 'skills');
  const folders = {};
  if (existsSync(home)) {
    for (const d of readdirSync(home, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      const skill = join(home, d.name, 'SKILL.md');
      folders[d.name] = existsSync(skill) ? frontmatterName(readFileSync(skill, 'utf8')) : null;
    }
  }
  const section = skillsSection(readFileSync(join(repo, 'README.md'), 'utf8'));
  return { pluginDir, entries: manifest.skills, folders, readme: section && readmeSkills(section) };
}
