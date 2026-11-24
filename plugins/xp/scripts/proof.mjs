#!/usr/bin/env node
// proof.mjs: runs one test command and records whether it failed (red) or passed (green).
//
//   node proof.mjs --root <repo> --behaviour <text> -- <test command>
//   node proof.mjs --root <repo> --list
//
// Every test run during a build goes through here, so a script can later see, from a record rather than
// from the chat, that a test was seen failing before the code that makes it pass. The command after `--`
// runs through a shell, as the gate does: one word is a command line as written, and several are quoted
// again first. Its output passes straight through, and then one line says what was recorded:
//
//   PROOF: red (exit 1) · counts the to-dos left · recorded in <file>
//
// A run that measured nothing is UNMEASURED, never red: a command that couldn't run (exit 126 or 127), a
// runner that rejected its own call or found no test, and a run whose summary counts no test. Each saw no
// test fail, so none of them is a test seen failing first.
//
// The record is one JSON line per run, appended to `xp/proof.jsonl` in the repo's git folder: the common
// one, so every worktree of a repo writes to the same file, and outside the working tree, so a record is
// never committed. Each line holds the time, the branch, the commit, the working tree's fingerprint (the
// tree it would commit as: a red run and a green run on uncommitted work can be told apart, and a green
// run matched to the commit it became), the behaviour, the command, its exit code and its result.
// `--list` prints the current branch's records.
//
// It runs nothing the guard would stop: a command the guard denies or asks about (a push, a force, an
// `rm -rf`) is refused here, so a test run can't carry one past it.
//
// Exit codes:
//   0  green: the command passed, and the run is recorded (or, with --list, the records were printed)
//   1  red: the command failed, and the run is recorded
//   2  a mistake in the call, so nothing ran
//   3  refused: not a git repo, a command the guard would stop, or a record that could not be written
//   4  unmeasured: the run measured nothing, and is recorded as such

import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { decideCommand } from '../hooks/guard.mjs';
import { isEntryPoint } from './entry.mjs';
import { fingerprint } from './ledger.mjs';

/** A mistake in the call (exit 2). */
export class Usage extends Error {}
/** Something that stops the run before or after the command (exit 3). */
export class Refused extends Error {}

const SYNOPSIS = ['proof.mjs --root <repo> --behaviour <text> -- <test command>', 'proof.mjs --root <repo> --list'];

/**
 * The shell a command runs in. Under Git Bash on Windows, its bash, so a command reads the way it was
 * written for the Bash tool; elsewhere the platform's own (`/bin/sh`, or `cmd.exe` on plain Windows).
 */
export const shellFor = (env = process.env, platform = process.platform) => (platform === 'win32' && !env.MSYSTEM ? 'cmd' : 'posix');

const quoters = {
  posix: (w) => (/^[\w@%+=:,./-]+$/.test(w) ? w : `'${w.replace(/'/g, `'\\''`)}'`),
  cmd: (w) => (/^[\w@+=:,./\\-]+$/.test(w) ? w : `"${w.replace(/"/g, '""')}"`),
};

/**
 * The command line from the words after `--`. One word is a command line already, as the caller wrote it
 * for the shell; several are the words the caller's shell split, so each is quoted again before they are
 * joined, or `node -e "a(1)"` would reach the shell as `node -e a(1)`.
 */
export function commandLine(words, kind = shellFor()) {
  if (words.length === 1) return words[0].trim();
  return words.map(quoters[kind]).join(' ');
}

/** The call, read from argv: `{ root, behaviour, command, list }`. Throws `Usage` on a mistake. */
export function parseArgs(argv, kind = shellFor()) {
  const out = { root: undefined, behaviour: undefined, command: undefined, list: false };
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === '--') {
      out.command = commandLine(argv.slice(i + 1), kind);
      break;
    }
    if (tok === '--list') {
      out.list = true;
      continue;
    }
    if (tok !== '--root' && tok !== '--behaviour') throw new Usage(`unknown argument \`${tok.length > 40 ? `${tok.slice(0, 40)}…` : tok}\``);
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) throw new Usage(`\`${tok}\` needs a value`);
    const key = tok.slice(2);
    if (out[key] !== undefined) throw new Usage(`\`${tok}\` was given twice: which one did you mean?`);
    if (!v.trim()) throw new Usage(`\`${tok}\` was given an empty value`);
    out[key] = v;
    i++;
  }
  if (out.root === undefined) throw new Usage('`--root` is required: the repo whose tests run');
  if (out.list) {
    if (out.behaviour !== undefined || out.command !== undefined) throw new Usage('`--list` runs nothing, so it takes no behaviour and no command');
    return out;
  }
  if (out.behaviour === undefined) throw new Usage('`--behaviour` is required: the one behaviour this run tests, so its red and green runs pair up');
  if (!out.command) throw new Usage('no test command: put it after `--`');
  return out;
}

/** git, answering `null` instead of throwing, so "no commit yet" and "no branch" stay quiet. */
function git(root, args) {
  const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', timeout: 60_000 });
  return r.status === 0 ? r.stdout.trim() : null;
}

/** Where the records go, and the branch and commit a run belongs to. Throws `Refused` outside a repo. */
export function whereFrom(root) {
  const common = git(root, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  if (!common) throw new Refused(`\`${root}\` is not inside a git repo, so a run there has nowhere to be recorded`);
  return {
    file: join(common, 'xp', 'proof.jsonl'),
    branch: git(root, ['symbolic-ref', '--quiet', '--short', 'HEAD']),
    head: git(root, ['rev-parse', '--verify', '--quiet', 'HEAD']),
  };
}

/** Every record in `file`, oldest first; a line that isn't JSON is skipped rather than trusted. */
export function readRecords(file) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  return text.split(/\r?\n/).flatMap((line) => {
    try {
      return line.trim() ? [JSON.parse(line)] : [];
    } catch {
      return [];
    }
  });
}

/**
 * Runs that measured nothing, read from a run's output: each pattern, matched at the start of a line, and
 * why it means no test was seen failing or passing. A runner's own summary or refusal.
 */
export const NOTHING_RAN = Object.freeze([
  [/^(?:#|ℹ) tests 0\s*$/m, 'the runner ran no test'], // node --test
  [/^No tests found, exiting with code \d/m, 'the runner found no test'], // jest
  [/^Tests:\s+0 total\b/m, 'the runner ran no test'], // jest
  [/^No test files found, exiting with code \d/m, 'the runner found no test file'], // vitest
  [/^\s*0 passing\b(?![\s\S]*\bfailing\b)/m, 'the runner ran no test'], // mocha
  [/^(?:collected 0 items|no tests ran\b)/m, 'the runner found no test'], // pytest
  [/^ERROR: (?:usage:|file or directory not found)/m, 'the runner rejected its call'], // pytest
  [/\[no test files\]|^testing: warning: no tests to run/m, 'the runner found no test'], // go test
  [/^0 examples, 0 failures/m, 'the runner ran no test'], // rspec
  [/^No tests executed!/m, 'the runner ran no test'], // phpunit
  [/^(?:node: )?bad option: /m, 'the runner rejected its call'], // node
]);

/**
 * Why a run measured nothing, or null when it measured something: a command that couldn't run (126 or
 * 127), or output that says no test ran. A pass with no test in it measured nothing either.
 */
export function unmeasured(exit, output) {
  if (exit === 126 || exit === 127) return `the command couldn't run here (exit ${exit})`;
  const hit = NOTHING_RAN.find(([re]) => re.test(output));
  return hit ? hit[1] : null;
}

/** The most of a run's output kept to read its summary by: the last 256 KB. */
const KEEP = 256 * 1024;

/**
 * Runs one command in `root`, its output passing straight through while the end of it is kept. Resolves
 * `{ exit, signal, output }`; rejects when the command can't be started.
 */
function runPassingThrough(command, { root, env, platform }) {
  // Git Bash's bash on Windows, found on its PATH; elsewhere Node's default, /bin/sh or cmd.exe.
  const shell = platform === 'win32' && env.MSYSTEM ? 'bash' : true;
  return new Promise((done, fail) => {
    const child = spawn(command, { cwd: root, shell, stdio: ['inherit', 'pipe', 'pipe'], env, windowsHide: true });
    let kept = '';
    const keep = (chunk, to) => {
      to.write(chunk);
      kept = (kept + chunk.toString('utf8')).slice(-KEEP);
    };
    child.stdout.on('data', (c) => keep(c, process.stdout));
    child.stderr.on('data', (c) => keep(c, process.stderr));
    child.on('error', fail);
    child.on('close', (exit, signal) => done({ exit, signal, output: kept }));
  });
}

/** Runs one test command in `root` and records it. Resolves `{ result, exit, why, file }`. */
export async function prove({ root, behaviour, command }, { env = process.env, platform = process.platform } = {}) {
  const stop = decideCommand(command);
  if (stop) throw new Refused(`proof.mjs runs test commands only, and the guard would ${stop.decision === 'deny' ? 'deny' : 'ask about'} this one: ${stop.reason}`);
  const where = whereFrom(root);
  const tree = fingerprint(root);
  let run;
  try {
    run = await runPassingThrough(command, { root, env, platform });
  } catch (err) {
    throw new Refused(`the command could not be started: ${err.message}`);
  }
  const { exit, signal } = run;
  const why = unmeasured(exit, run.output);
  const result = why ? 'unmeasured' : exit === 0 ? 'green' : 'red';
  const record = { v: 1, at: new Date().toISOString(), branch: where.branch, head: where.head, tree, behaviour, command, exit, signal: signal ?? null, result };
  try {
    mkdirSync(join(where.file, '..'), { recursive: true });
    appendFileSync(where.file, `${JSON.stringify(record)}\n`);
  } catch (err) {
    throw new Refused(`the run ended ${result} (exit ${exit ?? signal}), but it could not be recorded in ${where.file}: ${err.code ?? err.message}`);
  }
  return { result, exit: exit ?? signal, why, file: where.file };
}

async function main(argv) {
  try {
    const call = parseArgs(argv);
    const root = resolve(call.root);
    try {
      if (!statSync(root).isDirectory()) throw new Error();
    } catch {
      throw new Usage(`\`--root\` names ${root}, which is not a folder`);
    }
    if (call.list) {
      const where = whereFrom(root);
      const mine = readRecords(where.file).filter((r) => r.branch === where.branch);
      process.stdout.write(`${JSON.stringify({ file: where.file, branch: where.branch, records: mine }, null, 2)}\n`);
      return 0;
    }
    const { result, exit, why, file } = await prove({ ...call, root });
    process.stdout.write(`PROOF: ${result} (exit ${exit}) · ${call.behaviour}${why ? ` · ${why}` : ''} · recorded in ${file}\n`);
    return { green: 0, red: 1, unmeasured: 4 }[result];
  } catch (err) {
    if (err instanceof Usage) {
      process.stderr.write(`proof.mjs: ${err.message}\n`);
      SYNOPSIS.forEach((form, i) => process.stderr.write(`${i === 0 ? 'usage: ' : '       '}${form}\n`));
      return 2;
    }
    process.stdout.write(`PROOF: not recorded · ${err instanceof Refused ? err.message : `proof.mjs could not complete: ${err?.message ?? String(err)}`}\n`);
    return 3;
  }
}

if (isEntryPoint(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
