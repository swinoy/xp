// The status line, plugins/xp/scripts/statusline.mjs (D43), run as Claude Code runs it: a child process
// with the session's JSON on stdin and the configuration folder in CLAUDE_CONFIG_DIR. It prints one line
// with flavour on and one with it off, a line still without a save file or a quest, and starts no process
// at all (a spy preloaded into Node, proven on a planted git call first). It runs the same from the data
// folder, where the game hook copies it at a session's start, and its level arithmetic is the scorer's.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { TITLES, bar as saveBar, costOf as saveCost, levelOf as saveLevel } from '../plugins/xp/scripts/save.mjs';
import { bar, costOf, levelOf } from '../plugins/xp/scripts/statusline.mjs';
import { gameWords } from './lib/blind.mjs';
import { PLUGIN } from './lib/repo.mjs';

const SCRIPT = join(PLUGIN, 'scripts', 'statusline.mjs');
const HOOK = join(PLUGIN, 'hooks', 'game.mjs');
const SESSION = '0f8a2c4e-1b3d-4e5f-8a9b-0c1d2e3f4a5b';
const QUEST = 'q-20261125-101500-a1b2';
const base = mkdtempSync(join(tmpdir(), 'xp-statusline-'));
after(() => rmSync(base, { recursive: true, force: true }));
let n = 0;
const folder = (name) => {
  const d = join(base, `${name}-${++n}`);
  mkdirSync(d, { recursive: true });
  return d;
};

// A spy preloaded into Node: every child process the script starts is logged.
const SPY = join(base, 'spy.cjs');
writeFileSync(
  SPY,
  `const cp = require('child_process'); const fs = require('fs');
for (const name of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) {
  const orig = cp[name];
  cp[name] = function (...args) { fs.appendFileSync(process.env.XP_SPY_LOG, JSON.stringify([name, String(args[0])]) + '\\n'); return orig.apply(this, args); };
}
require('module').syncBuiltinESMExports();
`,
);

/** A configuration folder: a save with `xp` (none for null), preferences with `flavour`, and a quest in play. */
function config({ xp = 520, flavour = null, quest = true, klass = { class: 'ranger', icon: '🏹', plain: 'waits only at the push · 1 review round' } } = {}) {
  const dir = folder('config');
  mkdirSync(join(dir, 'xp', 'sessions'), { recursive: true });
  if (xp !== null) writeFileSync(join(dir, 'xp', 'save.json'), JSON.stringify({ version: 1, xp, achievements: {}, quests: [] }));
  if (flavour) writeFileSync(join(dir, 'xp', 'preferences.md'), `---\nflavour: ${flavour}\n---\n`);
  if (quest) {
    const ledger = join(folder('git'), 'receipts.jsonl');
    const skill = (s, minute) => JSON.stringify({ v: 1, at: `2026-11-25T10:${minute}:00.000Z`, kind: 'skill', quest: QUEST, session: SESSION, skill: s, via: 'tool' });
    writeFileSync(ledger, [
      JSON.stringify({ v: 1, at: '2026-11-25T10:15:00.000Z', kind: 'start', quest: QUEST, session: SESSION, issue: 12, repo: 'github:demo/todo' }),
      skill('xp:challenge', 16), skill('xp:plan', 17), skill('xp:build', 20), skill('xp:test-first', 21), skill('xp:gate', 30),
      skill('xp:docs', 31), skill('xp:sync', 32), skill('xp:review', 33), skill('code-review', 34), skill('xp:gate', 40),
      // Another quest's receipt, further on, which is none of this one's business.
      JSON.stringify({ v: 1, at: '2026-11-25T10:41:00.000Z', kind: 'skill', quest: 'q-20261125-090000-ffff', skill: 'xp:turn-in' }),
    ].join('\n') + '\n');
    writeFileSync(join(dir, 'xp', 'sessions', `${SESSION}.json`), JSON.stringify({ v: 1, session: SESSION, quest: QUEST, issue: 12, ledger, ...klass, title: 'add a dark-mode toggle' }));
  }
  return dir;
}

/** Runs the status line as Claude Code does; `spy` logs every child process it starts. */
function line(dir, input = { session_id: SESSION, hook_event_name: 'Status' }, { script = SCRIPT, spy = false, args = [] } = {}) {
  const log = join(base, `spy-${++n}.log`);
  writeFileSync(log, '');
  const stdin = typeof input === 'string' ? input : JSON.stringify(input);
  const r = spawnSync(process.execPath, [...(spy ? ['--require', SPY] : []), script, ...args], { input: stdin, encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: dir, XP_SPY_LOG: log }, timeout: 30_000 });
  return { status: r.status, out: r.stdout, err: r.stderr, spawned: readFileSync(log, 'utf8').split('\n').filter(Boolean) };
}

describe('the status line', () => {
  let spyPassed = false;

  it('with flavour on: the class, the level, the quest, how far along the map it is, and the XP', () => {
    const r = line(config());
    assert.equal(r.status, 0, r.err);
    assert.equal(r.out, '🏹 ranger · Lv 4 · #12 add a dark-mode… · ▰▰▰▰▰▰▰▱▱ review · 520 XP\n');
  });

  it('with flavour off: what the class does, the issue and the stage, and nothing of the game', () => {
    const r = line(config({ flavour: 'off' }));
    assert.equal(r.status, 0, r.err);
    assert.equal(r.out, 'waits only at the push · #12 · 7/9 review\n');
    assert.deepEqual(gameWords(r.out), []);
  });

  it('starts at level 1 without a save file, and shows where you stand with no quest in play', () => {
    assert.equal(line(config({ xp: null })).out, '🏹 ranger · Lv 1 · #12 add a dark-mode… · ▰▰▰▰▰▰▰▱▱ review · 0 XP\n');
    assert.equal(line(config({ quest: false })).out, 'Lv 4 Journeyman · ▰▰▰▱▱▱▱▱▱▱ · 520 XP\n');
    assert.equal(line(config({ quest: false, flavour: 'off' })).out, 'xp · no quest in play\n');
  });

  it("prints a line and exits 0 on input it can't read, a session id that isn't one, or a broken note", () => {
    const dir = config();
    writeFileSync(join(dir, 'xp', 'sessions', `${SESSION}.json`), '{broken');
    for (const input of ['', 'not json', '[]', { session_id: '../../etc' }, { session_id: SESSION }]) {
      const r = line(dir, input);
      assert.equal(r.status, 0, `${JSON.stringify(input)}: ${r.err}`);
      assert.match(r.out, /^Lv 4 Journeyman · ▰▰▰▱▱▱▱▱▱▱ · 520 XP\n$/, JSON.stringify(input));
    }
  });

  it('CONTROL: the spy logs a git call made through an ESM import', () => {
    const control = join(base, 'control.mjs');
    writeFileSync(control, "import { execFileSync } from 'node:child_process';\nexecFileSync('git', ['--version']);\n");
    const log = join(base, 'control.log');
    writeFileSync(log, '');
    spawnSync(process.execPath, ['--require', SPY, control], { encoding: 'utf8', env: { ...process.env, XP_SPY_LOG: log } });
    assert.match(readFileSync(log, 'utf8'), /\["execFileSync","git"\]/);
    spyPassed = true;
  });

  it('never runs git, or any other process', () => {
    assert.ok(spyPassed, 'its planted control did not pass first, so a quiet spy here would prove nothing');
    for (const dir of [config(), config({ flavour: 'off' }), config({ quest: false })]) {
      const r = line(dir, undefined, { spy: true });
      assert.equal(r.status, 0, r.err);
      assert.deepEqual(r.spawned, []);
    }
  });

  it('runs the same from the data folder, with the titles table beside it and nothing else of xp', () => {
    const data = folder('data');
    copyFileSync(SCRIPT, join(data, 'statusline.mjs'));
    copyFileSync(join(PLUGIN, 'game', 'titles.json'), join(data, 'titles.json'));
    const dir = config();
    assert.equal(line(dir, undefined, { script: join(data, 'statusline.mjs') }).out, line(dir).out);
  });

  it('prints the command for the settings, node on its own path in forward slashes', () => {
    const data = folder('data');
    copyFileSync(SCRIPT, join(data, 'statusline.mjs'));
    const r = line(config(), '', { script: join(data, 'statusline.mjs'), args: ['--print-command'] });
    assert.equal(r.status, 0, r.err);
    assert.equal(r.out, `node "${join(data, 'statusline.mjs').replaceAll('\\', '/')}"\n`);
    assert.ok(!r.out.includes('\\'));
  });

  it("does the scorer's level arithmetic: the card and the status line can't disagree about a level", () => {
    for (let xp = 0; xp <= 3000; xp += 7) {
      assert.deepEqual(levelOf(xp, TITLES), saveLevel(xp), `levelOf(${xp})`);
      assert.equal(bar(xp, TITLES), saveBar(xp), `bar(${xp})`);
    }
    for (let level = 1; level <= 20; level++) assert.equal(costOf(level, TITLES), saveCost(level));
  });
});

describe("the game hook keeps the status line in the data folder at a session's start", () => {
  const hook = (dir, data, { spy = false } = {}) => {
    const log = join(base, `spy-${++n}.log`);
    writeFileSync(log, '');
    const r = spawnSync(process.execPath, [...(spy ? ['--require', SPY] : []), HOOK], { input: JSON.stringify({ session_id: SESSION, hook_event_name: 'SessionStart', source: 'startup' }), encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: dir, CLAUDE_PLUGIN_DATA: data, XP_SPY_LOG: log }, timeout: 30_000 });
    return { status: r.status, out: r.stdout, spawned: readFileSync(log, 'utf8').split('\n').filter(Boolean) };
  };

  it('copies the script and the titles once, again only when either changed, and prints nothing', () => {
    const data = folder('data');
    const dir = config();
    const r = hook(dir, data, { spy: true });
    assert.equal(r.status, 0);
    assert.equal(r.out, '', 'a SessionStart hook that prints hands its text to the model');
    assert.deepEqual(r.spawned, []);
    const copied = join(data, 'statusline', 'statusline.mjs');
    assert.equal(readFileSync(copied, 'utf8'), readFileSync(SCRIPT, 'utf8'));
    assert.equal(readFileSync(join(data, 'statusline', 'titles.json'), 'utf8'), readFileSync(join(PLUGIN, 'game', 'titles.json'), 'utf8'));
    const old = new Date('2026-01-01T00:00:00Z');
    utimesSync(copied, old, old);
    hook(dir, data);
    assert.equal(statSync(copied).mtimeMs, old.getTime(), 'an unchanged copy is left alone');
    writeFileSync(copied, '// an older version\n');
    hook(dir, data);
    assert.equal(readFileSync(copied, 'utf8'), readFileSync(SCRIPT, 'utf8'), 'a changed one is copied again');
  });

  it('prunes session and pending notes older than two weeks, and keeps the rest', () => {
    const dir = config();
    mkdirSync(join(dir, 'xp', 'pending'), { recursive: true });
    const stale = [join(dir, 'xp', 'sessions', 'old-session-0001.json'), join(dir, 'xp', 'pending', 'old-session-0001-score.json')];
    const fresh = [join(dir, 'xp', 'sessions', `${SESSION}.json`), join(dir, 'xp', 'pending', `${SESSION}-refusal.json`)];
    for (const f of [...stale, fresh[1]]) writeFileSync(f, '{}');
    const old = new Date(Date.now() - 15 * 86_400_000);
    for (const f of stale) utimesSync(f, old, old);
    const keep = join(dir, 'xp', 'save.json');
    utimesSync(keep, old, old);
    assert.equal(hook(dir, folder('data')).status, 0);
    for (const f of stale) assert.equal(existsSync(f), false, f);
    for (const f of [...fresh, keep]) assert.ok(existsSync(f), f);
  });

  it('runs with no data folder at all, and copies nothing', () => {
    const dir = config();
    const r = spawnSync(process.execPath, [HOOK], { input: JSON.stringify({ session_id: SESSION, hook_event_name: 'SessionStart' }), encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: dir, CLAUDE_PLUGIN_DATA: '' }, timeout: 30_000 });
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
  });
});
