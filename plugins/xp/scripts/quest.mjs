#!/usr/bin/env node
// quest.mjs: starts a quest, and records the challenge's verdict and the review's stop as it prints them.
//
//   node quest.mjs start   --root <repo> --issue <n> [--class <class>] --session <id> <<'TITLE'
//   <the issue's title>
//   TITLE
//   node quest.mjs verdict --root <repo> --issue <n> --session <id> --verdict "<verdict>" <<'WHY'
//   <why, on one line>
//   WHY
//   node quest.mjs stop    --root <repo> --session <id> --stop "<stop>" <<'WHY'
//   <why, on one line>
//   WHY
//   node quest.mjs status  --root <repo> --issue <n>
//
// START mints the quest's id, `q-<yyyymmdd>-<hhmmss>-<4 hex>`, records it in the clone's ledger
// (ledger.mjs), and notes which quest this session plays, so a hook can find it without running git. An
// open quest for the same issue resumes instead of starting again: same id, a new start receipt, and the
// stage it goes on from, worked out from its receipts and its branch, never from a score:
//
//   QUEST: #12 · resumed · q-20261124-153000-a1b2 · open since 2026-11-24 15:30 UTC
//   NEXT: docs · feat/12-dark-mode holds 1 commit from the gate stage
//   BRANCH: feat/12-dark-mode · 1 commit ahead of origin/main
//   WORKTREE: <the worktree that holds the branch, where there is one>
//
// Then START prints the class's stops and the run's header, the first lines of the quest's map, in the
// words of your flavour (off, then on):
//
//   WAITS: plan, gate, push
//   #12 · add a dark-mode toggle
//   waits after the plan, after the gate and at the push · 2 review rounds · this quest only
//
//   WAITS: plan, gate, push
//   QUEST #12 · add a dark-mode toggle · 🛡️ knight · this quest only
//
// The class (D42) is the one `--class` names, played for this quest only; for a quest it resumes, the one
// named when it began, where one was; otherwise your preferences'. A class named for the quest goes in its
// start receipt, so every stage's facts read with `--session` plays it too, and the session's note keeps
// the class played for the hooks. The title comes on stdin, as a why does below, and is printed and noted
// but never put in a receipt.
//
// Quests start only here, which `/xp:quest` runs.
//
// VERDICT and STOP print exactly the line the skill prints, `VERDICT: <verdict> · <why>` and
// `STOP: <stop> · <why>`, then record it, so the print and the receipt can't disagree. The why is printed
// and never stored: a receipt keeps no prose. It comes on stdin, in a quoted heredoc, because a sentence
// about code carries backticks and dollar signs, which run inside a double-quoted argument. A verdict
// counts for the open quest for its issue; a stop for the open quest on the branch, or else the
// session's. A verdict that turns the work down also notes that this session's next prompt answers it.
//
// STATUS prints the open quest for an issue as JSON: what its receipts say so far, where its work is, and
// the stage it would go on from.
//
// The session's id reaches this script as `--session "${CLAUDE_SESSION_ID}"`, which Claude Code fills into
// a skill's text, since the shell a skill runs in has none of the session's variables.
//
// UNDER CLAUDE CODE'S SANDBOX (D53) the shell can write the ledger, in the clone's git folder, but not your
// configuration folder, where START's note and a refusing VERDICT's note go. Those two notes are then left
// to xp's hook, which runs outside the sandbox and calls `noteAfter` once the command is done: it writes the
// same notes from the ledger this script just wrote, your preferences and the call itself, never from a file
// the shell wrote. So a note that can't be written here is no failure, and the run goes on recorded.
//
// Exit codes:
//   0  printed and recorded
//   1  a mistake in the call: an unknown argument, a flag without its value, no why, a verdict or stop
//      that isn't one of the five
//   2  no facts for this repo (start and status): /xp:setup sets them up
//   3  refused: not a git repo, or facts the reader refused
//   4  printed but not recorded: no session id, no open quest, or a ledger that couldn't be written. The run
//      goes on, unrecorded. A verdict or a stop that meets an unexpected error exits 4 too; a start or a
//      status, 3.

import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

import { isEntryPoint } from './entry.mjs';
import { Absent, PLAYABLE, Refused, absentMessage, configDir, iconOf, preferredClass, readPreferences, readProjectFacts, sayFor, settingsFor } from './facts.mjs';
import {
  DONE_STOPS,
  REFUSING,
  STOPS,
  VERDICTS,
  append,
  fold,
  isSessionId,
  newQuestId,
  pendingFile,
  placeOf,
  questByBranch,
  questByIssue,
  questBySession,
  read,
  readJson,
  sessionFile,
  writeJson,
} from './ledger.mjs';

/** A mistake in the call (exit 1). */
export class Usage extends Error {}
/** Printed, but not recorded (exit 4). */
export class Unrecorded extends Error {}

const SYNOPSIS = [
  'quest.mjs start   --root <repo> --issue <n> [--class <class>] --session <id> <<\'TITLE\'',
  'quest.mjs verdict --root <repo> --issue <n> --session <id> --verdict "<verdict>" <<\'WHY\'',
  'quest.mjs stop    --root <repo> --session <id> --stop "<stop>" <<\'WHY\'',
  'quest.mjs status  --root <repo> --issue <n>',
];

const FLAGS = {
  start: ['--root', '--issue', '--class', '--session'],
  verdict: ['--root', '--issue', '--session', '--verdict'],
  stop: ['--root', '--session', '--stop'],
  status: ['--root', '--issue'],
};
const REQUIRED = { start: ['--root', '--issue'], verdict: ['--root', '--issue', '--verdict'], stop: ['--root', '--stop'], status: ['--root', '--issue'] };

/** The call, read from argv: `{ command, root, issue, session, verdict, stop }`. Throws `Usage` on a mistake. */
export function parseArgs(argv) {
  const [command, ...rest] = argv;
  if (!Object.hasOwn(FLAGS, command ?? '')) throw new Usage(command ? `unknown command \`${command.slice(0, 40)}\`` : 'no command: start, verdict, stop or status');
  const given = {};
  for (let i = 0; i < rest.length; i++) {
    const tok = rest[i];
    if (!FLAGS[command].includes(tok)) throw new Usage(`\`${command}\` takes no \`${tok.length > 40 ? `${tok.slice(0, 40)}…` : tok}\``);
    const v = rest[i + 1];
    if (v === undefined || v.startsWith('--')) throw new Usage(`\`${tok}\` needs a value`);
    if (Object.hasOwn(given, tok)) throw new Usage(`\`${tok}\` was given twice: which one did you mean?`);
    given[tok] = v;
    i++;
  }
  for (const flag of REQUIRED[command]) if (!Object.hasOwn(given, flag)) throw new Usage(`\`${command}\` needs \`${flag}\``);
  const out = { command, root: given['--root'], session: given['--session'] ?? null };
  if (Object.hasOwn(given, '--issue')) {
    if (!/^#?[1-9]\d{0,8}$/.test(given['--issue'])) throw new Usage('`--issue` takes an issue number, such as 12');
    out.issue = Number(given['--issue'].replace('#', ''));
  }
  if (Object.hasOwn(given, '--class')) {
    out.klass = PLAYABLE.find((c) => c === given['--class'].trim().toLowerCase());
    if (!out.klass) throw new Usage(`\`--class\` is one of: ${PLAYABLE.join(', ')}`);
  }
  if (command === 'verdict') {
    out.verdict = VERDICTS.find((v) => v === given['--verdict'].trim().toLowerCase());
    if (!out.verdict) throw new Usage(`\`--verdict\` is one of: ${VERDICTS.join(', ')}`);
  }
  if (command === 'stop') {
    out.stop = STOPS.find((s) => s === given['--stop'].trim().toLowerCase());
    if (!out.stop) throw new Usage(`\`--stop\` is one of: ${STOPS.join(', ')}`);
  }
  return out;
}

/** The why, from stdin: one line of at most 300 characters. Throws `Usage` when there is none. */
export function readWhy(text) {
  const why = String(text ?? '').trim();
  if (!why) throw new Usage('the why is required, on stdin, in a quoted heredoc');
  if (!/^[^\u0000-\u001F\u007F]{1,300}$/.test(why)) throw new Usage('the why must be one line of at most 300 characters, with no control characters');
  return why;
}

/** The repo a quest belongs to, as the save file keys it: `github:<owner>/<name>` where origin is GitHub. */
export function repoOf(root, common) {
  let url = '';
  try {
    url = String(execFileSync('git', ['-C', root, 'config', '--get', 'remote.origin.url'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })).trim();
  } catch {
    // no origin
  }
  const gh = /github\.com[:/]+([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(url);
  if (gh) return `github:${gh[1]}/${gh[2]}`.toLowerCase();
  if (url) return `git:${url.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^@/]*@/i, '$1')}`;
  return `local:${common}`;
}

/** The facts must be there for a quest to start: Absent and Refused pass through to their exit codes. */
const requireFacts = (root) => readProjectFacts(root).facts;

function placeOrRefuse(root) {
  const place = placeOf(root);
  if (!place) throw new Refused(`\`${root}\` is not inside a git repo, so there is no ledger to record in`);
  return place;
}

/** The title from stdin: its first line, without control characters, at most 100 characters. */
export function readTitle(text) {
  const first = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? '';
  const clean = first.replace(/[\u0000-\u001F\u007F]/g, '');
  return [...clean].length > 100 ? `${[...clean].slice(0, 99).join('')}…` : clean;
}

/**
 * The lines START ends with: the checkpoints this class waits at, then the run's header, in the flavour's
 * words: `QUEST #12 · <title> · 🛡️ knight` with flavour on, and off, the title over the class's plain line.
 */
export function headerLines({ issue, title, settings, say }) {
  const waits = Object.entries(settings.waits).filter(([, on]) => on).map(([at]) => at);
  const only = settings.from === 'quest' ? ' · this quest only' : '';
  const named = title ? `#${issue} · ${title}` : `#${issue}`;
  const header = say.flavour === 'on' ? [`${say.quest} ${named} · ${say.class}${only}`] : [named, `${settings.plain}${only}`];
  return [`WAITS: ${waits.join(', ')}`, ...header];
}

/** The class a quest plays, and its settings: the one named for the quest, else your preferences'. */
export function playing(named, prefs) {
  const played = named ? { class: named, from: 'quest' } : preferredClass(prefs);
  return { played, settings: settingsFor(played.class, prefs.preferences, played.from) };
}

/** The session's note: which quest it plays, where its ledger is, and the class it plays, for the hooks and the status line. */
export function sessionNote({ session, id, issue, repo, root, place, played, settings, title, now }) {
  return { v: 1, session, quest: id, issue, repo, root, common: place.common, ledger: place.ledger, class: played.class, from: played.from, icon: iconOf(played.class), plain: settings.plain, title, at: now.toISOString() };
}

/** The note that this session's next prompt answers a refusing verdict. */
export function refusalNote({ session, quest, issue, ledger, verdict: said, played, now }) {
  return { v: 1, kind: 'refusal', session, quest: quest.id, issue, repo: quest.repo, ledger, verdict: said, class: played, at: now.toISOString() };
}

/** The class this session's note says it plays for `quest`, where it names one. */
function playedFor(config, session, quest) {
  const note = readJson(sessionFile(config, session));
  return note?.quest === quest.id && PLAYABLE.includes(note.class) ? note.class : null;
}

/**
 * Starts a quest, or resumes the open one for the issue, with what comes next and where the work is, then
 * the class's stops and the run's header. Returns the lines printed; throws Unrecorded, whose message is
 * every line to print.
 */
export function start({ root, issue, session, klass = null, title = '' }, { config = configDir(), now = new Date() } = {}) {
  const facts = requireFacts(root);
  const place = placeOrRefuse(root);
  const prefs = readPreferences(config);
  const repo = repoOf(root, place.common);
  const quests = fold(read(place.ledger));
  const open = questByIssue(quests, issue, repo);
  const { played, settings } = playing(klass ?? open?.class ?? null, prefs);
  const header = headerLines({ issue, title, settings, say: sayFor(prefs.preferences.flavour, settings) });
  const unrecorded = (why) => new Unrecorded([`QUEST: #${issue} · not recorded · ${why}`, ...header].join('\n'));
  if (!isSessionId(session)) throw unrecorded('no session id reached this command, so nothing can find this quest later');
  const id = open?.id ?? newQuestId(now);
  try {
    append(place.ledger, { at: now.toISOString(), kind: 'start', quest: id, session, branch: place.branch, head: place.head, issue, repo, resumed: Boolean(open), ...(klass ? { class: klass } : {}) });
  } catch (err) {
    throw unrecorded(`the ledger couldn't be written (${err.code ?? err.message})`);
  }
  let lines = [`QUEST: #${issue} · started · ${id}`];
  if (open) {
    const work = workOf(root, open, facts.base_branch);
    lines = [`QUEST: #${issue} · resumed · ${id} · open since ${open.started.slice(0, 16).replace('T', ' ')} UTC`, ...resumeLines(work, nextOf(open, work))];
  }
  try {
    writeJson(sessionFile(config, session), sessionNote({ session, id, issue, repo, root, place, played, settings, title, now }));
  } catch {
    // Under Claude Code's sandbox your configuration folder can't be written: xp's hook writes the note (D53).
  }
  return [...lines, ...header].join('\n');
}

/** The open quest a verdict for `issue` counts for: the one this session plays, where it is that issue's, else the issue's. */
function verdictQuest(quests, session, issue, repo) {
  const mine = questBySession(quests, session);
  return mine?.issue === issue ? mine : questByIssue(quests, issue, repo);
}

/** Records the challenge's verdict for the open quest of its issue. Returns nothing; throws Unrecorded. */
export function verdict({ root, issue, session, verdict: said }, { config = configDir(), now = new Date() } = {}) {
  const place = placeOrRefuse(root);
  const quest = verdictQuest(fold(read(place.ledger)), session, issue, repoOf(root, place.common));
  if (!quest) throw new Unrecorded(`not recorded: no quest is open for #${issue} here (a quest starts with /xp:quest)`);
  try {
    append(place.ledger, { at: now.toISOString(), kind: 'verdict', quest: quest.id, session: isSessionId(session) ? session : null, branch: place.branch, head: place.head, verdict: said });
  } catch (err) {
    throw new Unrecorded(`not recorded: the ledger couldn't be written (${err.code ?? err.message})`);
  }
  if (!isSessionId(session)) {
    if (REFUSING.includes(said)) throw new Unrecorded('recorded, but with no session id the reply to it can\'t be');
    return;
  }
  const pending = pendingFile(config, session, 'refusal');
  try {
    if (REFUSING.includes(said)) writeJson(pending, refusalNote({ session, quest, issue, ledger: place.ledger, verdict: said, played: playedFor(config, session, quest), now }));
    else rmSync(pending, { force: true });
  } catch {
    // Under Claude Code's sandbox your configuration folder can't be written: xp's hook writes the note (D53).
  }
}

/**
 * The `start` or `verdict` call in a shell command, from its simple commands as the guard's reader gives
 * them (`{ words, docs }`, `docs` the bodies of its here-documents): `{ command, dir, root, issue, title }`,
 * with what the line set put into its words and `dir` the folder a folder change before it named, or null.
 */
export function callIn(commands) {
  const vars = {};
  let dir = null;
  for (const { words: all, docs } of commands) {
    if (all.length === 1 && /^[A-Za-z_]\w*=/.test(all[0])) {
      const at = all[0].indexOf('=');
      vars[all[0].slice(0, at)] = all[0].slice(at + 1);
      continue;
    }
    let words = all.map((w) => w.replace(/\$\{([A-Za-z_]\w*)\}|\$([A-Za-z_]\w*)/g, (m, a, b) => vars[a ?? b] ?? m));
    while (words.length && /^[A-Za-z_]\w*=/.test(words[0])) words = words.slice(1);
    const prog = (words[0] ?? '').split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, '');
    if (['cd', 'pushd', 'set-location', 'sl', 'push-location'].includes(prog)) {
      const to = words.slice(1).find((w) => !w.startsWith('-'));
      if (to) dir = to;
      continue;
    }
    if (prog !== 'node' || !/(?:^|[\\/])quest\.mjs$/.test(words[1] ?? '')) continue;
    const [, , command, ...rest] = words;
    if (command !== 'start' && command !== 'verdict') return null;
    const value = (flag) => {
      const i = rest.indexOf(flag);
      return i >= 0 && i + 1 < rest.length ? rest[i + 1] : null;
    };
    const issue = /^#?[1-9]\d{0,8}$/.test(value('--issue') ?? '') ? Number(value('--issue').replace('#', '')) : null;
    return { command, dir, root: value('--root'), issue, title: docs[0] ?? '' };
  }
  return null;
}

/**
 * After a `start` or a `verdict` ran, the notes it writes in your configuration folder, written by xp's hook
 * where the script couldn't (D53). Every field comes from the ledger at `root`, your preferences and the call:
 * the quest `start` printed must be open there with this session in it, and a refusing verdict must be the
 * last one this session recorded for it. A note that is already there, as the script wrote it, stays.
 * Returns what it wrote, `note` or `refusal`, or null.
 */
export function noteAfter({ command, root, issue, session, title = '', stdout = '' }, { config = configDir(), now = new Date() } = {}) {
  if (!isSessionId(session)) return null;
  const place = placeOf(root);
  if (!place) return null;
  const records = read(place.ledger);
  const quests = fold(records);
  if (command === 'start') {
    const printed = /^QUEST: #(\d+) · (?:started|resumed) · (q-\d{8}-\d{6}-[0-9a-f]{4})/m.exec(stdout);
    const quest = printed ? quests.get(printed[2]) : null;
    if (!quest || quest.ended || quest.issue !== Number(printed[1]) || !quest.sessions.includes(session)) return null;
    const file = sessionFile(config, session);
    if (readJson(file)?.quest === quest.id) return null;
    const { played, settings } = playing(quest.class, readPreferences(config));
    writeJson(file, sessionNote({ session, id: quest.id, issue: quest.issue, repo: quest.repo, root, place, played, settings, title: readTitle(title), now }));
    return 'note';
  }
  const said = /^VERDICT: (.+?) · /m.exec(stdout)?.[1];
  const quest = said && issue ? verdictQuest(quests, session, issue, repoOf(root, place.common)) : null;
  const last = quest ? records.filter((r) => r.kind === 'verdict' && r.quest === quest.id).at(-1) : null;
  if (!last || last.verdict !== said || last.session !== session) return null;
  const file = pendingFile(config, session, 'refusal');
  if (!REFUSING.includes(said)) {
    rmSync(file, { force: true });
    return null;
  }
  const have = readJson(file);
  if (have?.quest === quest.id && have.verdict === said) return null;
  writeJson(file, refusalNote({ session, quest, issue, ledger: place.ledger, verdict: said, played: playedFor(config, session, quest), now }));
  return 'refusal';
}

/** Records the review's stop for the open quest on this branch, or else this session's. Throws Unrecorded. */
export function stop({ root, session, stop: said }, { now = new Date() } = {}) {
  const place = placeOrRefuse(root);
  const quests = fold(read(place.ledger));
  const quest = questByBranch(quests, place.branch) ?? questBySession(quests, session);
  if (!quest) throw new Unrecorded(`not recorded: no quest is open for ${place.branch ? `\`${place.branch}\`` : 'this checkout'} or this session (a quest starts with /xp:quest)`);
  try {
    append(place.ledger, { at: now.toISOString(), kind: 'stop', quest: quest.id, session: isSessionId(session) ? session : null, branch: place.branch, head: place.head, stop: said });
  } catch (err) {
    throw new Unrecorded(`not recorded: the ledger couldn't be written (${err.code ?? err.message})`);
  }
}

/**
 * The stage a resumed quest goes on from, worked out from its receipts and its branch, never from a
 * score: `{ next, why }`. `branch` is the quest's branch, `exists` whether it is there, `ahead` how many
 * commits it holds beyond the base.
 */
export function nextOf(quest, { branch, exists, ahead }) {
  const skills = quest.skills ?? [];
  const ran = (name, after = 0) => skills.some((s) => s.skill === name && Date.parse(s.at) > after);
  const commits = `${ahead} commit${ahead === 1 ? '' : 's'}`;
  if (quest.pr) return { next: 'turned in', why: `its pull request${quest.pr.number ? ` #${quest.pr.number}` : ''} is open` };
  if (!quest.verdict) return { next: 'challenge', why: 'no verdict was given yet' };
  if (quest.verdict !== 'worth doing') return { next: 'challenge', why: `the last verdict was ${quest.verdict}, so the challenge reads the issue again` };
  if (!exists) return { next: 'plan', why: `the verdict was worth doing, and no branch for it is there yet` };
  if (!ahead) return { next: 'build', why: `${branch} is there with nothing committed on it yet` };
  const stop = quest.stops.at(-1);
  if (stop && DONE_STOPS.includes(stop.stop)) {
    return ran('simplify', Date.parse(stop.at))
      ? { next: 'turn-in', why: `the review ended ${stop.stop}, and its cleanups ran` }
      : { next: 'after the review', why: `the review ended ${stop.stop}` };
  }
  if (stop) return { next: 'review', why: `the review stopped at ${stop.stop}: another round, or turning it in as it stands, is the user's call` };
  if (ran('xp:review')) return { next: 'review', why: 'a review began and named no stop' };
  if (ran('xp:sync')) return { next: 'review', why: 'the base was merged in' };
  if (ran('xp:docs')) return { next: 'sync', why: 'the docs stage ran' };
  return { next: 'docs', why: `${branch} holds ${commits} from the gate stage` };
}

/** git's answer, or null. */
function ask(root, args) {
  try {
    return String(execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })).trim();
  } catch {
    return null;
  }
}

/**
 * Where a quest's work is: its branch (the one its own receipts name, else the one branch named for its
 * issue), whether that branch is there, how far ahead of the base, and the worktree that holds it.
 */
export function workOf(root, quest, base) {
  let branch = quest.branch;
  if (!branch) {
    const named = ask(root, ['for-each-ref', '--sort=-committerdate', '--format=%(refname:short)', `refs/heads/feat/${quest.issue}-*`, `refs/heads/fix/${quest.issue}-*`]);
    branch = named ? named.split(/\r?\n/)[0] || null : null;
  }
  const exists = Boolean(branch && ask(root, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]));
  const baseRef = [`refs/remotes/origin/${base}`, `refs/heads/${base}`].find((ref) => ask(root, ['rev-parse', '--verify', '--quiet', ref]));
  const ahead = exists && baseRef ? Number(ask(root, ['rev-list', '--count', `${baseRef}..refs/heads/${branch}`]) ?? 0) : 0;
  let worktree = null;
  if (exists) {
    for (const entry of (ask(root, ['worktree', 'list', '--porcelain']) ?? '').split(/\r?\n\r?\n/)) {
      const rows = entry.split(/\r?\n/);
      if (rows.includes(`branch refs/heads/${branch}`)) worktree = rows.find((l) => l.startsWith('worktree '))?.slice('worktree '.length) ?? null;
    }
  }
  return { branch, exists, ahead, base: baseRef ?? null, worktree };
}

/** The lines `start` adds for a quest it resumes: what comes next, and where the work is. */
function resumeLines(work, next) {
  const lines = [`NEXT: ${next.next} · ${next.why}`];
  if (work.exists) lines.push(`BRANCH: ${work.branch} · ${work.ahead} commit${work.ahead === 1 ? '' : 's'} ahead of ${work.base?.replace(/^refs\/(?:remotes\/|heads\/)/, '') ?? 'the base'}`);
  if (work.worktree) lines.push(`WORKTREE: ${work.worktree}`);
  return lines;
}

/** The open quest for an issue, as its receipts tell it, with the stage it would go on from. */
export function status({ root, issue }) {
  const { facts } = readProjectFacts(root);
  const place = placeOrRefuse(root);
  const repo = repoOf(root, place.common);
  const quest = questByIssue(fold(read(place.ledger)), issue, repo);
  if (!quest) return { issue, repo, ledger: place.ledger, quest: null };
  const work = workOf(root, quest, facts.base_branch);
  return { issue, repo, ledger: place.ledger, quest, work, ...nextOf(quest, work) };
}

function main(argv) {
  let call;
  try {
    call = parseArgs(argv);
    const root = resolve(call.root);
    let isDir = false;
    try {
      isDir = statSync(root).isDirectory();
    } catch {
      // not there: said below
    }
    if (!isDir) throw new Usage(`\`--root\` names ${root}, which is not a folder`);
    call.root = root;
    if (call.command === 'verdict' || call.command === 'stop') {
      const why = readWhy(process.stdin.isTTY ? '' : readFileSync(0, 'utf8'));
      // Printed first, whatever happens to the record: the line is the skill's report.
      process.stdout.write(call.command === 'verdict' ? `VERDICT: ${call.verdict} · ${why}\n` : `STOP: ${call.stop} · ${why}\n`);
      if (call.command === 'verdict') verdict(call);
      else stop(call);
      return 0;
    }
    if (call.command === 'start') {
      call.title = readTitle(process.stdin.isTTY ? '' : readFileSync(0, 'utf8'));
      process.stdout.write(`${start(call)}\n`);
      return 0;
    }
    process.stdout.write(`${JSON.stringify(status(call), null, 2)}\n`);
    return 0;
  } catch (err) {
    if (err instanceof Usage) {
      process.stderr.write(`quest.mjs: ${err.message}\n`);
      SYNOPSIS.forEach((form, i) => process.stderr.write(`${i === 0 ? 'usage: ' : '       '}${form}\n`));
      return 1;
    }
    if (err instanceof Unrecorded) {
      (call?.command === 'start' ? process.stdout : process.stderr).write(`${err.message}\n`);
      return 4;
    }
    if (err instanceof Absent) {
      process.stderr.write(`${absentMessage(err)}\n`);
      return 2;
    }
    if (err instanceof Refused) {
      process.stderr.write(`${err.message}\n`);
      return 3;
    }
    process.stderr.write(`quest.mjs could not complete: ${err?.message ?? String(err)}\n`);
    // A verdict or a stop was printed before the record failed, and the run goes on; a start or a status wasn't.
    return call?.command === 'verdict' || call?.command === 'stop' ? 4 : 3;
  }
}

if (isEntryPoint(import.meta.url)) process.exitCode = main(process.argv.slice(2));
