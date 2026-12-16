// The receipts ledger, plugins/xp/scripts/ledger.mjs: one append-only file per clone, what its records add
// up to for each quest, and which proof records count for one (D39). Pure functions where it can be, and
// throwaway repos for the parts that ask git.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import {
  DONE_STOPS,
  KINDS,
  REFUSING,
  STOPS,
  VERDICTS,
  append,
  assign,
  fingerprint,
  fold,
  isQuestId,
  isSessionId,
  newQuestId,
  placeOf,
  questByBranch,
  questByIssue,
  questBySession,
  read,
  readJson,
  writeJson,
} from '../plugins/xp/scripts/ledger.mjs';
import { commitAll, fixtureRepo, git } from './lib/repo.mjs';

const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
const scratch = () => {
  const d = mkdtempSync(join(tmpdir(), 'xp-ledger-'));
  made.push(d);
  return d;
};

const SESSION = '0f8a2c4e-1b3d-4e5f-8a9b-0c1d2e3f4a5b';
const at = (minute) => `2026-11-24T10:${String(minute).padStart(2, '0')}:00.000Z`;

describe('ledger.mjs: the names it keeps', () => {
  it('has the ten kinds, the five verdicts and stops, and which of them refuse or are done', () => {
    assert.deepEqual(KINDS, ['start', 'skill', 'verdict', 'agreed', 'declined', 'gate', 'stop', 'written', 'pr', 'end']);
    assert.deepEqual(VERDICTS, ['worth doing', 'wrong', 'already done', 'bad assumption', 'too big']);
    assert.deepEqual(REFUSING, ['wrong', 'already done', 'bad assumption'], 'too big proposes a questline, so it refuses nothing');
    assert.deepEqual(STOPS.toSorted(), ['cap reached', 'converged', 'good enough', 'needs you', 'nothing left']);
    assert.deepEqual(DONE_STOPS, ['converged', 'good enough', 'nothing left']);
  });

  it('mints a quest id as q-<yyyymmdd>-<hhmmss>-<4 hex>, in UTC', () => {
    assert.equal(newQuestId(new Date('2026-11-24T15:30:07.123Z'), 'a1b2'), 'q-20261124-153007-a1b2');
    assert.ok(isQuestId(newQuestId()));
    for (const bad of ['q-2026-153007-a1b2', 'q-20261124-153007-A1B2', 'x', null]) assert.equal(isQuestId(bad), false, String(bad));
  });

  it('takes a session id as Claude Code mints it, and nothing that was never filled in', () => {
    assert.ok(isSessionId(SESSION));
    for (const bad of ['', '${CLAUDE_SESSION_ID}', '../../x', 'a b', undefined]) assert.equal(isSessionId(bad), false, String(bad));
  });
});

describe('ledger.mjs: appending and reading', () => {
  it('appends one line per receipt with the common fields, and reads them back oldest first', () => {
    const file = join(scratch(), 'xp', 'receipts.jsonl');
    const first = append(file, { kind: 'start', quest: 'q-20261124-100000-aaaa', issue: 7, repo: 'github:demo/todo' });
    append(file, { kind: 'gate', quest: 'q-20261124-100000-aaaa', branch: 'feat/7-x', head: 'abc', result: 'red', exit: 1 });
    for (const key of ['v', 'at', 'kind', 'quest', 'session', 'branch', 'head']) assert.ok(Object.hasOwn(first, key), `every receipt has ${key}`);
    assert.equal(first.v, 1);
    assert.equal(first.session, null, 'a field the writer left out is null, never missing');
    assert.ok(Date.parse(first.at));
    const back = read(file);
    assert.deepEqual(back.map((r) => r.kind), ['start', 'gate']);
    assert.equal(readFileSync(file, 'utf8').split('\n').filter(Boolean).length, 2);
  });

  it('refuses a kind it does not keep, and writes nothing', () => {
    const file = join(scratch(), 'receipts.jsonl');
    assert.throws(() => append(file, { kind: 'score' }), /isn't one the ledger keeps/);
    assert.deepEqual(read(file), []);
  });

  it('skips a line that is not JSON, or not version 1, rather than trust it', () => {
    const file = join(scratch(), 'receipts.jsonl');
    writeFileSync(file, `{not json\n${JSON.stringify({ v: 2, kind: 'start' })}\n${JSON.stringify({ v: 1, kind: 'end' })}\n\n`);
    assert.deepEqual(read(file).map((r) => r.kind), ['end']);
    assert.deepEqual(read(join(scratch(), 'none.jsonl')), [], 'a ledger not yet written is empty');
  });
});

describe('ledger.mjs: what the receipts add up to', () => {
  const Q = 'q-20261124-100000-aaaa';
  const R = 'q-20261124-110000-bbbb';
  const records = [
    { v: 1, at: at(0), kind: 'gate', quest: Q, branch: 'feat/7-x', result: 'red' }, // before its start: not part of it
    { v: 1, at: at(1), kind: 'start', quest: Q, session: SESSION, branch: 'main', issue: 7, repo: 'github:demo/todo' },
    { v: 1, at: at(2), kind: 'verdict', quest: Q, branch: 'main', verdict: 'worth doing' },
    { v: 1, at: at(3), kind: 'skill', quest: Q, skill: 'xp:plan', via: 'tool' },
    { v: 1, at: at(4), kind: 'gate', quest: Q, branch: 'feat/7-x', head: 'h1', result: 'red', exit: 1 },
    { v: 1, at: at(5), kind: 'gate', quest: Q, branch: 'feat/7-x', head: 'h2', result: 'green', exit: 0 },
    { v: 1, at: at(6), kind: 'stop', quest: Q, branch: 'feat/7-x', stop: 'converged' },
    { v: 1, at: at(7), kind: 'start', quest: R, session: 'another-session-id', branch: 'main', issue: 8, repo: 'github:demo/todo' },
    { v: 1, at: at(8), kind: 'pr', quest: Q, branch: 'feat/7-x', number: 31, url: 'https://github.com/demo/todo/pull/31', base: 'main' },
    { v: 1, at: at(9), kind: 'verdict', quest: 'q-20261124-090000-cccc', verdict: 'wrong' }, // no start: no quest
  ];

  it('folds each quest from its start, and ignores records with no start before them', () => {
    const quests = fold(records);
    assert.deepEqual([...quests.keys()], [Q, R]);
    const q = quests.get(Q);
    assert.equal(q.issue, 7);
    assert.equal(q.started, at(1));
    assert.equal(q.verdict, 'worth doing');
    assert.equal(q.branch, 'feat/7-x', "the branch is the one the quest's own gates, stops and pull request name");
    assert.deepEqual(q.gates.map((g) => g.result), ['red', 'green']);
    assert.deepEqual(q.stops.map((s) => s.stop), ['converged']);
    assert.deepEqual(q.skills.map((s) => s.skill), ['xp:plan']);
    assert.equal(q.pr.number, 31);
    assert.equal(q.ended, null);
    assert.deepEqual(q.sessions, [SESSION]);
  });

  it('finds the open quest by issue, by branch and by session, and none once it has ended', () => {
    const quests = fold(records);
    assert.equal(questByIssue(quests, 7, 'github:demo/todo').id, Q);
    assert.equal(questByIssue(quests, 7, 'github:other/repo'), null, 'an issue number is only an issue in its own repo');
    assert.equal(questByBranch(quests, 'feat/7-x').id, Q);
    assert.equal(questBySession(quests, 'another-session-id').id, R);
    const ended = fold([...records, { v: 1, at: at(10), kind: 'end', quest: Q, ended: 'turned-in' }]);
    assert.equal(ended.get(Q).ended, 'turned-in');
    assert.equal(questByIssue(ended, 7), null);
    assert.equal(questByBranch(ended, 'feat/7-x'), null);
  });

  it('a new verdict clears the answer to the one before it', () => {
    const quests = fold([
      records[1],
      { v: 1, at: at(2), kind: 'verdict', quest: Q, verdict: 'already done' },
      { v: 1, at: at(3), kind: 'declined', quest: Q },
      { v: 1, at: at(4), kind: 'verdict', quest: Q, verdict: 'worth doing' },
    ]);
    assert.equal(quests.get(Q).verdict, 'worth doing');
    assert.equal(quests.get(Q).declined, null);
  });

  it('assigns a record only on the branch, inside the window, at an ancestor of the head', () => {
    const proof = [
      { at: at(2), branch: 'feat/7-x', head: 'base' }, // counts
      { at: at(3), branch: 'feat/7-x', head: 'elsewhere' }, // not an ancestor
      { at: at(4), branch: 'feat/other', head: 'base' }, // another branch
      { at: at(0), branch: 'feat/7-x', head: 'base' }, // before the quest started
      { at: at(9), branch: 'feat/7-x', head: 'base' }, // after the pull request
      { at: at(5), branch: 'feat/7-x', head: null }, // no commit to place it by
    ];
    const kept = assign(proof, { branch: 'feat/7-x', from: at(1), until: at(8), isAncestor: (sha) => sha === 'base' });
    assert.deepEqual(kept, [proof[0]]);
    assert.equal(assign(proof, { branch: 'feat/7-x', from: at(1), until: null, isAncestor: () => true }).length, 3, 'no end to the window: up to now');
  });
});

describe('ledger.mjs: where a checkout records, and its fingerprint', () => {
  it("records a linked worktree's receipts in the clone's shared git folder, under its own branch", () => {
    const dir = fixtureRepo('xp-ledger-repo-');
    made.push(dir);
    writeFileSync(join(dir, 'a.txt'), 'one\n');
    commitAll(dir, 'base');
    const tree = join(scratch(), 'wt');
    git(dir, 'worktree', 'add', '-q', '-b', 'feat/7-x', tree);
    const main = placeOf(dir);
    const linked = placeOf(tree);
    assert.equal(linked.ledger, main.ledger);
    assert.equal(linked.branch, 'feat/7-x');
    assert.equal(linked.head, git(dir, 'rev-parse', 'HEAD'));
    assert.equal(placeOf(scratch()), null, 'outside a repo there is no ledger');
  });

  it('fingerprints the tree the work would commit as, without moving the index', () => {
    const dir = fixtureRepo('xp-ledger-fp-');
    made.push(dir);
    writeFileSync(join(dir, 'a.txt'), 'one\n');
    commitAll(dir, 'base');
    const clean = fingerprint(dir);
    assert.equal(clean, git(dir, 'rev-parse', 'HEAD^{tree}'), 'a clean tree is the commit\'s own');
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    writeFileSync(join(dir, 'new.txt'), 'untracked\n');
    const index = readFileSync(join(dir, '.git', 'index'));
    const dirty = fingerprint(dir);
    assert.notEqual(dirty, clean, 'uncommitted work changes it');
    assert.deepEqual(readFileSync(join(dir, '.git', 'index')), index, 'the real index is untouched');
    const status = git(dir, 'status', '--porcelain');
    assert.match(status, /^\?\? new\.txt$/m, 'an untracked file stays untracked');
    assert.match(status, /^ ?M a\.txt$/m, 'a change stays unstaged (the helper trims the first line\'s leading space)');
    assert.equal(fingerprint(dir), dirty, 'the same work, the same fingerprint');
    commitAll(dir, 'the work');
    assert.equal(git(dir, 'rev-parse', 'HEAD^{tree}'), dirty, 'the green run matches the commit it became');
    assert.equal(fingerprint(scratch()), null);
  });

  // Claude Code's sandbox mounts device files over the dotfiles it keeps out of reach, such as .bashrc: git lists
  // each as untracked, then can't add it, so `git add -A` gave up on the whole tree there (D52). An unreadable
  // file is another that git lists and can't add, and one a test can make where permissions hold: not on
  // Windows, and not as root.
  const cantUnread = process.platform === 'win32' ? 'Windows reads a file whatever its mode' : process.getuid?.() === 0 ? 'root reads a file whatever its mode' : false;
  it("leaves out a file git can't add, such as the sandbox's stand-ins, and still fingerprints the rest", { skip: cantUnread }, () => {
    const dir = fixtureRepo('xp-ledger-unaddable-');
    made.push(dir);
    writeFileSync(join(dir, 'a.txt'), 'one\n');
    commitAll(dir, 'base');
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    const without = fingerprint(dir);
    const stand = join(dir, '.bashrc');
    writeFileSync(stand, 'stand-in\n');
    chmodSync(stand, 0o000);
    try {
      assert.match(git(dir, 'status', '--porcelain'), /^\?\? \.bashrc$/m, 'the planted file is there, untracked');
      const index = join(scratch(), 'index');
      assert.throws(() => execFileSync('git', ['-C', dir, 'add', '-A'], { stdio: 'pipe', env: { ...process.env, GIT_INDEX_FILE: index } }), 'and git cannot add it');
      const planted = fingerprint(dir);
      assert.notEqual(planted, null, 'a file git cannot add no longer hides the whole tree');
      assert.equal(planted, without, 'it is left out, and the rest hashes as before');
    } finally {
      chmodSync(stand, 0o600);
    }
  });

  it('writes a small JSON file whole, and reads one back or null', () => {
    const file = join(scratch(), 'xp', 'sessions', 's.json');
    writeJson(file, { quest: 'q-20261124-100000-aaaa' });
    assert.deepEqual(readJson(file), { quest: 'q-20261124-100000-aaaa' });
    writeFileSync(file, '{half');
    assert.equal(readJson(file), null);
    assert.equal(readJson(join(scratch(), 'none.json')), null);
  });
});
