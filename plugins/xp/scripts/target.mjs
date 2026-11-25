#!/usr/bin/env node
// target.mjs: resolves what a review round reads, asserts it, and hands back the facts in the same answer.
//
//   node target.mjs --root <repo> [--branch <name>] [--base <name>] [--session <id>]
//
// A review of the wrong thing reports as normally as a review of the right one. A branch name that
// resolves to nothing doesn't error at a reviewer: it degrades into an instruction, the review reads the
// working tree instead, and nothing says so. So this script asserts what must be present (the branch, the
// base, at least one commit between them) and refuses by name when any of it isn't, rather than leave a
// round to guess. Presence is asserted, never mere difference: "git errored" and "the two differ" look
// alike from outside.
//
// The facts come back in the same answer because every tool call is a fresh shell: a second block would
// have nothing left of the first one's variables. So do the settings, with `--session` as facts.mjs takes
// it: the class this session's quest plays, which decides the review's fix rounds and level (D42).
//
// Exit codes, the ones facts.mjs uses, so a skill reads one table:
//   0  the answer, as JSON on stdout
//   1  a mistake in the call: an unknown argument, a flag without its value or given twice, no --root
//   2  the repo has no .claude/xp.md
//   3  refused: the message says what couldn't be proved. An unexpected error exits 3 too, and names it.
//
// Ported from the author's earlier plugin.

import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { resolve } from 'node:path';

import { isEntryPoint } from './entry.mjs';
import { Absent, Refused, Usage, absentMessage, readFacts, whereElse } from './facts.mjs';

/** git that reports failure instead of throwing, so "absent" and "git couldn't run" stay apart. */
function git(root, args) {
  try {
    const out = execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', timeout: 60_000, stdio: ['ignore', 'pipe', 'pipe'] });
    return { ok: true, out: String(out).trim() };
  } catch (err) {
    return { ok: false, out: String(err?.stderr || err?.message || '').trim() };
  }
}

/** The review's target and the facts, or a `Refused` naming what couldn't be proved. */
export function resolveTarget({ root, branch, base, configDir, session = null } = {}) {
  const answer = readFacts({ root, configDir, session });
  const baseName = base ?? answer.facts.base_branch;

  let name = branch;
  if (name === undefined) {
    // symbolic-ref, because `rev-parse --abbrev-ref HEAD` answers the word HEAD on a detached HEAD; and the
    // full ref with its prefix stripped, because `--short` lengthens a name that a tag shares.
    const head = git(root, ['symbolic-ref', '--quiet', 'HEAD']);
    if (!head.ok || !head.out) {
      throw new Refused(`HEAD is detached, so there is no branch to review: check out the branch you mean, or pass --branch\n${whereElse(root, baseName)}`);
    }
    if (!head.out.startsWith('refs/heads/')) throw new Refused(`HEAD points at \`${head.out}\`, which is not a branch`);
    name = head.out.slice('refs/heads/'.length);
  }

  // Every ref is fully qualified, and the range is built from those: a bare name resolves through tags
  // before branches, so a tag of the same name would make the range describe something else.
  const branchRef = `refs/heads/${name}`;
  const sha = git(root, ['rev-parse', '--verify', '--quiet', branchRef]);
  if (!sha.ok || !sha.out) {
    throw new Refused(`there is no branch \`${name}\` in this repo: it is absent, which is not the same as differing from the base`);
  }
  if (name === baseName) {
    throw new Refused(`\`${name}\` is the base branch, so there is nothing to review against it\n${whereElse(root, baseName)}`);
  }

  // The remote-tracking base first, so the review reads the diff that will be merged; a local one where
  // there is no remote-tracking branch of that name.
  const baseRef = [`refs/remotes/origin/${baseName}`, `refs/heads/${baseName}`].find((ref) => {
    const r = git(root, ['rev-parse', '--verify', '--quiet', ref]);
    return r.ok && r.out;
  });
  if (!baseRef) throw new Refused(`the base \`${baseName}\` is absent: neither \`origin/${baseName}\` nor a local branch of that name exists`);

  // `--left-right --count A...B` prints what only A has, then what only B has: behind, then ahead.
  const counts = git(root, ['rev-list', '--left-right', '--count', `${baseRef}...${branchRef}`]);
  if (!counts.ok) throw new Refused(`git could not count the commits between \`${baseRef}\` and \`${name}\`: ${counts.out}`);
  const [behind, ahead] = counts.out.split(/\s+/).map(Number);
  if (!Number.isInteger(behind) || !Number.isInteger(ahead)) throw new Refused(`git's count for \`${baseRef}...${name}\` could not be read`);
  if (ahead === 0) throw new Refused(`\`${name}\` is zero commits ahead of \`${baseRef}\`, so there is nothing to review`);

  return {
    // Three dots: the branch's own change since it left the base. Two would read a different set of commits.
    target: { branch: name, base: baseName, base_ref: baseRef, sha: sha.out, ahead, behind, range: `${baseRef}...${branchRef}` },
    facts: answer.facts,
    settings: answer.settings,
    say: answer.say,
  };
}

const SYNOPSIS = 'target.mjs --root <repo> [--branch <name>] [--base <name>] [--session <id>]';

function main(argv) {
  try {
    const values = new Map();
    for (let i = 0; i < argv.length; i++) {
      const tok = argv[i];
      if (!['--root', '--branch', '--base', '--session'].includes(tok)) throw new Usage(`unknown argument \`${tok.length > 40 ? `${tok.slice(0, 40)}…` : tok}\``);
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Usage(`\`${tok}\` needs a value`);
      // A session id that never reached the skill's text is no session: the review plays your own class.
      if (v === '' && tok !== '--session') throw new Usage(`\`${tok}\` was given an empty value: name one, or leave the flag out`);
      if (values.has(tok)) throw new Usage(`\`${tok}\` was given twice: which one did you mean?`);
      values.set(tok, v);
      i++;
    }
    if (!values.has('--root')) throw new Usage('`--root` is required');
    const root = resolve(values.get('--root'));
    let isDir = false;
    try {
      isDir = statSync(root).isDirectory();
    } catch {
      // not there: said below
    }
    if (!isDir) throw new Usage(`\`--root\` names ${root}, which is not a folder`);
    const answer = resolveTarget({ root, branch: values.get('--branch'), base: values.get('--base'), session: values.get('--session') ?? null });
    process.stdout.write(`${JSON.stringify(answer, null, 2)}\n`);
    return 0;
  } catch (err) {
    if (err instanceof Usage) {
      process.stderr.write(`target.mjs: ${err.message}\nusage: ${SYNOPSIS}\n`);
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
    process.stderr.write(`target.mjs could not complete: ${err?.message ?? String(err)}\n`);
    return 3;
  }
}

if (isEntryPoint(import.meta.url)) process.exitCode = main(process.argv.slice(2));
