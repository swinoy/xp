// The scorer, plugins/xp/scripts/save.mjs: it prices a quest's receipts against game/xp.json, keeps the
// save file, and draws the level-complete card (D39, D40, D41). A quest is built in a throwaway repo, with
// commits dated as a quest would make them, a hand-written ledger and proof file, and a stand-in for gh
// that answers `gh pr view` from a table; git is the real one. Every line of the table is scored with its
// receipt and without it.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { read } from '../plugins/xp/scripts/ledger.mjs';
import {
  ACHIEVEMENTS,
  CARD_WIDTH,
  PREDICATES,
  Retry,
  SaveRefused,
  XP_TABLE,
  addQuest,
  bar,
  cardFor,
  columns,
  costOf,
  diffOf,
  levelOf,
  readSave,
  realRun,
  redFirst,
  saveFile,
  scoreRefusal,
  scoreTurnIn,
  withLock,
} from '../plugins/xp/scripts/save.mjs';
import { gameWords } from './lib/blind.mjs';
import { PLUGIN, fixtureRepo, git, spawnGit } from './lib/repo.mjs';

const SCRIPT = join(PLUGIN, 'scripts', 'save.mjs');
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
const scratch = (prefix = 'xp-save-') => {
  const d = mkdtempSync(join(tmpdir(), prefix));
  made.push(d);
  return d;
};

const Q = 'q-20261124-100000-aaaa';
const SESSION = '0f8a2c4e-1b3d-4e5f-8a9b-0c1d2e3f4a5b';
const BRANCH = 'feat/7-clear-done';
const t = (minute) => `2026-11-24T10:${String(minute).padStart(2, '0')}:00.000Z`;
const NOW = new Date('2026-11-24T10:30:00.000Z');

/** Commits everything as a quest would, at a given time, and returns the commit. */
function commitAt(dir, message, iso) {
  git(dir, 'add', '-A');
  const who = 'fixture@users.noreply.github.com';
  const r = spawnGit(dir, ['-c', 'commit.gpgsign=false', 'commit', '--no-verify', '--allow-empty', '-q', '-m', message], {
    GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: who, GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: who, GIT_AUTHOR_DATE: iso, GIT_COMMITTER_DATE: iso,
  });
  if (r.status !== 0) throw new Error(r.stderr);
  return git(dir, 'rev-parse', 'HEAD');
}

const lines = (n, word = 'line') => Array.from({ length: n }, (_, i) => `${word} ${i + 1}`).join('\n') + (n ? '\n' : '');

/**
 * A quest turned in: a base on main, the build's commit, a docs commit and a review fix on the branch, and
 * the receipts a full run leaves. `over` drops or changes parts: `receipts` and `proof` filter or map the
 * lists, `view` changes gh's answer, `changed` is how many lines the build's commit adds.
 */
function quest(over = {}) {
  const dir = fixtureRepo('xp-save-repo-');
  made.push(dir);
  writeFileSync(join(dir, 'todo.js'), 'module.exports = {};\n');
  const base = commitAt(dir, 'base', t(0));
  git(dir, 'update-ref', 'refs/remotes/origin/main', 'main');
  git(dir, 'switch', '-q', '-c', BRANCH);
  writeFileSync(join(dir, 'todo.js'), lines(over.changed ?? 10, 'code'));
  if (over.binary) writeFileSync(join(dir, 'logo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 1, 2, 3]));
  const built = commitAt(dir, 'the change', t(10));
  writeFileSync(join(dir, 'README.md'), 'Clear every ticked to-do at once.\n');
  const docs = commitAt(dir, 'docs', t(12));
  writeFileSync(join(dir, 'todo.test.js'), '// a test for the order\n');
  const fix = commitAt(dir, 'review fix', t(16));
  const common = join(dir, '.git');
  const r = (minute, kind, fields = {}) => ({ v: 1, at: t(minute), kind, quest: Q, session: SESSION, branch: BRANCH, head: base, ...fields });
  let receipts = [
    r(0, 'start', { branch: 'main', issue: 7, repo: 'github:demo/todo', resumed: false }),
    r(1, 'verdict', { branch: 'main', verdict: 'worth doing' }),
    r(2, 'skill', { skill: 'xp:plan', via: 'tool', branch: null, head: null }),
    r(3, 'skill', { skill: 'xp:build', via: 'tool', branch: null, head: null }),
    r(8, 'gate', { result: 'red', exit: 1 }),
    r(9, 'gate', { result: 'green', exit: 0 }),
    r(11, 'skill', { skill: 'xp:docs', via: 'tool', branch: null, head: null }),
    r(13, 'skill', { skill: 'xp:sync', via: 'tool', branch: null, head: null }),
    r(14, 'skill', { skill: 'xp:review', via: 'tool', branch: null, head: null }),
    r(15, 'skill', { skill: 'code-review', via: 'tool', branch: null, head: null }),
    r(17, 'stop', { stop: 'converged', head: fix }),
    r(18, 'skill', { skill: 'xp:turn-in', via: 'tool', branch: null, head: null }),
    { v: 1, at: t(19), kind: 'written', quest: null, session: null, branch: BRANCH, head: fix, backlog: 'docs/backlog.md' },
    r(20, 'pr', { number: 31, url: 'https://github.com/demo/todo/pull/31', base: 'main', head: null }),
  ];
  let proof = [
    { v: 1, at: t(4), branch: BRANCH, head: base, tree: 'tree-a', behaviour: 'clears the ticked to-dos', command: 'node --test', exit: 1, result: 'red' },
    { v: 1, at: t(5), branch: BRANCH, head: base, tree: 'tree-b', behaviour: 'clears the ticked to-dos', command: 'node --test', exit: 0, result: 'green' },
    { v: 1, at: t(6), branch: BRANCH, head: base, tree: 'tree-b', behaviour: 'keeps the order', command: 'node --test', exit: 1, result: 'red' },
    { v: 1, at: t(7), branch: BRANCH, head: base, tree: 'tree-c', behaviour: 'keeps the order', command: 'node --test', exit: 0, result: 'green' },
  ];
  if (over.receipts) receipts = over.receipts(receipts, { base, built, docs, fix });
  if (over.proof) proof = over.proof(proof, { base, built, docs, fix });
  mkdirSync(join(common, 'xp'), { recursive: true });
  const ledger = join(common, 'xp', 'receipts.jsonl');
  writeFileSync(ledger, receipts.map((x) => JSON.stringify(x)).join('\n') + '\n');
  writeFileSync(join(common, 'xp', 'proof.jsonl'), proof.map((x) => JSON.stringify(x)).join('\n') + (proof.length ? '\n' : ''));
  const view = {
    number: 31, url: 'https://github.com/demo/todo/pull/31', title: 'Clear every ticked to-do at once', isDraft: true, state: 'OPEN',
    headRefName: BRANCH, headRefOid: fix, baseRefName: 'main', closingIssuesReferences: [{ number: 7 }], body: 'Closes #7',
    ...(over.view ?? {}),
  };
  const config = scratch('xp-save-config-');
  const pending = { v: 1, kind: 'score', session: SESSION, quest: Q, ledger, common, pr: { number: 31, branch: BRANCH } };
  const calls = [];
  const run = (name, args) => {
    if (name === 'gh') {
      calls.push(args.join(' '));
      if (over.ghDown) return { ok: false, out: '', err: 'error connecting to api.github.com' };
      return { ok: true, out: JSON.stringify(view) };
    }
    return realRun(name, args);
  };
  return { dir, common, ledger, pending, config, run, calls, base, built, docs, fix };
}

const score = (s) => scoreTurnIn(s.pending, { config: s.config, run: s.run, now: NOW });
const without = (kind, test = () => true) => (list) => list.filter((x) => !(x.kind === kind && test(x)));

describe('save.mjs: the table and the levels', () => {
  it('reads the table from game/xp.json: seven lines, with the cap and the line count where they belong', () => {
    assert.deepEqual(XP_TABLE.lines.map((l) => [l.id, l.xp]), [
      ['turned_in', 100], ['red_first', 10], ['wise_refusal', 50], ['converged', 30], ['small_diff', 20], ['gate_saved', 15], ['docs', 10],
    ]);
    assert.equal(XP_TABLE.lines.find((l) => l.id === 'red_first').max, 5);
    assert.equal(XP_TABLE.lines.find((l) => l.id === 'small_diff').under, 200);
  });

  it('costs 100(L-1) + 25(L-1)(L-2) to reach level L, and names the title band', () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6].map(costOf), [0, 100, 250, 450, 700, 1000]);
    for (const [xp, level, title] of [[0, 1, 'Apprentice'], [99, 1, 'Apprentice'], [100, 2, 'Apprentice'], [449, 3, 'Apprentice'], [450, 4, 'Journeyman'], [1349, 6, 'Journeyman'], [1350, 7, 'Artisan'], [2700, 10, 'Master'], [5950, 15, 'Legend'], [99999, levelOf(99999).level, 'Legend']]) {
      assert.deepEqual([levelOf(xp).level, levelOf(xp).title], [level, title], `${xp} XP`);
    }
    assert.equal(bar(520), '▰▰▰▱▱▱▱▱▱▱', '520 is 70 of the 250 from 450 to 700');
    assert.equal(bar(0), '▱▱▱▱▱▱▱▱▱▱');
  });

  it('has a predicate for every badge in game/achievements.json, and no other', () => {
    assert.deepEqual(Object.keys(PREDICATES).toSorted(), ACHIEVEMENTS.achievements.map((a) => a.id).toSorted());
    assert.equal(ACHIEVEMENTS.achievements.length, 8);
  });
});

describe('save.mjs scores a quest turned in, line by line', () => {
  it('every line with its receipt: quest, red first, converged, small diff, gate saved, docs', () => {
    const s = quest();
    const { entry, card, repeat } = score(s);
    assert.equal(repeat, false);
    assert.equal(entry.ended, 'turned-in');
    assert.deepEqual(entry.earned, { turned_in: 100, red_first: 20, converged: 30, small_diff: 20, gate_saved: 15, docs: 10 });
    assert.equal(entry.xp, 195);
    assert.deepEqual(
      { fixed: entry.evidence.fixed, written: entry.evidence.written, docs: entry.evidence.docs, code_reviews: entry.evidence.code_reviews, minutes: entry.evidence.minutes },
      { fixed: 1, written: 1, docs: 1, code_reviews: 1, minutes: 20 },
    );
    assert.deepEqual(entry.evidence.stages, ['pick', 'challenge', 'plan', 'build', 'gate', 'docs', 'sync', 'review', 'turn-in']);
    assert.deepEqual(s.calls, ['pr view 31 --repo demo/todo --json number,url,title,isDraft,state,headRefName,headRefOid,baseRefName,closingIssuesReferences,body'], 'one gh call');
    assert.equal(card, [
      '🏁 LEVEL COMPLETE · ranger · 20 min',
      '#7 Clear every ticked to-do at once',
      '→ draft PR #31',
      '✓ pick ✓ challenge ✓ plan ✓ build ✓ gate',
      '✓ docs ✓ sync ✓ review ✓ turn-in',
      '🧪 tests: 2 seen failing first',
      '🔁 review: converged · 1 fixed · 1 written down',
      '📐 diff: +12 −1 in 3 files',
      '⭐ +195 XP · quest 100 · red first 20',
      '⭐ converged 30 · small diff 20 · gate saved 15',
      '⭐ docs 10',
      '📈 Lv 2 Apprentice · 195 / 250',
      '📈 ▰▰▰▰▰▰▱▱▱▱ 55 to go',
      '🏆 unlocked: 🎮 Press Start',
      '🏆 unlocked: 🧹 Clean Sweep',
      '🏆 unlocked: 🛡️ Saved by the Gate',
      '👉 /xp:stats shows this card again',
    ].join('\n'));
    const save = readSave(saveFile(s.config));
    assert.equal(save.xp, 195);
    assert.deepEqual(Object.keys(save.achievements), ['press-start', 'clean-sweep', 'saved-by-the-gate']);
    assert.deepEqual(read(s.ledger).at(-1), { ...read(s.ledger).at(-1), kind: 'end', quest: Q, ended: 'turned-in' }, 'the quest is closed in its ledger');
  });

  it('turned in: none for a pull request that is no draft, has another head, or closes nothing, and nothing else either', () => {
    for (const [view, why] of [
      [{ isDraft: false }, /isn't a draft/],
      [{ headRefName: 'feat/7-other' }, /head isn't the quest's branch, feat\/7-clear-done/],
      [{ closingIssuesReferences: [], body: 'Part of #7' }, /doesn't close #7/],
    ]) {
      const { entry, card } = score(quest({ view }));
      assert.equal(entry.ended, 'not-counted');
      assert.equal(entry.xp, 0);
      assert.match(card, /^🏁 QUEST NOT COUNTED/);
      assert.match(card, why);
    }
    assert.equal(score(quest({ view: { closingIssuesReferences: [], body: 'Fixes #7' } })).entry.ended, 'turned-in', 'a closing keyword in the body counts');
  });

  it("red first: none without the proof records, and none for a run that measured nothing or a green on unchanged work", () => {
    assert.equal(score(quest({ proof: () => [] })).entry.earned.red_first, undefined);
    const unmeasured = quest({ proof: (p) => p.map((x) => (x.result === 'red' ? { ...x, result: 'unmeasured', exit: 127 } : x)) });
    assert.equal(score(unmeasured).entry.evidence.red_first, 0);
    const sameTree = quest({ proof: (p) => p.map((x) => ({ ...x, tree: 'same' })) });
    assert.equal(score(sameTree).entry.evidence.red_first, 0);
    const greenFirst = quest({ proof: (p) => p.map((x) => ({ ...x, at: x.result === 'green' ? t(4) : t(6) })) });
    assert.equal(score(greenFirst).entry.evidence.red_first, 0, 'a red after the green is no red first');
  });

  it("red first: only the quest's own records, on its branch, in its window, at a commit the pull request holds", () => {
    const offBranch = quest({ proof: (p) => p.map((x) => ({ ...x, branch: 'feat/other' })) });
    assert.equal(score(offBranch).entry.evidence.red_first, 0);
    const before = quest({ receipts: (r) => r.map((x) => (x.kind === 'start' ? { ...x, at: '2026-11-24T10:04:30.000Z' } : x)) });
    assert.equal(score(before).entry.evidence.red_first, 1, 'a branch name used again: the earlier red is before this quest began');
    const stranger = quest({ proof: (p) => p.map((x) => ({ ...x, head: 'f'.repeat(40) })) });
    assert.equal(score(stranger).entry.evidence.red_first, 0, 'a commit the pull request does not contain');
  });

  it('red first: capped at 5 in the price, uncapped in the evidence', () => {
    const seven = quest({
      proof: (p, { base }) => Array.from({ length: 7 }, (_, i) => [
        { v: 1, at: t(4), branch: BRANCH, head: base, tree: `r${i}`, behaviour: `behaviour ${i}`, exit: 1, result: 'red' },
        { v: 1, at: t(5), branch: BRANCH, head: base, tree: `g${i}`, behaviour: `Behaviour  ${i}`, exit: 0, result: 'green' },
      ]).flat(),
    });
    const { entry } = score(seven);
    assert.equal(entry.evidence.red_first, 7);
    assert.equal(entry.earned.red_first, 50);
  });

  it('converged: none for another stop, or for a converged stop after the pull request', () => {
    assert.equal(score(quest({ receipts: (r) => r.map((x) => (x.kind === 'stop' ? { ...x, stop: 'good enough' } : x)) })).entry.earned.converged, undefined);
    assert.equal(score(quest({ receipts: (r) => r.map((x) => (x.kind === 'stop' ? { ...x, at: t(25) } : x)) })).entry.earned.converged, undefined);
    assert.equal(score(quest({ receipts: without('stop') })).entry.evidence.stop, null);
  });

  it('small diff: 199 changed lines earn it and 200 do not; a binary file counts as 0', () => {
    // The build's commit replaces the base's one line; the docs and fix commits add one line each.
    assert.equal(score(quest({ changed: 196 })).entry.evidence.diff.lines, 199);
    assert.equal(score(quest({ changed: 196 })).entry.earned.small_diff, 20);
    assert.equal(score(quest({ changed: 197 })).entry.evidence.diff.lines, 200);
    assert.equal(score(quest({ changed: 197 })).entry.earned.small_diff, undefined);
    const binary = score(quest({ changed: 196, binary: true })).entry.evidence.diff;
    assert.deepEqual(binary, { additions: 198, deletions: 1, files: 4, lines: 199 });
    assert.deepEqual(diffOf('3\t1\ta.js\n-\t-\tlogo.png\n'), { additions: 3, deletions: 1, files: 2, lines: 4 });
  });

  it('gate saved: a red gate, then a green one, before the pull request; a gate that could not run is no red', () => {
    assert.equal(score(quest({ receipts: without('gate', (x) => x.result === 'red') })).entry.earned.gate_saved, undefined);
    assert.equal(score(quest({ receipts: (r) => r.map((x) => (x.kind === 'gate' && x.result === 'red' ? { ...x, result: 'cant-run', exit: 127 } : x)) })).entry.earned.gate_saved, undefined);
    assert.equal(score(quest({ receipts: (r) => r.map((x) => (x.kind === 'gate' && x.result === 'green' ? { ...x, at: t(25) } : x)) })).entry.earned.gate_saved, undefined, 'the green came after the pull request');
    const untagged = quest({ receipts: (r) => r.map((x) => (x.kind === 'gate' ? { ...x, quest: null } : x)) });
    assert.equal(score(untagged).entry.earned.gate_saved, 15, 'gate receipts that name no quest are placed by branch, window and ancestry');
  });

  it('docs: a commit in the docs window, which needs the docs stage to have run', () => {
    assert.equal(score(quest({ receipts: without('skill', (x) => x.skill === 'xp:docs') })).entry.earned.docs, undefined);
    const empty = quest({ receipts: (r) => r.map((x) => (x.kind === 'skill' && x.skill === 'xp:docs' ? { ...x, at: t(12.5 | 0) } : x)).map((x) => (x.skill === 'xp:sync' ? { ...x, at: t(12) } : x)) });
    assert.equal(score(empty).entry.evidence.docs, 1, 'the docs commit at :12 sits in a window from :12 to :12');
  });

  it("takes the quest's branch from its latest receipt that names one, whatever its kind", () => {
    // A gate on an older branch name before the stop, then the work moved: the latest receipt decides.
    const moved = quest({
      receipts: (r) => r.map((x) => (x.kind === 'gate' ? { ...x, branch: 'feat/7-old-name' } : x)).map((x) => (x.kind === 'stop' ? { ...x, at: t(7) } : x)),
    });
    assert.equal(score(moved).entry.ended, 'not-counted', 'the stop at :07 names the branch, the gates at :08 and :09 another, and they are the latest');
    const back = quest({ receipts: (r) => r.map((x) => (x.kind === 'gate' && x.result === 'red' ? { ...x, branch: 'feat/7-old-name' } : x)) });
    assert.equal(score(back).entry.ended, 'turned-in', 'the latest receipts name the pull request\'s branch');
  });

  it('keeps the quest pending when gh can not answer, and writes nothing', () => {
    const s = quest({ ghDown: true });
    assert.throws(() => score(s), Retry);
    assert.equal(existsSync(saveFile(s.config)), false);
    assert.equal(read(s.ledger).some((x) => x.kind === 'end'), false);
  });

  it('with flavour off, the card is one plain line of what the scripts saw, and the save keeps the score', () => {
    const s = quest();
    mkdirSync(join(s.config, 'xp'), { recursive: true });
    writeFileSync(join(s.config, 'xp', 'preferences.md'), '---\nflavour: off\n---\n');
    const { card, entry } = score(s);
    assert.ok(!card.includes('\n'), card);
    assert.match(card, /^Recorded · #7 → draft PR #31 · \d+ tests? seen failing first · review converged · \+\d+ −\d+$/);
    assert.deepEqual(gameWords(card), [], 'the plain line names no game word');
    assert.ok(entry.xp > 0);
    assert.equal(readSave(saveFile(s.config)).xp, entry.xp, 'the save file keeps score with flavour off');
  });

  it('scoring the same quest twice changes nothing, and draws the same card', () => {
    const s = quest();
    const first = score(s);
    const bytes = readFileSync(saveFile(s.config), 'utf8');
    const again = score(s);
    assert.equal(again.repeat, true);
    assert.equal(readFileSync(saveFile(s.config), 'utf8'), bytes);
    assert.equal(again.card, first.card);
    assert.equal(read(s.ledger).filter((x) => x.kind === 'end').length, 1);
    assert.equal(cardFor(Q, { config: s.config }), first.card);
  });
});

describe('save.mjs scores a refusal you agreed with', () => {
  /** A quest whose challenge turned the issue down, and the note `quest.mjs verdict` left. */
  function refused(id = Q, config = scratch('xp-save-config-')) {
    const dir = scratch('xp-save-refusal-');
    const ledger = join(dir, 'receipts.jsonl');
    writeFileSync(ledger, [
      { v: 1, at: t(0), kind: 'start', quest: id, session: SESSION, branch: 'main', head: null, issue: 7, repo: 'github:demo/todo' },
      { v: 1, at: t(2), kind: 'verdict', quest: id, session: SESSION, branch: 'main', head: null, verdict: 'already done' },
    ].map((x) => JSON.stringify(x)).join('\n') + '\n');
    return { config, ledger, pending: { v: 1, kind: 'refusal', session: SESSION, quest: id, issue: 7, ledger, verdict: 'already done' } };
  }

  it('pays 50 for the first agreed refusal of an issue, records it, and closes the quest', () => {
    const r = refused();
    const { entry, card } = scoreRefusal(r.pending, { config: r.config, now: NOW });
    assert.deepEqual([entry.ended, entry.xp, entry.earned], ['refused', 50, { wise_refusal: 50 }]);
    assert.match(card, /^🏁 LEVEL COMPLETE · ranger · 30 min$/m);
    assert.match(card, /^#7 turned down at the challenge\n❎ already done · you agreed$/m);
    assert.match(card, /^🏆 unlocked: 🙅 Wise Refusal$/m);
    assert.deepEqual(read(r.ledger).slice(-2).map((x) => [x.kind, x.ended ?? null]), [['agreed', null], ['end', 'refused']]);
  });

  it('says a quest turned down in under a minute took under a minute, never 0 min', () => {
    const r = refused();
    const { entry, card } = scoreRefusal(r.pending, { config: r.config, now: new Date('2026-11-24T10:00:20.000Z') });
    assert.equal(entry.minutes, 0, 'the save keeps the number');
    assert.match(card, /^🏁 LEVEL COMPLETE · ranger · under a minute$/m);
    assert.doesNotMatch(card, /\b0 min\b/);
  });

  it('with flavour off, answers with one plain line and no score, while the save keeps the score', () => {
    const r = refused();
    mkdirSync(join(r.config, 'xp'), { recursive: true });
    writeFileSync(join(r.config, 'xp', 'preferences.md'), '---\nflavour: off\n---\n');
    const { card, entry } = scoreRefusal(r.pending, { config: r.config, now: NOW });
    assert.equal(card, 'Recorded · #7 turned down at the challenge: already done · you agreed');
    assert.deepEqual(gameWords(card), [], 'the plain line names no game word');
    assert.equal(entry.xp, 50);
    assert.equal(readSave(saveFile(r.config)).xp, 50, 'the save file keeps score with flavour off');
    assert.equal(cardFor(Q, { config: r.config }), card);
  });

  it('pays nothing for a second refusal of the same issue, ever, and says so', () => {
    const first = refused();
    scoreRefusal(first.pending, { config: first.config, now: NOW });
    const second = refused('q-20261124-110000-bbbb', first.config);
    const { entry, card } = scoreRefusal(second.pending, { config: first.config, now: NOW });
    assert.equal(entry.xp, 0);
    assert.match(card, /this issue's refusal already counted once/);
    assert.equal(readSave(saveFile(first.config)).xp, 50);
  });
});

describe('save.mjs: the card reads the same in a terminal and in the desktop app', () => {
  // The app squeezes every run of spaces to one, sets the text in a proportional font and wraps at its
  // box's edge (field notes): so no column lined up with spaces, no rule across the card, one fact a line
  // with a marker, and every line within the card's width, but for a reason kept whole.
  const MARKER = /^(?:\p{Extended_Pictographic}|[✓·→✗#])/u;
  const problems = (card) => card.split('\n').flatMap((line, i) => {
    const out = [];
    if (/ {2,}/.test(line) || /^\s/.test(line)) out.push(`line ${i + 1} lines something up with spaces`);
    if (/─{5,}/.test(line)) out.push(`line ${i + 1} is a rule`);
    if (line && !MARKER.test(line)) out.push(`line ${i + 1} opens with no marker`);
    if (!line.startsWith('✗') && columns(line) > CARD_WIDTH) out.push(`line ${i + 1} is ${columns(line)} columns wide`);
    return out;
  });
  let controlPassed = false;

  it('CONTROL: the old layout fires every check: aligned columns, a rule, no markers, too wide', () => {
    const old = [
      'LEVEL COMPLETE                          ranger · 47 min',
      '#12 add a dark-mode toggle → draft PR #31',
      '──────────────────────────────────────────────',
      'tests     4 added, all seen failing first',
      'Lv 4 Journeyman  ▰▰▰▱▱▱▱▱▱▱  520 / 700',
    ].join('\n');
    const found = problems(old).join('\n');
    for (const want of [/line 1 lines something up/, /line 1 opens with no marker/, /line 1 is \d+ columns wide/, /line 3 is a rule/, /line 4 lines something up/, /line 5 lines something up/]) {
      assert.match(found, want);
    }
    assert.equal(columns('🏁 ab'), 5, 'a pictograph takes two columns');
    assert.equal(columns('🛡️ x'), 4, 'a variation selector takes none');
    controlPassed = true;
  });

  it('every card passes: turned in with a long title, a refusal, one not counted, and what /xp:stats shows', () => {
    assert.ok(controlPassed, 'its planted control did not pass first, so a clean result here would prove nothing');
    const s = quest({ view: { title: 'A title long enough to run well past the edge of the card in the app' } });
    const turnedIn = score(s).card;
    assert.match(turnedIn, /^#7 A title long enough to run well past the edg…$/m, 'a long title is cut to the card');
    const refusedConfig = scratch('xp-save-card-');
    const refusalLedger = join(scratch('xp-save-card-ledger-'), 'receipts.jsonl');
    writeFileSync(refusalLedger, [
      { v: 1, at: t(0), kind: 'start', quest: 'q-20261124-120000-cccc', session: SESSION, branch: 'main', head: null, issue: 9, repo: 'github:demo/todo' },
      { v: 1, at: t(2), kind: 'verdict', quest: 'q-20261124-120000-cccc', session: SESSION, branch: 'main', head: null, verdict: 'bad assumption' },
    ].map((x) => JSON.stringify(x)).join('\n') + '\n');
    const refusal = scoreRefusal({ v: 1, kind: 'refusal', session: SESSION, quest: 'q-20261124-120000-cccc', issue: 9, ledger: refusalLedger, verdict: 'bad assumption' }, { config: refusedConfig, now: NOW }).card;
    const notCounted = score(quest({ view: { isDraft: false, headRefName: 'feat/7-other' } })).card;
    assert.match(notCounted, /^✗ its head isn't the quest's branch, feat\/7-clear-done$/m, 'a reason is kept whole');
    const shown = spawnSync(process.execPath, [SCRIPT, '--stats'], { encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: s.config } }).stdout;
    const [opening, rest] = shown.trim().split('\n\n');
    for (const [name, card] of [['turned in', turnedIn], ['refusal', refusal], ['not counted', notCounted], ['the card /xp:stats opens with', opening]]) {
      assert.deepEqual(problems(card), [], `${name}:\n${card}`);
    }
    // Below the card, the class's plain words are prose, which may wrap: nothing is lined up, and each line has its marker.
    assert.deepEqual(problems(rest).filter((p) => !/columns wide/.test(p)), [], rest);
    assert.equal(opening, turnedIn.split('\n').filter((l) => !/^(?:📈|👉)/u.test(l)).join('\n'), "/xp:stats opens with the last quest's card, without the level it shows below or the line that points to itself");
  });

  // A pictograph that defaults to text, such as the knight's shield, is drawn two cells wide by Windows
  // Terminal but advanced one, so it covers the space after it (field notes). U+FE0F after it asks for the
  // emoji, two cells: every one the game draws, from its data or its scripts, carries it.
  const narrow = (text) => [...text.matchAll(/\p{Extended_Pictographic}(?!️)/gu)].map((m) => m[0]).filter((c) => !/\p{Emoji_Presentation}/u.test(c));
  let narrowControlPassed = false;

  it('CONTROL: a shield or a wrench without U+FE0F is caught, and with it, or an emoji by default, is not', () => {
    assert.deepEqual(narrow('QUEST #7 · \u{1F6E1} knight · \u{1F6E0} custom'), ['\u{1F6E1}', '\u{1F6E0}']);
    assert.deepEqual(narrow('\u{1F6E1}️ knight · \u{1F6E0}️ custom · 🏹 ranger · 🔭 scout · 💾 Save point · ✓ pick'), []);
    narrowControlPassed = true;
  });

  it('every pictograph the game draws takes the two cells a terminal gives it, so none covers the space after it', () => {
    assert.ok(narrowControlPassed, 'its planted control did not pass first, so a clean result here would prove nothing');
    const files = [
      ...['classes', 'game'].flatMap((dir) => readdirSync(join(PLUGIN, dir)).map((f) => join(PLUGIN, dir, f))),
      ...['save.mjs', 'statusline.mjs', 'quest.mjs'].map((f) => join(PLUGIN, 'scripts', f)),
      join(PLUGIN, 'hooks', 'game.mjs'),
    ];
    const found = files.flatMap((f) => narrow(readFileSync(f, 'utf8')).map((c) => `${f}: U+${c.codePointAt(0).toString(16).toUpperCase()}`));
    assert.deepEqual(found, []);
  });
});

describe('save.mjs: the badges', () => {
  const won = (over = {}) => ({ ended: 'turned-in', evidence: { red_first: 1, diff: { lines: 50 }, docs: 0, stop: 'good enough', code_reviews: 2, ...over } });
  const cases = {
    'press-start': [[won()], [{ ended: 'refused', evidence: { agreed: true } }]],
    'red-to-green': [[won({ red_first: 6 }), won({ red_first: 4 })], [won({ red_first: 9 })]],
    'bug-whisperer': [[won({ diagnose: true })], [won()]],
    'clean-sweep': [[won({ code_reviews: 1, stop: 'converged' })], [won({ code_reviews: 2, stop: 'converged' }), won({ code_reviews: 1, stop: 'good enough' })]],
    'wise-refusal': [[{ ended: 'refused', evidence: { agreed: true } }], [won()]],
    bard: [[1, 2, 3, 4, 5].map(() => won({ docs: 1 })), [1, 2, 3, 4].map(() => won({ docs: 2 }))],
    'saved-by-the-gate': [[won({ gate_saved: true })], [won({ gate_saved: false })]],
    'small-batch': [
      [won(), won(), { ended: 'refused', evidence: { agreed: true } }, won(), won(), won()],
      [won(), won(), won(), won({ diff: { lines: 200 } }), won(), won()],
    ],
  };

  it('unlocks each badge on the quests that earn it, and not on a near miss', () => {
    assert.deepEqual(Object.keys(cases).toSorted(), Object.keys(PREDICATES).toSorted());
    for (const [id, [yes, no]] of Object.entries(cases)) {
      assert.equal(PREDICATES[id](yes), true, `${id} should unlock`);
      assert.equal(PREDICATES[id](no), false, `${id} should stay locked`);
    }
  });
});

describe('save.mjs: the save file', () => {
  const entry = (id, over = {}) => ({ quest: 'github:demo/todo#9', id, ended: 'turned-in', class: 'ranger', pr: 40, title: 'x', minutes: 5, evidence: { turned_in: true, red_first: 0, diff: { lines: 10 }, docs: 0 }, ...over });

  it('keeps keys it does not know, at the top and in a quest', () => {
    const file = saveFile(scratch());
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, JSON.stringify({ version: 1, xp: 10, achievements: {}, quests: [{ id: 'old', quest: 'github:demo/todo#1', ended: 'turned-in', xp: 10, mood: 'sunny' }], theme: 'dark' }));
    addQuest(file, entry('q-20261124-120000-cccc'));
    const save = readSave(file);
    assert.equal(save.theme, 'dark');
    assert.equal(save.quests[0].mood, 'sunny');
    assert.equal(save.xp, 130);
  });

  it('never writes a file it can not read, or one with a newer version', () => {
    const dir = scratch();
    const file = saveFile(dir);
    mkdirSync(join(file, '..'), { recursive: true });
    for (const text of [JSON.stringify({ version: 2, xp: 900, achievements: {}, quests: [] }), '{"version": 1, "xp": ', JSON.stringify({ version: 1, xp: 'lots', achievements: {}, quests: [] })]) {
      writeFileSync(file, text);
      assert.throws(() => addQuest(file, entry('q-20261124-120000-dddd')), SaveRefused);
      assert.equal(readFileSync(file, 'utf8'), text, 'left exactly as it was');
    }
  });

  it('waits on a fresh lock and then gives up for the next turn, and breaks a stale one', () => {
    const file = saveFile(scratch());
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(`${file}.lock`, '');
    assert.throws(() => withLock(file, () => 'ran', { tries: 2, wait: 5 }), Retry);
    const old = new Date(Date.now() - 120_000);
    utimesSync(`${file}.lock`, old, old);
    assert.equal(withLock(file, () => 'ran', { tries: 2, wait: 5 }), 'ran');
    assert.equal(existsSync(`${file}.lock`), false, 'the lock is let go');
  });

  it('starts a fresh save where there is none', () => {
    assert.deepEqual(readSave(saveFile(scratch())), { version: 1, xp: 0, achievements: {}, quests: [] });
  });

  it("counts a behaviour's words loosely, so a red and a green that differ in case and spacing pair up", () => {
    assert.equal(redFirst([
      { at: t(1), behaviour: 'Clears the  ticked', result: 'red', tree: 'a' },
      { at: t(2), behaviour: 'clears the ticked', result: 'green', tree: 'b' },
    ]), 1);
  });
});

describe('save.mjs: its command line only reads', () => {
  const cli = (config, ...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: config } });

  it('--stats prints where you stand, --check whether the file can be read, and neither writes', () => {
    const s = quest();
    score(s);
    const bytes = readFileSync(saveFile(s.config), 'utf8');
    const stats = cli(s.config, '--stats');
    assert.equal(stats.status, 0, stats.stderr);
    assert.match(stats.stdout, /^📈 Lv 2 Apprentice · 195 XP · 55 to Lv 3$/m);
    assert.match(stats.stdout, /^🏹 ranger · waits only at the push · 1 review round$/m);
    assert.match(stats.stdout, /^· \d{4}-\d{2}-\d{2} · demo\/todo#7 · turned in · \+195$/m);
    assert.ok(!/ {2}/.test(stats.stdout), 'one fact a line, with no runs of spaces to line anything up');
    assert.equal(cli(s.config, '--check').status, 0);
    assert.equal(readFileSync(saveFile(s.config), 'utf8'), bytes);
  });

  it('exits 3 on a file it would not write, and 1 on anything but one of its two flags', () => {
    const config = scratch();
    mkdirSync(join(config, 'xp'));
    writeFileSync(join(config, 'xp', 'save.json'), JSON.stringify({ version: 2 }));
    assert.equal(cli(config, '--check').status, 3);
    assert.equal(cli(config, '--score').status, 1);
    assert.equal(cli(config).status, 1);
  });
});
