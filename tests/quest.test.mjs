// The quest script, plugins/xp/scripts/quest.mjs: it starts a quest, and records the challenge's verdict
// and the review's stop as it prints them, so the print and the receipt can't disagree (D39). Run as a
// skill runs it, as a child process, in throwaway repos, with a configuration folder of its own.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { fold, isQuestId, read } from '../plugins/xp/scripts/ledger.mjs';
import { nextOf } from '../plugins/xp/scripts/quest.mjs';
import { PLUGIN, commitAll, fixtureRepo, git } from './lib/repo.mjs';

const SCRIPT = join(PLUGIN, 'scripts', 'quest.mjs');
const SESSION = '0f8a2c4e-1b3d-4e5f-8a9b-0c1d2e3f4a5b';
const OTHER = '9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b';
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

const FACTS = ['---', 'gate: node --test', 'base_branch: main', 'queue: open', 'protected_paths: none', 'backlog: none', '---', ''].join('\n');

/** A repo with facts and a GitHub origin, on main, and a configuration folder of its own. */
function repo({ facts = FACTS } = {}) {
  const dir = fixtureRepo('xp-quest-');
  const config = mkdtempSync(join(tmpdir(), 'xp-quest-config-'));
  made.push(dir, config);
  if (facts !== null) {
    mkdirSync(join(dir, '.claude'));
    writeFileSync(join(dir, '.claude', 'xp.md'), facts);
  }
  writeFileSync(join(dir, 'a.txt'), 'one\n');
  commitAll(dir, 'base');
  git(dir, 'remote', 'add', 'origin', 'https://github.com/Demo/todo.git');
  return { dir, config };
}

/** Runs the script as a skill does, with `why` on stdin where given. */
const run = ({ dir, config }, args, why) =>
  spawnSync(process.execPath, [SCRIPT, ...args], { cwd: dir, input: why ?? '', encoding: 'utf8', timeout: 60_000, env: { ...process.env, CLAUDE_CONFIG_DIR: config } });
const ledger = ({ dir }) => read(join(dir, '.git', 'xp', 'receipts.jsonl'));
const startIn = (r, session = SESSION, issue = '7') => run(r, ['start', '--root', r.dir, '--issue', issue, '--session', session]);
const questId = (r) => /QUEST: #\d+ · (?:started|resumed) · (q-\S+)/.exec(r.stdout)?.[1];

describe('quest.mjs start', () => {
  it('mints a quest id, records the start, and notes which quest this session plays', () => {
    const r = repo();
    const s = startIn(r);
    assert.equal(s.status, 0, s.stdout + s.stderr);
    assert.match(s.stdout, /^QUEST: #7 · started · q-\d{8}-\d{6}-[0-9a-f]{4}\nWAITS: push\nQUEST #7 · 🏹 ranger\n$/);
    const id = questId(s);
    assert.ok(isQuestId(id));
    const [start] = ledger(r);
    assert.deepEqual(
      { kind: start.kind, quest: start.quest, session: start.session, branch: start.branch, issue: start.issue, repo: start.repo, resumed: start.resumed },
      { kind: 'start', quest: id, session: SESSION, branch: 'main', issue: 7, repo: 'github:demo/todo', resumed: false },
    );
    const note = JSON.parse(readFileSync(join(r.config, 'xp', 'sessions', `${SESSION}.json`), 'utf8'));
    assert.equal(note.quest, id);
    assert.equal(note.issue, 7);
    assert.equal(note.ledger, join(git(r.dir, 'rev-parse', '--path-format=absolute', '--git-common-dir'), 'xp', 'receipts.jsonl'));
  });

  it('resumes the open quest for the same issue, from another session too, rather than start again', () => {
    const r = repo();
    const first = questId(startIn(r));
    const again = startIn(r, OTHER);
    assert.equal(again.status, 0, again.stderr);
    assert.match(again.stdout, /^QUEST: #7 · resumed · q-\S+ · open since \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC\nNEXT: challenge · no verdict was given yet\nWAITS: push\nQUEST #7 · 🏹 ranger\n$/);
    assert.equal(questId(again), first);
    assert.deepEqual(ledger(r).map((x) => [x.kind, x.resumed]), [['start', false], ['start', true]]);
    assert.notEqual(questId(startIn(r, SESSION, '8')), first, 'another issue is another quest');
  });

  it('prints but records nothing without a session id, and exits 4', () => {
    const r = repo();
    for (const session of ['${CLAUDE_SESSION_ID}', 'x']) {
      const s = startIn(r, session);
      assert.equal(s.status, 4, s.stdout + s.stderr);
      assert.match(s.stdout, /^QUEST: #7 · not recorded · no session id reached this command/);
    }
    assert.deepEqual(ledger(r), []);
  });

  it("ends with the class's stops and the run's header, the title from stdin, and notes the class it plays", () => {
    const r = repo();
    const s = run(r, ['start', '--root', r.dir, '--issue', '7', '--session', SESSION], 'Add a dark-mode toggle\nignored: only the first line is the title\n');
    assert.equal(s.status, 0, s.stderr);
    assert.deepEqual(s.stdout.split('\n').slice(1), ['WAITS: push', 'QUEST #7 · Add a dark-mode toggle · 🏹 ranger', '']);
    const note = JSON.parse(readFileSync(join(r.config, 'xp', 'sessions', `${SESSION}.json`), 'utf8'));
    assert.deepEqual([note.class, note.from, note.title], ['ranger', 'default', 'Add a dark-mode toggle']);
    assert.equal(ledger(r)[0].class, undefined, 'a class nobody named for the quest is not its own');
    assert.ok(!readFileSync(join(r.dir, '.git', 'xp', 'receipts.jsonl'), 'utf8').includes('dark-mode'), 'the title is in no receipt');
  });

  it('plays one quest as another class with --class, records it, and keeps it when the quest resumes', () => {
    const r = repo();
    mkdirSync(join(r.config, 'xp'), { recursive: true });
    writeFileSync(join(r.config, 'xp', 'preferences.md'), '---\nclass: scout\n---\n');
    const s = run(r, ['start', '--root', r.dir, '--issue', '7', '--class', 'Knight', '--session', SESSION], 'Migrate the store\n');
    assert.equal(s.status, 0, s.stderr);
    assert.deepEqual(s.stdout.split('\n').slice(1), ['WAITS: plan, gate, push', 'QUEST #7 · Migrate the store · 🛡️ knight · this quest only', '']);
    assert.equal(ledger(r)[0].class, 'knight');
    const again = run(r, ['start', '--root', r.dir, '--issue', '7', '--session', OTHER], 'Migrate the store\n');
    assert.match(again.stdout, /· resumed ·[\s\S]*\nWAITS: plan, gate, push\n/, 'a resumed quest keeps the class named for it');
    const note = JSON.parse(readFileSync(join(r.config, 'xp', 'sessions', `${OTHER}.json`), 'utf8'));
    assert.deepEqual([note.class, note.from], ['knight', 'quest']);
    const other = run(r, ['start', '--root', r.dir, '--issue', '8', '--session', SESSION], '');
    assert.match(other.stdout, /\nWAITS: push\nQUEST #8 · 🔭 scout\n$/, "another quest plays your own class, the scout");
  });

  it("prints the header in plain words with flavour off: the title, then what the class does instead of its name", () => {
    const r = repo();
    mkdirSync(join(r.config, 'xp'), { recursive: true });
    writeFileSync(join(r.config, 'xp', 'preferences.md'), '---\nclass: knight\nflavour: off\n---\n');
    const s = run(r, ['start', '--root', r.dir, '--issue', '7', '--session', SESSION], 'Migrate the store\n');
    assert.equal(s.status, 0, s.stderr);
    assert.deepEqual(s.stdout.split('\n').slice(1), ['WAITS: plan, gate, push', '#7 · Migrate the store', 'waits after the plan, after the gate and at the push · 2 review rounds', '']);
    const on = run(r, ['start', '--root', r.dir, '--issue', '8', '--session', OTHER], 'Migrate the store\n');
    assert.match(on.stdout, /\nWAITS: plan, gate, push\n/, 'the same stops whatever the flavour');
  });

  it('refuses a class it has no file or keys for, and still prints the header when it records nothing', () => {
    const r = repo();
    const bad = run(r, ['start', '--root', r.dir, '--issue', '7', '--class', 'wizard', '--session', SESSION]);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /`--class` is one of: knight, ranger, scout, custom/);
    const blind = run(r, ['start', '--root', r.dir, '--issue', '7', '--class', 'scout', '--session', 'x'], 'A title');
    assert.equal(blind.status, 4);
    assert.deepEqual(blind.stdout.split('\n').slice(1), ['WAITS: push', 'QUEST #7 · A title · 🔭 scout · this quest only', '']);
  });

  it('exits 2 without facts, naming /xp:setup, and 3 on facts it refuses or outside a repo', () => {
    const none = repo({ facts: null });
    const s = startIn(none);
    assert.equal(s.status, 2, s.stdout + s.stderr);
    assert.match(s.stderr, /\/xp:setup/);
    const bad = repo({ facts: FACTS.replace('queue: open', 'queue: whenever') });
    assert.equal(startIn(bad).status, 3);
    const outside = { dir: mkdtempSync(join(tmpdir(), 'xp-quest-norepo-')), config: none.config };
    made.push(outside.dir);
    assert.equal(startIn(outside).status, 2, 'no facts there either, which is what it meets first');
    assert.deepEqual(ledger(none), []);
  });
});

describe('quest.mjs verdict and stop: the printed line is the receipt', () => {
  it('prints the verdict exactly as the skill does, records it without its why, and exits 0', () => {
    const r = repo();
    const id = questId(startIn(r));
    const v = run(r, ['verdict', '--root', r.dir, '--issue', '7', '--session', SESSION, '--verdict', 'worth doing'], 'the `theme` hook already costs $HOME nothing\n');
    assert.equal(v.status, 0, v.stderr);
    assert.equal(v.stdout, 'VERDICT: worth doing · the `theme` hook already costs $HOME nothing\n');
    const verdict = ledger(r).at(-1);
    assert.deepEqual([verdict.kind, verdict.quest, verdict.verdict], ['verdict', id, 'worth doing']);
    assert.ok(!readFileSync(join(r.dir, '.git', 'xp', 'receipts.jsonl'), 'utf8').includes('theme'), 'no prose is stored');
  });

  it('notes that the next prompt answers a refusing verdict, and drops the note on a later one that refuses nothing', () => {
    const r = repo();
    const id = questId(startIn(r));
    const pending = join(r.config, 'xp', 'pending', `${SESSION}-refusal.json`);
    assert.equal(run(r, ['verdict', '--root', r.dir, '--issue', '7', '--session', SESSION, '--verdict', 'Already done'], 'done in #3').status, 0);
    const note = JSON.parse(readFileSync(pending, 'utf8'));
    assert.deepEqual([note.kind, note.quest, note.issue, note.verdict, note.class], ['refusal', id, 7, 'already done', 'ranger']);
    assert.equal(run(r, ['verdict', '--root', r.dir, '--issue', '7', '--session', SESSION, '--verdict', 'too big'], 'three pull requests').status, 0);
    assert.equal(existsSync(pending), false, 'too big refuses nothing');
  });

  it('prints the line and exits 4 when no quest is open for the issue, recording nothing', () => {
    const r = repo();
    const v = run(r, ['verdict', '--root', r.dir, '--issue', '9', '--session', SESSION, '--verdict', 'wrong'], 'it never did that');
    assert.equal(v.status, 4);
    assert.equal(v.stdout, 'VERDICT: wrong · it never did that\n');
    assert.match(v.stderr, /not recorded: no quest is open for #9/);
    assert.deepEqual(ledger(r), []);
    assert.equal(existsSync(join(r.config, 'xp', 'pending', `${SESSION}-refusal.json`)), false);
  });

  it("records a stop for the quest on this branch, or else the session's", () => {
    const r = repo();
    const id = questId(startIn(r));
    git(r.dir, 'switch', '-q', '-c', 'feat/7-thing');
    const s = run(r, ['stop', '--root', r.dir, '--session', SESSION, '--stop', 'converged'], 'nothing that blocks merge');
    assert.equal(s.status, 0, s.stderr);
    assert.equal(s.stdout, 'STOP: converged · nothing that blocks merge\n');
    const stop = ledger(r).at(-1);
    assert.deepEqual([stop.kind, stop.quest, stop.branch, stop.stop], ['stop', id, 'feat/7-thing', 'converged']);
    const elsewhere = run(r, ['stop', '--root', r.dir, '--session', OTHER, '--stop', 'needs you'], 'a person decides');
    assert.equal(elsewhere.status, 0, 'the stop above named this branch, so the branch finds the quest from any session');
    assert.equal(fold(ledger(r)).get(id).stops.length, 2);
  });

  it('exits 4 on a stop with no quest on the branch or in the session', () => {
    const r = repo();
    const s = run(r, ['stop', '--root', r.dir, '--session', SESSION, '--stop', 'cap reached'], 'one round left');
    assert.equal(s.status, 4);
    assert.equal(s.stdout, 'STOP: cap reached · one round left\n');
  });

  it('refuses a mistake in the call with exit 1, printing no line and recording nothing', () => {
    const r = repo();
    startIn(r);
    const before = ledger(r).length;
    for (const [args, why, what] of [
      [['verdict', '--root', r.dir, '--issue', '7', '--verdict', 'maybe'], 'x', /`--verdict` is one of/],
      [['verdict', '--root', r.dir, '--issue', '7', '--verdict', 'wrong'], '', /the why is required/],
      [['verdict', '--root', r.dir, '--issue', '7', '--verdict', 'wrong'], 'one\ntwo', /one line/],
      [['stop', '--root', r.dir, '--stop', 'finished'], 'x', /`--stop` is one of/],
      [['start', '--root', r.dir, '--issue', 'seven', '--session', SESSION], '', /takes an issue number/],
      [['start', '--root', r.dir, '--issue', '7', '--verdict', 'wrong'], '', /`start` takes no `--verdict`/],
      [['begin', '--root', r.dir], '', /unknown command `begin`/],
      [[], '', /no command/],
    ]) {
      const x = run(r, args, why);
      assert.equal(x.status, 1, `${args.join(' ')}: ${x.stdout}${x.stderr}`);
      assert.match(x.stderr, what);
      assert.match(x.stderr, /usage: quest\.mjs start/);
      assert.equal(x.stdout, '');
    }
    assert.equal(ledger(r).length, before);
  });
});

describe('quest.mjs status', () => {
  it("prints the open quest for an issue as its receipts tell it, and null when there is none", () => {
    const r = repo();
    const id = questId(startIn(r));
    run(r, ['verdict', '--root', r.dir, '--issue', '7', '--session', SESSION, '--verdict', 'worth doing'], 'small and clear');
    const s = run(r, ['status', '--root', r.dir, '--issue', '7']);
    assert.equal(s.status, 0, s.stderr);
    const answer = JSON.parse(s.stdout);
    assert.equal(answer.quest.id, id);
    assert.equal(answer.quest.verdict, 'worth doing');
    assert.equal(answer.repo, 'github:demo/todo');
    assert.equal(JSON.parse(run(r, ['status', '--root', r.dir, '--issue', '8']).stdout).quest, null);
  });
});

describe('quest.mjs works out where a resumed quest goes on', () => {
  const at = (minute) => `2026-11-24T10:${String(minute).padStart(2, '0')}:00.000Z`;
  const q = (over = {}) => ({ id: 'q-20261124-100000-aaaa', issue: 7, verdict: 'worth doing', stops: [], skills: [], pr: null, ...over });
  const work = (over = {}) => ({ branch: 'feat/7-clear', exists: true, ahead: 1, ...over });

  it('from its receipts and its branch, one stage after the last one it shows, never from a score', () => {
    const cases = [
      [q({ verdict: null }), work({ exists: false, ahead: 0 }), 'challenge'],
      [q({ verdict: 'already done' }), work({ exists: false, ahead: 0 }), 'challenge'],
      [q({ verdict: 'too big' }), work(), 'challenge'],
      [q(), work({ exists: false, ahead: 0 }), 'plan'],
      [q(), work({ ahead: 0 }), 'build'],
      [q(), work(), 'docs'],
      [q({ skills: [{ at: at(3), skill: 'xp:docs' }] }), work(), 'sync'],
      [q({ skills: [{ at: at(3), skill: 'xp:docs' }, { at: at(4), skill: 'xp:sync' }] }), work(), 'review'],
      [q({ skills: [{ at: at(5), skill: 'xp:review' }] }), work(), 'review'],
      [q({ stops: [{ at: at(6), stop: 'needs you' }] }), work(), 'review'],
      [q({ stops: [{ at: at(6), stop: 'converged' }] }), work(), 'after the review'],
      [q({ stops: [{ at: at(6), stop: 'nothing left' }], skills: [{ at: at(5), skill: 'simplify' }] }), work(), 'after the review'],
      [q({ stops: [{ at: at(6), stop: 'good enough' }], skills: [{ at: at(7), skill: 'simplify' }] }), work(), 'turn-in'],
      [q({ pr: { number: 31 } }), work(), 'turned in'],
    ];
    for (const [quest, w, next] of cases) assert.equal(nextOf(quest, w).next, next, JSON.stringify({ quest, w }));
    assert.match(nextOf(q({ stops: [{ at: at(6), stop: 'cap reached' }] }), work()).why, /cap reached: another round, or turning it in as it stands, is the user's call/);
  });

  it("resumes on the quest's branch, with how far it is ahead and the worktree that holds it", () => {
    const r = repo();
    git(r.dir, 'update-ref', 'refs/remotes/origin/main', 'main');
    questId(startIn(r));
    run(r, ['verdict', '--root', r.dir, '--issue', '7', '--session', SESSION, '--verdict', 'worth doing'], 'small and clear');
    const tree = mkdtempSync(join(tmpdir(), 'xp-quest-wt-'));
    made.push(tree);
    rmSync(tree, { recursive: true, force: true });
    git(r.dir, 'worktree', 'add', '-q', '-b', 'feat/7-clear', tree, 'main');
    writeFileSync(join(tree, 'todo.js'), 'module.exports = {};\n');
    commitAll(tree, 'the build');
    const s = startIn(r, OTHER);
    assert.equal(s.status, 0, s.stderr);
    const listed = git(r.dir, 'worktree', 'list', '--porcelain').split(/\r?\n/).find((l) => l.startsWith('worktree ') && l.includes('xp-quest-wt-')).slice('worktree '.length);
    assert.deepEqual(s.stdout.split('\n').slice(1, 4), ['NEXT: docs · feat/7-clear holds 1 commit from the gate stage', 'BRANCH: feat/7-clear · 1 commit ahead of origin/main', `WORKTREE: ${listed}`]);
    const answer = JSON.parse(run(r, ['status', '--root', r.dir, '--issue', '7']).stdout);
    assert.deepEqual([answer.next, answer.work.branch, answer.work.ahead], ['docs', 'feat/7-clear', 1]);
  });
});
