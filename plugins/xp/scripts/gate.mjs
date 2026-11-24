#!/usr/bin/env node
// gate.mjs: runs the repo's gate, the one command its facts name, and records the run.
//
//   node gate.mjs --root <repo> [--session <id>]
//
// The gate skill runs this rather than the command itself, so every gate run is recorded by a script
// (D39), and a gate the guard would stop never runs: the `gate` fact is the one value xp executes, and
// it is re-checked here with the guard's own `decideCommand`, as the proof script checks a test command.
//
// The command runs in the checkout's top folder, through the shell a skill's commands use (Git Bash's
// bash on Windows where it is there; elsewhere the platform's own), with its whole output in a log file of
// its own in the temp folder, since every session on a machine shares that folder. Then it prints:
//
//   GATE ROOT: <the checkout's top folder>
//   GATE: <the command>
//   <the last 40 lines of its output>
//   GATE LOG: <the log file>
//   GATE EXIT: <the command's own exit code>
//
// The receipt holds the result (green; red; cant-run for exit 126 or 127, which checked nothing; none for
// `gate: none`), the exit code, the branch, the commit and the working tree's fingerprint. Never the output.
// A receipt that can't be written is said on stderr, and the gate's result stands.
//
// Exit codes:
//   0  green: the gate passed
//   1  not green: the gate failed, or couldn't run here (126 or 127, which GATE EXIT shows)
//   2  a mistake in the call
//   3  refused, and nothing ran: no facts, facts the reader refused, a gate the guard would stop, or not a
//      git repo
//   4  the facts say `gate: none`: nothing ran, and the work is unverified

import { spawnSync } from 'node:child_process';
import { closeSync, openSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

import { decideCommand } from '../hooks/guard.mjs';
import { isEntryPoint } from './entry.mjs';
import { Absent, Refused, absentMessage, configDir, readProjectFacts } from './facts.mjs';
import { append, fingerprint, fold, isSessionId, placeOf, questByBranch, read, readJson, sessionFile } from './ledger.mjs';

/** A mistake in the call (exit 2). */
export class Usage extends Error {}

const SYNOPSIS = 'gate.mjs --root <repo> [--session <id>]';
const TAIL = 40;

/** The call, read from argv: `{ root, session }`. Throws `Usage` on a mistake. */
export function parseArgs(argv) {
  const out = { root: undefined, session: undefined };
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok !== '--root' && tok !== '--session') throw new Usage(`unknown argument \`${tok.length > 40 ? `${tok.slice(0, 40)}…` : tok}\``);
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) throw new Usage(`\`${tok}\` needs a value`);
    const key = tok.slice(2);
    if (out[key] !== undefined) throw new Usage(`\`${tok}\` was given twice: which one did you mean?`);
    out[key] = v;
    i++;
  }
  if (out.root === undefined || !out.root.trim()) throw new Usage('`--root` is required: the checkout whose gate runs');
  return out;
}

/** What a gate's exit code means: green, red, or cant-run for 126 and 127, which checked nothing. */
export const resultOf = (exit) => (exit === 0 ? 'green' : exit === 126 || exit === 127 ? 'cant-run' : 'red');

/** The last `n` lines of a text, without a trailing empty one. */
export function tailOf(text, n = TAIL) {
  const rows = text.replace(/\r?\n$/, '').split(/\r?\n/);
  return rows.slice(-n).join('\n');
}

/** The quest a gate run belongs to: the session's, where its note names an open one, else the branch's. */
function questFor(place, session, config) {
  const quests = fold(read(place.ledger));
  const note = isSessionId(session) ? readJson(sessionFile(config, session)) : null;
  const mine = note?.quest ? quests.get(note.quest) : null;
  if (mine && !mine.ended) return mine.id;
  return questByBranch(quests, place.branch)?.id ?? null;
}

/** Records a gate run; returns null, or why it couldn't be recorded. */
function record(place, fields, session, config) {
  try {
    append(place.ledger, { kind: 'gate', quest: questFor(place, session, config), session: isSessionId(session) ? session : null, branch: place.branch, head: place.head, ...fields });
    return null;
  } catch (err) {
    return err.code ?? err.message;
  }
}

/**
 * Runs the gate in `root` and records it. Returns `{ code, lines }`: the exit code for this script and the
 * lines it prints. Throws Absent or Refused before anything runs.
 */
export function gate({ root, session }, { env = process.env, platform = process.platform, config = configDir(env) } = {}) {
  const { facts } = readProjectFacts(root);
  const place = placeOf(root);
  if (!place) throw new Refused(`\`${root}\` is not inside a git repo, so the gate has nowhere to run`);
  const top = spawnSync('git', ['-C', root, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' }).stdout?.trim() || root;
  const lines = [`GATE ROOT: ${top}`];
  if (facts.gate === 'none') {
    const unrecorded = record(place, { result: 'none', exit: null, tree: null }, session, config);
    lines.push('GATE: none · this repo configures no gate (`gate: none`), so nothing ran and the work is unverified');
    return { code: 4, lines, unrecorded };
  }
  const stopped = decideCommand(facts.gate);
  if (stopped) {
    throw new Refused(`the guard would ${stopped.decision === 'deny' ? 'deny' : 'ask about'} this gate command, so nothing ran: ${stopped.reason} Fix the \`gate\` fact (/xp:setup asks it again).`);
  }
  const tree = fingerprint(top);
  const log = join(tmpdir(), `xp-gate-${randomBytes(6).toString('hex')}.log`);
  const fd = openSync(log, 'wx');
  let run;
  try {
    // Git Bash's bash on Windows, found on its PATH; elsewhere Node's default, /bin/sh or cmd.exe.
    const shell = platform === 'win32' && env.MSYSTEM ? 'bash' : true;
    run = spawnSync(facts.gate, { cwd: top, shell, stdio: ['ignore', fd, fd], env, windowsHide: true });
  } finally {
    closeSync(fd);
  }
  if (run.error) throw new Refused(`the gate could not be started: ${run.error.message}`);
  const exit = run.status ?? run.signal;
  const output = readFileSync(log, 'utf8');
  lines.push(`GATE: ${facts.gate}`);
  if (output.trim()) lines.push(tailOf(output));
  lines.push(`GATE LOG: ${log}`, `GATE EXIT: ${exit}`);
  const result = typeof exit === 'number' ? resultOf(exit) : 'red';
  const unrecorded = record(place, { result, exit, tree }, session, config);
  return { code: result === 'green' ? 0 : 1, lines, unrecorded };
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
    const { code, lines, unrecorded } = gate({ root, session: call.session });
    process.stdout.write(`${lines.join('\n')}\n`);
    if (unrecorded) process.stderr.write(`gate.mjs: the run wasn't recorded (${unrecorded}); its result stands\n`);
    return code;
  } catch (err) {
    if (err instanceof Usage) {
      process.stderr.write(`gate.mjs: ${err.message}\nusage: ${SYNOPSIS}\n`);
      return 2;
    }
    if (err instanceof Absent) {
      process.stdout.write(`GATE: not run · ${absentMessage(err)}\n`);
      return 3;
    }
    process.stdout.write(`GATE: not run · ${err instanceof Refused ? err.message : `gate.mjs could not complete: ${err?.message ?? String(err)}`}\n`);
    return 3;
  }
}

if (isEntryPoint(import.meta.url)) process.exitCode = main(process.argv.slice(2));
