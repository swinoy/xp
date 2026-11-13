// The version-bump rule. An installed plugin is a cache copy that Claude Code copies again only when
// `version` changes, so an edit under plugins/ without a bump ships nothing while every command reports
// success. Ported from the author's earlier private plugins, with one new case: on the first pull
// request the base has no plugin manifest yet.

import { join } from 'node:path';

import { git, lines, readJson, spawnGit } from './repo.mjs';

export const MANIFEST = 'plugins/xp/.claude-plugin/plugin.json';

/** Whether version `a` is greater than version `b` (both `x.y.z`). */
export function semverGt(a, b) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/**
 * Why the tree at `cwd` breaks the bump rule against base `ref`, or undefined when it keeps it.
 *
 * Two questions, two refs. What did this branch touch? The diff from the merge-base to the working
 * tree, plus untracked files, so an unbumped edit is red before it is committed. Is the number new?
 * Only the base's tip knows: comparing with the merge-base would let two branches bump to the same
 * version, or let a version go down.
 */
export function bumpFailure(cwd, ref) {
  const current = readJson(join(cwd, ...MANIFEST.split('/'))).version;
  const mergeBase = git(cwd, 'merge-base', ref, 'HEAD');
  const changed = [
    ...lines(git(cwd, 'diff', '--name-only', mergeBase, '--', 'plugins/')),
    ...lines(git(cwd, 'ls-files', '--others', '--exclude-standard', '--', 'plugins/')),
  ].filter(Boolean);

  // The first pull request can meet a base with no plugin at all. Nothing was ever released, so any
  // version is new; reading the base's manifest would only throw.
  if (spawnGit(cwd, ['cat-file', '-e', `${ref}:${MANIFEST}`]).status !== 0) return undefined;
  const tipVersion = JSON.parse(git(cwd, 'show', `${ref}:${MANIFEST}`)).version;

  if (changed.length === 0) {
    if (current === tipVersion) return undefined;
    // Nothing changed here, so this tree carries the merge-base's version, and a different tip means the
    // base moved on after it. That is a checkout behind its base, not a wrong version: say so, and never
    // invite a bump that would claim changes this tree doesn't have.
    const [ahead, behind] = git(cwd, 'rev-list', '--left-right', '--count', `HEAD...${ref}`).split(/\s+/).map(Number);
    if (behind > 0) {
      const gap = `${behind} commit${behind === 1 ? '' : 's'} behind ${ref}`;
      const remedy = ahead === 0 ? `Pull ${ref}` : `Merge ${ref} into this branch`;
      return `this checkout is ${gap}, which is at ${tipVersion}; nothing under plugins/ changed here, so ${current} is right for this tree. ${remedy}, do not bump: a bump would claim changes this tree does not have`;
    }
    return `nothing under plugins/ changed since ${ref}, so the version must match its tip: expected '${current}' to be '${tipVersion}'`;
  }
  if (semverGt(current, tipVersion)) return undefined;
  return `${changed.length} file(s) under plugins/ changed since ${ref} (${mergeBase.slice(0, 7)}) but version ${current} is not greater than ${ref}'s ${tipVersion}: ${changed.join(', ')}`;
}
