#!/usr/bin/env node
// scope.mjs: says, for each line a review finding points at, whether the branch introduced it or only
// exposed it.
//
//   node scope.mjs --root <repo> --base <ref> <file>:<line> [<file>:<line> ...]
//
// The review's scope gate (skills/review/LOOP.md §2): what the branch introduced is fixed now, and what it
// merely exposed goes on the register. Blame decides: the commit that last touched the line as it is now,
// then whether that commit is already on the base. Three outcomes, never two: `git merge-base
// --is-ancestor` exits 0, 1, 128 or 129, and a test of success or not would put both errors into "fix it
// now". So every line answers INTRODUCED, EXPOSED or UNKNOWN, and an UNKNOWN stops the round.
//
// Until Level 2 this was a shell function written out in LOOP.md. It moved here so the review's folder
// stays within its budget (D36), and so no argument substitution can rewrite its positionals.
//
// One line per finding, after a first line naming the base:
//
//   SCOPE BASE: refs/remotes/origin/main (1a2b3c4)
//   todo.js:14 EXPOSED - 1a2b3c4 predates the branch
//   todo.js:30 INTRODUCED - 5d6e7f8 is on this branch
//   todo.js:31 INTRODUCED - uncommitted; this branch wrote it
//   todo.js:99 UNKNOWN - blame failed (bad path, or a line past the end)
//
// Exit codes:
//   0  every line has a verdict
//   1  a mistake in the call: no --root or --base, no finding, a finding not written <file>:<line>
//   3  the base doesn't resolve, or a line is UNKNOWN: the round stops. An unexpected error exits 3 too.

import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { resolve } from 'node:path';

import { isEntryPoint } from './entry.mjs';

/** A mistake in the call (exit 1). */
export class Usage extends Error {}

const SYNOPSIS = 'scope.mjs --root <repo> --base <ref> <file>:<line> [<file>:<line> ...]';

/** git, answering `{ status, out }` rather than throwing; status is null when git couldn't start. */
function git(root, args) {
  const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', timeout: 60_000 });
  return { status: r.error ? null : r.status, out: String(r.stdout ?? '').trim() };
}

/** A finding as `<file>:<line>`, split at its last colon, so a path may hold one. */
export function parseFinding(arg) {
  const at = arg.lastIndexOf(':');
  if (at <= 0) throw new Usage(`\`${arg.length > 60 ? `${arg.slice(0, 60)}…` : arg}\` is not written <file>:<line>`);
  return { file: arg.slice(0, at), line: arg.slice(at + 1) };
}

/** The call, read from argv: `{ root, base, findings }`. Throws `Usage` on a mistake. */
export function parseArgs(argv) {
  const out = { root: undefined, base: undefined, findings: [] };
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === '--root' || tok === '--base') {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Usage(`\`${tok}\` needs a value`);
      if (!v.trim()) throw new Usage(`\`${tok}\` was given an empty value`);
      const key = tok.slice(2);
      if (out[key] !== undefined) throw new Usage(`\`${tok}\` was given twice: which one did you mean?`);
      out[key] = v;
      i++;
    } else if (tok.startsWith('--')) {
      throw new Usage(`unknown argument \`${tok.length > 40 ? `${tok.slice(0, 40)}…` : tok}\``);
    } else {
      out.findings.push(parseFinding(tok));
    }
  }
  if (out.root === undefined) throw new Usage('`--root` is required: the checkout the review reads');
  if (out.base === undefined) throw new Usage('`--base` is required: paste `target.base_ref` from the review\'s target');
  if (!out.findings.length) throw new Usage('no finding: give each one as <file>:<line>');
  return out;
}

/** The base's commit, or null when it doesn't resolve. */
export function baseCommit(root, base) {
  const r = git(root, ['rev-parse', '--verify', '--quiet', `${base}^{commit}`]);
  return r.status === 0 && r.out ? r.out : null;
}

/** One finding's verdict against `base`: `{ verdict, why }`, where verdict is INTRODUCED, EXPOSED or UNKNOWN. */
export function verdictFor(root, base, { file, line }) {
  if (!/^[1-9]\d*$/.test(line)) return { verdict: 'UNKNOWN', why: `no line number: [${line}]` };
  const blame = git(root, ['blame', '-L', `${line},${line}`, '--line-porcelain', '--', file]);
  const sha = blame.status === 0 ? blame.out.split(/\s/)[0] : '';
  if (!sha) return { verdict: 'UNKNOWN', why: 'blame failed (bad path, or a line past the end)' };
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(sha)) return { verdict: 'UNKNOWN', why: `blame returned no sha: [${sha.slice(0, 64)}]` };
  if (/^0+$/.test(sha)) return { verdict: 'INTRODUCED', why: 'uncommitted; this branch wrote it' };
  const short = sha.slice(0, 7);
  const ancestor = git(root, ['merge-base', '--is-ancestor', sha, base]);
  if (ancestor.status === 0) return { verdict: 'EXPOSED', why: `${short} predates the branch` };
  if (ancestor.status === 1) return { verdict: 'INTRODUCED', why: `${short} is on this branch` };
  return { verdict: 'UNKNOWN', why: `merge-base exit ${ancestor.status ?? 'none: git could not start'} on [${short}]` };
}

function main(argv) {
  try {
    const call = parseArgs(argv);
    const root = resolve(call.root);
    let isDir = false;
    try {
      isDir = statSync(root).isDirectory();
    } catch {
      // not there: said below
    }
    if (!isDir) throw new Usage(`\`--root\` names ${root}, which is not a folder`);
    const sha = baseCommit(root, call.base);
    if (!sha) {
      process.stdout.write(`SCOPE BASE: ${call.base} does not resolve, so every verdict would be UNKNOWN: nothing was blamed\n`);
      return 3;
    }
    process.stdout.write(`SCOPE BASE: ${call.base} (${sha.slice(0, 7)})\n`);
    let unknown = 0;
    for (const finding of call.findings) {
      const { verdict, why } = verdictFor(root, call.base, finding);
      if (verdict === 'UNKNOWN') unknown++;
      process.stdout.write(`${finding.file}:${finding.line} ${verdict} - ${why}\n`);
    }
    return unknown ? 3 : 0;
  } catch (err) {
    if (err instanceof Usage) {
      process.stderr.write(`scope.mjs: ${err.message}\nusage: ${SYNOPSIS}\n`);
      return 1;
    }
    process.stdout.write(`scope.mjs could not complete: ${err?.message ?? String(err)}\n`);
    return 3;
  }
}

if (isEntryPoint(import.meta.url)) process.exitCode = main(process.argv.slice(2));
