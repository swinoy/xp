// ledger.mjs: the receipts a quest leaves, one append-only ledger per clone, and what they add up to.
//
// What only the run produces is recorded by a script the model runs (quest.mjs, gate.mjs, propose.mjs),
// and what only the harness sees by a plugin hook (D39). Both append here, to `xp/receipts.jsonl` in the
// git folder every worktree of a clone shares, outside every working tree, so a receipt is never
// committed. No model prose is stored: a receipt holds kinds, names, numbers and commits, never a sentence
// the model wrote.
//
// Every line is { v: 1, at, kind, quest, session, branch, head } and its kind's own fields:
//
//   start     issue, repo, resumed   quest.mjs start: a quest begins, or an open one for the issue resumes;
//             class                  with the class it plays, where one was named for this quest
//   skill     skill, via             a hook: a stage started, called by the model (`tool`) or typed (`typed`)
//   verdict   verdict                quest.mjs verdict: the challenge's verdict
//   agreed                           a hook: the very next prompt after a refusing verdict was `agree`
//   declined                         a hook: it was anything else
//   gate      result, exit, tree     gate.mjs: green, red, cant-run or none
//   stop      stop                   quest.mjs stop: how the review ended
//   written   backlog                propose.mjs: a finding written down
//   pr        number, url, base      a hook: the pull request `gh pr create` opened
//   end       ended                  a hook: the quest is over, turned in or turned down
//
// `quest` is the id `quest.mjs start` mints, or null where the writer couldn't tell which quest a record
// belongs to. Such a record, like every proof record in `xp/proof.jsonl`, counts for a quest only when its
// branch is the quest's, its time is inside the quest's window, and its commit is an ancestor of the pull
// request's head (`assign`), so a branch name used again can't hand an old quest's records to a new one.
//
// Beside the ledger, two kinds of small file in your Claude configuration folder let a hook find its way
// without running git: `xp/sessions/<session>.json` says which quest a session plays and where its ledger
// is, and `xp/pending/<session>-<what>.json` holds what waits for the next prompt or the end of the turn.
//
// A library: it has no command line.

import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, copyFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export const KINDS = Object.freeze(['start', 'skill', 'verdict', 'agreed', 'declined', 'gate', 'stop', 'written', 'pr', 'end']);
/** The challenge's five verdicts, as `xp:challenge` prints them. */
export const VERDICTS = Object.freeze(['worth doing', 'wrong', 'already done', 'bad assumption', 'too big']);
/** The verdicts that turn the work down. Too big doesn't: it proposes a questline instead. */
export const REFUSING = Object.freeze(['wrong', 'already done', 'bad assumption']);
/** The review's five stops, as `xp:review` prints them, and the three that are done. */
export const STOPS = Object.freeze(['converged', 'needs you', 'cap reached', 'good enough', 'nothing left']);
export const DONE_STOPS = Object.freeze(['converged', 'good enough', 'nothing left']);
/** What a gate run came to: `cant-run` is exit 126 or 127, which checked nothing. */
export const GATE_RESULTS = Object.freeze(['green', 'red', 'cant-run', 'none']);

/** A session id as Claude Code mints it; anything else, such as a variable that was never filled in, isn't one. */
export const isSessionId = (s) => typeof s === 'string' && /^[A-Za-z0-9][A-Za-z0-9-]{7,63}$/.test(s);

/** The ledger in a clone's shared git folder. */
export const ledgerFile = (common) => join(common, 'xp', 'receipts.jsonl');

/** git that answers null instead of throwing, so "no commit yet" and "no branch" stay quiet. */
function git(root, args, env) {
  try {
    const out = execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', timeout: 60_000, stdio: ['ignore', 'pipe', 'pipe'], env: env ?? process.env });
    return String(out).trim();
  } catch {
    return null;
  }
}

/**
 * Where a checkout's records go, and what it stands on: `{ common, ledger, branch, head }`. Null outside a
 * git repo. `branch` is null on a detached HEAD, `head` null before the first commit.
 */
export function placeOf(root) {
  const common = git(root, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  if (!common) return null;
  return {
    common,
    ledger: ledgerFile(common),
    branch: git(root, ['symbolic-ref', '--quiet', '--short', 'HEAD']) || null,
    head: git(root, ['rev-parse', '--verify', '--quiet', 'HEAD']) || null,
  };
}

/**
 * The tree the working tree would be committed as, with `git add -A`: its id, hashed through a copy of the
 * index, so the real index and HEAD never move. Two runs at one commit on different uncommitted work get
 * different trees, and a green run can be matched to the commit it became. A file git lists but can't add
 * is left out, as a commit would leave it: Claude Code's sandbox mounts device files over the dotfiles it
 * keeps out of reach, such as `.bashrc`, and without `--ignore-errors` one of them hid the whole tree (D52).
 * Null where git can't say.
 */
export function fingerprint(root) {
  const index = git(root, ['rev-parse', '--path-format=absolute', '--git-path', 'index']);
  if (!index) return null;
  const copy = join(tmpdir(), `xp-index-${process.pid}-${randomBytes(4).toString('hex')}`);
  try {
    try {
      copyFileSync(index, copy);
    } catch (err) {
      if (err.code !== 'ENOENT') return null; // no index yet: git starts an empty one
    }
    const env = { ...process.env, GIT_INDEX_FILE: copy };
    // 0: all added; 1: added all but the files it couldn't, which --ignore-errors skips; anything else failed.
    const added = spawnSync('git', ['-C', root, 'add', '-A', '--ignore-errors'], { encoding: 'utf8', timeout: 60_000, env, windowsHide: true });
    if (added.error || (added.status !== 0 && added.status !== 1)) return null;
    return git(root, ['write-tree'], env);
  } finally {
    rmSync(copy, { force: true });
    rmSync(`${copy}.lock`, { force: true });
  }
}

/** The quest id `quest.mjs start` mints: `q-<yyyymmdd>-<hhmmss>-<4 hex>`, in UTC. */
export function newQuestId(now = new Date(), hex = randomBytes(2).toString('hex')) {
  const iso = now.toISOString(); // 2026-11-24T15:30:00.000Z
  return `q-${iso.slice(0, 10).replaceAll('-', '')}-${iso.slice(11, 19).replaceAll(':', '')}-${hex}`;
}
export const isQuestId = (s) => typeof s === 'string' && /^q-\d{8}-\d{6}-[0-9a-f]{4}$/.test(s);

/** One receipt, appended as a line of its own; returns the record as written. Throws when it can't write. */
export function append(file, record) {
  if (!KINDS.includes(record?.kind)) throw new Error(`a receipt of kind \`${record?.kind}\` isn't one the ledger keeps`);
  const full = { v: 1, at: new Date().toISOString(), quest: null, session: null, branch: null, head: null, ...record };
  mkdirSync(dirname(file), { recursive: true });
  // One write per line, in append mode: two writers at once each keep their line.
  appendFileSync(file, `${JSON.stringify(full)}\n`);
  return full;
}

/** Every record in a ledger or proof file, oldest first. A line that isn't JSON, or isn't version 1, is skipped. */
export function read(file) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  return text.split(/\r?\n/).flatMap((line) => {
    if (!line.trim()) return [];
    try {
      const r = JSON.parse(line);
      return r && typeof r === 'object' && r.v === 1 ? [r] : [];
    } catch {
      return [];
    }
  });
}

// ---------------------------------------------------------------------------------------------------
// What the receipts add up to
// ---------------------------------------------------------------------------------------------------

/** Kinds written where the work happens, on the quest's own branch, so their branch names it. */
const ON_THE_BRANCH = new Set(['gate', 'stop', 'written', 'pr']);

/**
 * Each quest's state, folded from its receipts in order: a Map from quest id to
 * `{ id, issue, repo, sessions, started, branch, class, verdict, agreed, declined, gates, stops, skills, pr,
 * ended, endedAt, last }`. A quest is open until its `end`. `class` is the one named for it, the latest.
 */
export function fold(records) {
  const quests = new Map();
  for (const r of records) {
    if (!isQuestId(r.quest)) continue;
    let q = quests.get(r.quest);
    if (!q) {
      if (r.kind !== 'start') continue; // a quest exists from its start, never from a stray record
      q = { id: r.quest, issue: r.issue, repo: r.repo, sessions: [], started: r.at, branch: null, class: null, verdict: null, verdictAt: null, agreed: null, declined: null, gates: [], stops: [], skills: [], pr: null, ended: null, endedAt: null, last: r.at };
      quests.set(r.quest, q);
    }
    q.last = r.at;
    if (r.session && !q.sessions.includes(r.session)) q.sessions.push(r.session);
    if (ON_THE_BRANCH.has(r.kind) && r.branch) q.branch = r.branch;
    switch (r.kind) {
      case 'start':
        if (typeof r.class === 'string') q.class = r.class;
        break;
      case 'verdict':
        q.verdict = r.verdict;
        q.verdictAt = r.at;
        q.agreed = null;
        q.declined = null;
        break;
      case 'agreed':
        q.agreed = r.at;
        break;
      case 'declined':
        q.declined = r.at;
        break;
      case 'gate':
        q.gates.push({ at: r.at, result: r.result, exit: r.exit ?? null, branch: r.branch, head: r.head, tree: r.tree ?? null });
        break;
      case 'stop':
        q.stops.push({ at: r.at, stop: r.stop });
        break;
      case 'skill':
        q.skills.push({ at: r.at, skill: r.skill, via: r.via ?? null });
        break;
      case 'pr':
        q.pr = { at: r.at, number: r.number ?? null, url: r.url ?? null, base: r.base ?? null, branch: r.branch };
        break;
      case 'end':
        q.ended = r.ended;
        q.endedAt = r.at;
        break;
      default:
        break;
    }
  }
  return quests;
}

const latest = (list) => list.reduce((a, b) => (!a || Date.parse(b.last) >= Date.parse(a.last) ? b : a), null);
const open = (quests) => [...quests.values()].filter((q) => !q.ended);

/** The open quest for an issue of a repo, the one touched last; null when there is none. */
export function questByIssue(quests, issue, repo) {
  return latest(open(quests).filter((q) => q.issue === issue && (!repo || q.repo === repo)));
}

/** The open quest whose own records name this branch, the one touched last; null when there is none. */
export function questByBranch(quests, branch) {
  return branch ? latest(open(quests).filter((q) => q.branch === branch)) : null;
}

/** The open quest a session plays, the one touched last; null when there is none. */
export function questBySession(quests, session) {
  return session ? latest(open(quests).filter((q) => q.sessions.includes(session))) : null;
}

/**
 * The records that count for a quest (D39): on its branch, inside its window, and at a commit that is an
 * ancestor of the pull request's head. `isAncestor(sha)` answers the last; a record with no commit can't
 * be placed, so it never counts.
 */
export function assign(records, { branch, from, until, isAncestor }) {
  const start = Date.parse(from);
  const end = until ? Date.parse(until) : Infinity;
  return records.filter((r) => {
    const at = Date.parse(r.at);
    return r.branch === branch && at >= start && at <= end && typeof r.head === 'string' && Boolean(isAncestor(r.head));
  });
}

// ---------------------------------------------------------------------------------------------------
// The files a hook reads instead of running git
// ---------------------------------------------------------------------------------------------------

export const sessionFile = (config, session) => join(config, 'xp', 'sessions', `${session}.json`);
export const pendingFile = (config, session, what) => join(config, 'xp', 'pending', `${session}-${what}.json`);

/** Writes a small JSON file through a sibling renamed into place, so a reader never sees half of it. */
export function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  const part = `${file}.${process.pid}-${randomBytes(3).toString('hex')}.part`;
  writeFileSync(part, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(part, file);
}

/** A small JSON file, or null when it isn't there or can't be read. */
export function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}
