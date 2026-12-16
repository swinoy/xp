// The game's hook, plugins/xp/hooks/game.mjs (D39, D40), run as Claude Code runs it: a child process with
// one event's JSON on stdin. It must exit 0 whatever happens, answer only with the fields its event
// allows, start no process at all on its idle path (a spy preloaded into Node logs every child process,
// proven on a planted git call first), log the stages, and score a pull request and an agreed refusal end
// to end, with gh a stand-in on PATH and git the real one.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, describe, it } from 'node:test';

import { read } from '../plugins/xp/scripts/ledger.mjs';
import { PLUGIN, commitAll, fixtureRepo, git, readJson } from './lib/repo.mjs';

const HOOK = join(PLUGIN, 'hooks', 'game.mjs');
const QUEST = join(PLUGIN, 'scripts', 'quest.mjs');
const SESSION = '0f8a2c4e-1b3d-4e5f-8a9b-0c1d2e3f4a5b';
const base = mkdtempSync(join(tmpdir(), 'xp-game-'));
const repos = [];
after(() => [base, ...repos].forEach((d) => rmSync(d, { recursive: true, force: true })));
let n = 0;
const folder = (name) => {
  const d = join(base, `${name}-${++n}`);
  mkdirSync(d, { recursive: true });
  return d;
};

// A spy preloaded into Node: every child process the hook starts is logged, whichever way it is imported.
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

// A stand-in gh, first on PATH, answering from a table and logging each call.
const STUB = join(base, 'gh-stub.cjs');
writeFileSync(
  STUB,
  `const fs = require('fs'); const args = process.argv.slice(2);
fs.appendFileSync(process.env.XP_GH_LOG, args.join(' ') + '\\n');
const rows = JSON.parse(fs.readFileSync(process.env.XP_GH_TABLE, 'utf8'));
const row = rows.find((r) => new RegExp(r.match).test(args.join(' ')));
if (!row) { process.stderr.write('stand-in gh: no answer\\n'); process.exit(1); }
process.stdout.write(row.stdout || ''); process.exit(row.exit || 0);
`,
);
const BIN = folder('bin');
if (process.platform === 'win32') writeFileSync(join(BIN, 'gh.cmd'), `@"${process.execPath}" "${STUB}" %*\r\n`);
else {
  writeFileSync(join(BIN, 'gh'), `#!/bin/sh\nexec "${process.execPath}" "${STUB}" "$@"\n`);
  chmodSync(join(BIN, 'gh'), 0o755);
}

/** Runs the hook as Claude Code does, with `payload` on stdin; `spy` logs every child process it starts. */
function hook(payload, { config, spy = false, gh = [] } = {}) {
  const log = join(base, `spy-${++n}.log`);
  const ghLog = join(base, `gh-${n}.log`);
  const table = join(base, `gh-table-${n}.json`);
  writeFileSync(log, '');
  writeFileSync(ghLog, '');
  writeFileSync(table, JSON.stringify(gh));
  const path = Object.entries(process.env).find(([k]) => /^path$/i.test(k))?.[1] ?? '';
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^path$/i.test(k))), PATH: `${BIN}${delimiter}${path}`, CLAUDE_CONFIG_DIR: config, XP_SPY_LOG: log, XP_GH_LOG: ghLog, XP_GH_TABLE: table };
  const input = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const r = spawnSync(process.execPath, [...(spy ? ['--require', SPY] : []), HOOK], { input, encoding: 'utf8', env, timeout: 60_000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, spawned: readFileSync(log, 'utf8').split('\n').filter(Boolean), gh: readFileSync(ghLog, 'utf8').split('\n').filter(Boolean) };
}

const ev = (event, extra = {}) => ({ session_id: SESSION, hook_event_name: event, cwd: base, ...extra });
const IDLE = [
  ev('PreToolUse', { tool_name: 'Skill', tool_input: { skill: 'xp:plan' } }),
  ev('UserPromptExpansion', { expansion_type: 'slash_command', command_name: 'xp:review', command_args: '1' }),
  // A command the `if` filter can't read, so the hook runs (M4), though it opens no pull request.
  ev('PostToolUse', { tool_name: 'Bash', tool_input: { command: 'echo "$(git --version)"' }, tool_response: { stdout: 'git version 2.56.0' } }),
  // One that only names quest.mjs, which the hook reads without running git.
  ev('PostToolUse', { tool_name: 'Bash', tool_input: { command: 'grep -n start scripts/quest.mjs' }, tool_response: { stdout: 'QUEST: #7 · started · q-20261124-100000-aaaa' } }),
  ev('Stop', { stop_hook_active: false, last_assistant_message: 'done' }),
  ev('UserPromptSubmit', { prompt: 'agree' }),
];

/** What the hook printed, as JSON, or null when it printed nothing; plain text fails the test. */
const output = (r) => (r.stdout.trim() ? JSON.parse(r.stdout) : null);
const ALLOWED = { Stop: ['systemMessage'], UserPromptSubmit: ['decision', 'reason', 'hookSpecificOutput', 'systemMessage'] };

describe('the game hook fails open and keeps its idle path empty', () => {
  let spyPassed = false;

  it('CONTROL: the spy logs a git call made through an ESM import, as the hook would make one', () => {
    const control = join(base, 'control.mjs');
    writeFileSync(control, "import { execFileSync } from 'node:child_process';\nexecFileSync('git', ['--version']);\n");
    const log = join(base, 'control.log');
    writeFileSync(log, '');
    spawnSync(process.execPath, ['--require', SPY, control], { encoding: 'utf8', env: { ...process.env, XP_SPY_LOG: log } });
    assert.match(readFileSync(log, 'utf8'), /\["execFileSync","git"\]/);
    spyPassed = true;
  });

  it('starts no process, prints nothing and exits 0 on every event when no quest is in play', () => {
    assert.ok(spyPassed, 'its planted control did not pass first, so a quiet spy here would prove nothing');
    const config = folder('config');
    for (const payload of IDLE) {
      const r = hook(payload, { config, spy: true });
      assert.equal(r.status, 0, `${payload.hook_event_name}: ${r.stderr}`);
      assert.equal(r.stdout, '', payload.hook_event_name);
      assert.deepEqual(r.spawned, [], `${payload.hook_event_name} started a process on its idle path`);
    }
  });

  it("exits 0 and prints nothing on input it can't read, or a session id that isn't one", () => {
    const config = folder('config');
    for (const stdin of ['', 'not json', '[]', JSON.stringify({ hook_event_name: 'Stop' }), JSON.stringify({ ...IDLE[3], session_id: '../../etc' })]) {
      const r = hook(stdin, { config });
      assert.equal(r.status, 0, stdin);
      assert.equal(r.stdout, '', stdin);
    }
  });

  it('exits 0 with at most an allowed field when its notes are broken', () => {
    const config = folder('config');
    mkdirSync(join(config, 'xp', 'pending'), { recursive: true });
    mkdirSync(join(config, 'xp', 'sessions'), { recursive: true });
    writeFileSync(join(config, 'xp', 'pending', `${SESSION}-score.json`), JSON.stringify({ quest: 'q-20261124-100000-aaaa', ledger: join(base, 'nowhere', 'receipts.jsonl') }));
    writeFileSync(join(config, 'xp', 'pending', `${SESSION}-refusal.json`), '{broken');
    writeFileSync(join(config, 'xp', 'sessions', `${SESSION}.json`), JSON.stringify({ quest: 'q-20261124-100000-aaaa', ledger: folder('a-folder-not-a-file') }));
    for (const payload of IDLE) {
      const r = hook(payload, { config });
      assert.equal(r.status, 0, `${payload.hook_event_name}: ${r.stderr}`);
      const out = output(r);
      if (out) assert.ok(Object.keys(out).every((k) => (ALLOWED[payload.hook_event_name] ?? []).includes(k)), `${payload.hook_event_name}: ${r.stdout}`);
    }
  });
});

/** A repo with facts and a GitHub origin, on main, and a configuration folder of its own. */
function questRepo() {
  const dir = fixtureRepo('xp-game-repo-');
  repos.push(dir);
  const config = folder('config');
  mkdirSync(join(dir, '.claude'));
  writeFileSync(join(dir, '.claude', 'xp.md'), ['---', 'gate: node -e "process.exit(0)"', 'base_branch: main', 'queue: open', 'protected_paths: none', 'backlog: none', '---', ''].join('\n'));
  writeFileSync(join(dir, 'todo.js'), 'module.exports = {};\n');
  commitAll(dir, 'base');
  git(dir, 'update-ref', 'refs/remotes/origin/main', 'main');
  git(dir, 'remote', 'add', 'origin', 'https://github.com/demo/todo.git');
  return { dir, config, env: { ...process.env, CLAUDE_CONFIG_DIR: config }, ledger: join(dir, '.git', 'xp', 'receipts.jsonl') };
}

/** A quest in play: a repo on its work branch, its ledger, and this session's note naming it. */
function inPlay(extra = []) {
  const r = questRepo();
  const start = spawnSync(process.execPath, [QUEST, 'start', '--root', r.dir, '--issue', '7', ...extra, '--session', SESSION], { encoding: 'utf8', env: r.env });
  return { ...r, quest: /(q-\S+)/.exec(start.stdout)[1] };
}

describe('the game hook logs the stages of a quest in play', () => {
  it('a stage the model starts and one you type, but no skill outside the quest', () => {
    const q = inPlay();
    hook(ev('PreToolUse', { tool_name: 'Skill', tool_input: { skill: 'xp:plan', args: '7' } }), { config: q.config });
    hook(ev('UserPromptExpansion', { expansion_type: 'slash_command', command_name: 'xp:review', command_args: '1 from=1', command_source: 'plugin' }), { config: q.config });
    hook(ev('PreToolUse', { tool_name: 'Skill', tool_input: { skill: 'code-review', args: 'high a...b' } }), { config: q.config });
    for (const skill of ['frontend-design:frontend-design', 'xp:quest', 'review']) hook(ev('PreToolUse', { tool_name: 'Skill', tool_input: { skill } }), { config: q.config });
    const logged = read(q.ledger).filter((r) => r.kind === 'skill').map((r) => [r.skill, r.via, r.quest]);
    assert.deepEqual(logged, [['xp:plan', 'tool', q.quest], ['xp:review', 'typed', q.quest], ['code-review', 'tool', q.quest]]);
  });
});

describe('the game hook scores a pull request at the end of the turn that opened it', () => {
  const VIEW = (head) => ({ number: 31, url: 'https://github.com/demo/todo/pull/31', title: 'Clear every ticked to-do at once', isDraft: true, state: 'OPEN', headRefName: 'feat/7-clear', headRefOid: head, baseRefName: 'main', closingIssuesReferences: [{ number: 7 }], body: 'Closes #7' });

  /** The quest built and pushed: a commit on its branch, a green gate and a converged stop. */
  function built(extra = []) {
    const q = inPlay(extra);
    git(q.dir, 'switch', '-q', '-c', 'feat/7-clear');
    writeFileSync(join(q.dir, 'todo.js'), 'module.exports = { clearDone: (t) => t.filter((x) => !x.done) };\n');
    commitAll(q.dir, 'Clear every ticked to-do at once (#7)');
    const g = spawnSync(process.execPath, [join(PLUGIN, 'scripts', 'gate.mjs'), '--root', q.dir, '--session', SESSION], { encoding: 'utf8', env: q.env });
    assert.equal(g.status, 0, g.stdout + g.stderr);
    spawnSync(process.execPath, [QUEST, 'stop', '--root', q.dir, '--session', SESSION, '--stop', 'converged'], { input: 'nothing that blocks merge', encoding: 'utf8', env: q.env });
    return { ...q, head: git(q.dir, 'rev-parse', 'HEAD') };
  }
  const created = (q, command) => ev('PostToolUse', { cwd: q.dir, tool_name: 'Bash', tool_input: { command }, tool_response: { stdout: 'https://github.com/demo/todo/pull/31\n', stderr: '', interrupted: false } });
  const CREATE = 'cd "{dir}" && gh pr create --draft --base main --head feat/7-clear --title "Clear every ticked to-do at once" --body-file "$TMPDIR/body.md"';

  it('names on the card the class the quest played, from the session that started it', () => {
    const q = built(['--class', 'knight']);
    hook(created(q, CREATE.replace('{dir}', q.dir)), { config: q.config });
    assert.equal(readJson(join(q.config, 'xp', 'pending', `${SESSION}-score.json`)).class, 'knight');
    const stop = hook(ev('Stop', { cwd: q.dir }), { config: q.config, gh: [{ match: '^pr view 31 ', stdout: JSON.stringify(VIEW(q.head)) }] });
    assert.match(output(stop).systemMessage, /^🏁 LEVEL COMPLETE · knight · (?:\d+ min|under a minute)$/m);
    assert.equal(JSON.parse(readFileSync(join(q.config, 'xp', 'save.json'), 'utf8')).quests[0].class, 'knight');
  });

  it('with flavour off, ends the turn with one plain line of what was recorded, and the save keeps score', () => {
    const q = built();
    writeFileSync(join(q.config, 'xp', 'preferences.md'), '---\nflavour: off\n---\n');
    hook(created(q, CREATE.replace('{dir}', q.dir)), { config: q.config });
    const stop = hook(ev('Stop', { cwd: q.dir }), { config: q.config, gh: [{ match: '^pr view 31 ', stdout: JSON.stringify(VIEW(q.head)) }] });
    assert.match(output(stop).systemMessage, /^Recorded · #7 → draft PR #31 · no test seen failing first · review converged · \+1 −1$/);
    assert.ok(JSON.parse(readFileSync(join(q.config, 'xp', 'save.json'), 'utf8')).xp > 0);
  });

  it('records the pull request, waits for the turn to end, then scores it once and shows the card', () => {
    const q = built();
    const post = hook(created(q, CREATE.replace('{dir}', q.dir)), { config: q.config });
    assert.equal(post.status, 0, post.stderr);
    assert.equal(post.stdout, '', 'PostToolUse answers nothing');
    assert.deepEqual(read(q.ledger).filter((r) => r.kind === 'pr').map((r) => [r.quest, r.number, r.branch, r.base]), [[q.quest, 31, 'feat/7-clear', 'main']]);
    const waiting = join(q.config, 'xp', 'pending', `${SESSION}-score.json`);
    assert.ok(existsSync(waiting));

    const table = [{ match: '^pr view 31 --repo demo/todo --json ', stdout: JSON.stringify(VIEW(q.head)) }];
    const stop = hook(ev('Stop', { cwd: q.dir }), { config: q.config, gh: table });
    assert.equal(stop.status, 0, stop.stderr);
    const out = output(stop);
    assert.deepEqual(Object.keys(out), ['systemMessage']);
    assert.match(out.systemMessage, /^🏁 LEVEL COMPLETE/);
    assert.match(out.systemMessage, /^→ draft PR #31$/m);
    assert.match(out.systemMessage, /^⭐ \+150 XP · quest 100 · converged 30$/m);
    assert.match(out.systemMessage, /^⭐ small diff 20$/m);
    assert.deepEqual(stop.gh, [`pr view 31 --repo demo/todo --json number,url,title,isDraft,state,headRefName,headRefOid,baseRefName,closingIssuesReferences,body`], 'one gh call');
    assert.equal(existsSync(waiting), false);
    assert.equal(readJson(join(q.config, 'xp', 'save.json')).xp, 150);
    assert.equal(read(q.ledger).at(-1).kind, 'end');

    const again = hook(ev('Stop', { cwd: q.dir }), { config: q.config, gh: table });
    assert.equal(again.stdout, '', 'nothing waits any more');
    assert.deepEqual(again.gh, []);
  });

  it('keeps the score waiting when gh fails, and says so to you alone', () => {
    const q = built();
    hook(created(q, CREATE.replace('{dir}', q.dir)), { config: q.config });
    const stop = hook(ev('Stop'), { config: q.config, gh: [] });
    assert.equal(stop.status, 0);
    assert.match(output(stop).systemMessage, /^xp: the quest's card waits \(gh pr view didn't answer/);
    assert.equal(readJson(join(q.config, 'xp', 'pending', `${SESSION}-score.json`)).attempts, 1);
    assert.equal(existsSync(join(q.config, 'xp', 'save.json')), false);
  });

  it('records nothing for a pull request no quest opened', () => {
    const config = folder('config');
    const dir = fixtureRepo('xp-game-noquest-');
    repos.push(dir);
    commitAll(dir, 'base');
    const r = hook(ev('PostToolUse', { cwd: dir, tool_name: 'Bash', tool_input: { command: 'gh pr create --draft --head feat/9-x' }, tool_response: { stdout: 'https://github.com/demo/todo/pull/40' } }), { config });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '');
    assert.equal(existsSync(join(config, 'xp', 'pending')), false);
    assert.equal(existsSync(join(dir, '.git', 'xp', 'receipts.jsonl')), false);
  });

  it("records nothing for a pull request opened in another repo than the quest's", () => {
    const q = built();
    const other = ev('PostToolUse', { cwd: q.dir, tool_name: 'Bash', tool_input: { command: 'gh pr create --draft --head feat/7-clear --repo someone/else' }, tool_response: { stdout: 'https://github.com/someone/else/pull/5\n' } });
    assert.equal(hook(other, { config: q.config }).stdout, '');
    assert.equal(existsSync(join(q.config, 'xp', 'pending', `${SESSION}-score.json`)), false);
    assert.deepEqual(read(q.ledger).filter((r) => r.kind === 'pr'), []);
  });

  it('records a pull request opened through PowerShell, whose tool the Bash entry never sees, and scores it', () => {
    const viaPs = (q, command) => ({ ...created(q, command), tool_name: 'PowerShell' });
    const q = built();
    // From another folder: PowerShell's own way of moving there, as the measured payload had it.
    hook(viaPs(q, `Set-Location -Path '${q.dir}'; gh pr create --draft --base main --head feat/7-clear --title "Clear every ticked to-do at once" --body-file body.md`), { config: q.config });
    assert.deepEqual(read(q.ledger).filter((r) => r.kind === 'pr').map((r) => [r.quest, r.number, r.branch, r.base]), [[q.quest, 31, 'feat/7-clear', 'main']]);
    const stop = hook(ev('Stop', { cwd: q.dir }), { config: q.config, gh: [{ match: '^pr view 31 ', stdout: JSON.stringify(VIEW(q.head)) }] });
    assert.match(output(stop).systemMessage, /^🏁 LEVEL COMPLETE/);
  });

  it('reads PowerShell as PowerShell: cd and its aliases, the call operator, gh.exe, and a mention that opens nothing', () => {
    const viaPs = (q, command) => ({ ...created(q, command), tool_name: 'PowerShell', cwd: base });
    for (const command of [
      `cd "{dir}"; gh pr create --draft --head feat/7-clear --base main`,
      `sl '{dir}'; & gh.exe pr create --draft --head feat/7-clear --base main`,
      `Push-Location {dir}; gh pr create --draft --head feat/7-clear --base main; Pop-Location`,
    ]) {
      const q = built();
      hook(viaPs(q, command.replace('{dir}', q.dir)), { config: q.config });
      assert.equal(read(q.ledger).filter((r) => r.kind === 'pr').length, 1, command);
    }
    const q = built();
    for (const command of ['Write-Output "gh pr create --draft"', "git commit -m 'gh pr create'", '# gh pr create --draft']) {
      hook(viaPs(q, command), { config: q.config });
    }
    assert.deepEqual(read(q.ledger).filter((r) => r.kind === 'pr'), []);
  });

  it('reads the command as the guard does: no pull request for a command that only mentions one', () => {
    const q = built();
    for (const command of ['echo "gh pr create --draft"', 'git commit -m "gh pr create"']) {
      hook(created(q, command), { config: q.config });
    }
    assert.equal(existsSync(join(q.config, 'xp', 'pending', `${SESSION}-score.json`)), false);
    assert.deepEqual(read(q.ledger).filter((r) => r.kind === 'pr'), []);
  });
});

describe('the game hook answers the very next prompt after a refusing verdict', () => {
  /** A quest whose challenge turned the issue down. */
  function refused() {
    const q = inPlay();
    const v = spawnSync(process.execPath, [QUEST, 'verdict', '--root', q.dir, '--issue', '7', '--session', SESSION, '--verdict', 'already done'], { input: 'the footer shows it', encoding: 'utf8', env: q.env });
    assert.equal(v.status, 0, v.stderr);
    return q;
  }

  it('`agree` scores it and blocks the prompt with the card; `agree` again changes nothing', () => {
    const q = refused();
    const r = hook(ev('UserPromptSubmit', { prompt: 'agree' }), { config: q.config });
    assert.equal(r.status, 0, r.stderr);
    const out = output(r);
    assert.deepEqual(Object.keys(out), ['decision', 'reason', 'hookSpecificOutput']);
    assert.equal(out.decision, 'block');
    assert.deepEqual(out.hookSpecificOutput, { hookEventName: 'UserPromptSubmit', suppressOriginalPrompt: true });
    assert.match(out.reason, /^🏁 LEVEL COMPLETE[\s\S]*turned down at the challenge\n❎ already done · you agreed[\s\S]*wise refusal 50/);
    const save = readFileSync(join(q.config, 'xp', 'save.json'), 'utf8');
    assert.deepEqual(read(q.ledger).slice(-2).map((x) => x.kind), ['agreed', 'end']);

    const twice = hook(ev('UserPromptSubmit', { prompt: '  agree\n' }), { config: q.config });
    assert.equal(output(twice).reason, out.reason, 'the same card');
    assert.equal(readFileSync(join(q.config, 'xp', 'save.json'), 'utf8'), save, 'the save is as it was');
    assert.equal(read(q.ledger).filter((x) => x.kind === 'agreed').length, 1);

    const next = hook(ev('UserPromptSubmit', { prompt: 'what next?' }), { config: q.config });
    assert.equal(next.stdout, '', 'any other prompt goes to the model untouched');
    assert.equal(hook(ev('UserPromptSubmit', { prompt: 'agree' }), { config: q.config }).stdout, '', 'and the card is done');
  });

  it('anything else declines it, untouched; a later `agree` scores nothing', () => {
    const q = refused();
    const r = hook(ev('UserPromptSubmit', { prompt: 'why do you think so?' }), { config: q.config });
    assert.equal(r.stdout, '');
    assert.equal(read(q.ledger).at(-1).kind, 'declined');
    assert.equal(hook(ev('UserPromptSubmit', { prompt: 'agree' }), { config: q.config }).stdout, '');
    assert.equal(existsSync(join(q.config, 'xp', 'save.json')), false);
  });
});

describe('the game hook answers /xp:stats itself (D44)', () => {
  const save = (config) => {
    mkdirSync(join(config, 'xp'), { recursive: true });
    writeFileSync(join(config, 'xp', 'save.json'), JSON.stringify({ version: 1, xp: 520, achievements: { 'press-start': '2026-11-02' }, quests: [{ quest: 'github:demo/todo#12', id: 'q-20261125-101500-a1b2', ended: 'turned-in', class: 'ranger', pr: 31, title: 'Add a dark-mode toggle', xp: 200, earned: { turned_in: 100, red_first: 40, converged: 30, small_diff: 20, docs: 10 }, date: '2026-11-25', evidence: { stages: ['pick', 'challenge'], red_first: 4, stop: 'converged', fixed: 3, written: 1, diff: { additions: 142, deletions: 38, files: 7 } } }] }));
  };

  it('blocks the prompt with where you stand as its reason, so no model turn runs, and starts no process', () => {
    const config = folder('config');
    save(config);
    const r = hook(ev('UserPromptSubmit', { prompt: '/xp:stats' }), { config, spy: true });
    assert.equal(r.status, 0, r.stderr);
    const out = output(r);
    assert.deepEqual(Object.keys(out).toSorted(), ['decision', 'hookSpecificOutput', 'reason']);
    assert.equal(out.decision, 'block');
    assert.equal(out.hookSpecificOutput.suppressOriginalPrompt, true);
    assert.match(out.reason, /^📈 Lv 4 Journeyman · 520 XP · 180 to Lv 5$/m);
    assert.match(out.reason, /^🏆 🎮 Press Start, 2026-11-02$/m);
    assert.match(out.reason, /^· 2026-11-25 · demo\/todo#12 · turned in · \+200$/m);
    assert.match(out.reason, /^🏁 LEVEL COMPLETE · ranger/, 'it opens with the last quest\'s card, which the app shows unfolded');
    assert.deepEqual(r.spawned, []);
  });

  it('answers a fresh player too, and in plain words with flavour off', () => {
    const config = folder('config');
    assert.match(output(hook(ev('UserPromptSubmit', { prompt: '/xp:stats' }), { config })).reason, /^📈 Lv 1 Apprentice · 0 XP · 100 to Lv 2$/m);
    save(config);
    writeFileSync(join(config, 'xp', 'preferences.md'), '---\nflavour: off\n---\n');
    const plain = output(hook(ev('UserPromptSubmit', { prompt: '  /xp:stats please' }), { config })).reason;
    assert.equal(plain, 'Recorded · #12 → draft PR #31 · 4 tests seen failing first · review converged · +142 −38\n\nwaits only at the push · 1 review round\nQuests recorded: 1 turned in, 0 turned down\n2026-11-25 · demo/todo#12 · turned in');
  });

  it('leaves a prompt that only mentions it to the model, and a refusal waiting for its answer waits on', () => {
    const q = inPlay();
    spawnSync(process.execPath, [QUEST, 'verdict', '--root', q.dir, '--issue', '7', '--session', SESSION, '--verdict', 'already done'], { input: 'the footer already says it', encoding: 'utf8', env: q.env });
    assert.equal(hook(ev('UserPromptSubmit', { prompt: 'what does /xp:stats show?' }), { config: q.config }).stdout, '');
    assert.equal(existsSync(join(q.config, 'xp', 'pending', `${SESSION}-refusal.json`)), false, 'a question about it is the next prompt, and declines the refusal');
    const q2 = inPlay();
    spawnSync(process.execPath, [QUEST, 'verdict', '--root', q2.dir, '--issue', '7', '--session', SESSION, '--verdict', 'already done'], { input: 'the footer already says it', encoding: 'utf8', env: q2.env });
    assert.equal(output(hook(ev('UserPromptSubmit', { prompt: '/xp:stats' }), { config: q2.config })).decision, 'block');
    assert.ok(existsSync(join(q2.config, 'xp', 'pending', `${SESSION}-refusal.json`)), '/xp:stats answers no verdict');
    assert.equal(output(hook(ev('UserPromptSubmit', { prompt: 'agree' }), { config: q2.config })).decision, 'block', 'agree still scores it');
  });
});

describe("under Claude Code's sandbox the hook writes the notes the shell can't (D53)", () => {
  const TITLE = 'Clear every ticked to-do at once';
  const VIEW = (head) => ({ number: 31, url: 'https://github.com/demo/todo/pull/31', title: TITLE, isDraft: true, state: 'OPEN', headRefName: 'feat/7-clear', headRefOid: head, baseRefName: 'main', closingIssuesReferences: [{ number: 7 }], body: 'Closes #7' });

  /**
   * Runs `run` as the sandbox runs the shell: the notes' folders in your configuration folder can't be
   * written, nor read here, which is stricter than the sandbox. What the hook wrote there before is put back
   * afterwards, where the hooks, which run outside the sandbox, find it.
   */
  function sandboxed(config, run) {
    const kinds = ['sessions', 'pending'].map((kind) => join(config, 'xp', kind));
    mkdirSync(join(config, 'xp'), { recursive: true });
    const kept = kinds.filter((dir) => existsSync(dir));
    for (const dir of kept) renameSync(dir, `${dir}.outside`);
    for (const dir of kinds) writeFileSync(dir, 'a file where the folder is, so the shell writes nothing there\n');
    try {
      return run();
    } finally {
      for (const dir of kinds) rmSync(dir, { force: true });
      for (const dir of kept) renameSync(`${dir}.outside`, dir);
    }
  }

  /** quest.mjs, run in the sandbox as the skill runs it, and the PostToolUse event for that Bash call. */
  function inSandbox(q, args, input, command) {
    const r = sandboxed(q.config, () => spawnSync(process.execPath, [QUEST, ...args], { input, encoding: 'utf8', env: q.env }));
    const done = ev('PostToolUse', { cwd: q.dir, tool_name: 'Bash', tool_input: { command }, tool_response: { stdout: `${r.stdout}QUEST EXIT: ${r.status}\n`, stderr: r.stderr, interrupted: false } });
    return { ...r, done };
  }
  /** A skill's own command for quest.mjs, the bash block in its SKILL.md, with its placeholders filled in as the model fills them. */
  function skillCommand(skill, marker, fill) {
    const text = readFileSync(join(PLUGIN, 'skills', skill, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
    const block = [...text.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]).find((b) => b.includes(marker));
    assert.ok(block, `${skill}'s SKILL.md has no bash block that runs ${marker}`);
    const filled = Object.entries(fill).reduce((s, [from, to]) => s.replaceAll(from, to), block).trimEnd();
    assert.doesNotMatch(filled, /<[^<>\n]*>(?!&)/, `a placeholder of ${skill}'s block was left unfilled: ${filled}`);
    return filled;
  }
  const startCommand = (dir, extra = '') =>
    skillCommand('quest', 'quest.mjs" start', { '<KIT>': PLUGIN, '<ROOT>': dir, '--issue <n>': `--issue 7${extra}`, '${CLAUDE_SESSION_ID}': SESSION, "<the issue's title, on one line>": TITLE });
  const verdictCommand = (dir, said) =>
    skillCommand('challenge', 'quest.mjs" verdict', {
      '<the KIT step 1 printed>': PLUGIN,
      '<the ROOT step 1 printed>': dir,
      '<n>': '7',
      '${CLAUDE_SESSION_ID}': SESSION,
      '<worth doing | wrong | already done | bad assumption | too big>': said,
      '<why, on one line>': 'the footer already shows it',
    });

  /** A quest started in the sandbox: quest.mjs goes on recorded, and nothing is in your configuration folder yet. */
  function started(klass = null) {
    const q = questRepo();
    const s = inSandbox(q, ['start', '--root', q.dir, '--issue', '7', ...(klass ? ['--class', klass] : []), '--session', SESSION], `${TITLE}\n`, startCommand(q.dir, klass ? ` --class ${klass}` : ''));
    return { ...q, start: s, quest: /QUEST: #7 · started · (q-\S+)/.exec(s.stdout)?.[1] };
  }
  const note = (q) => readJson(join(q.config, 'xp', 'sessions', `${SESSION}.json`));
  const noteOrNull = (q) => (existsSync(join(q.config, 'xp', 'sessions', `${SESSION}.json`)) ? note(q) : null);

  it('the script goes on recorded, and the hook writes the session\'s note from the ledger it wrote', () => {
    const q = started();
    assert.equal(q.start.status, 0, `the start goes on recorded: ${q.start.stdout}${q.start.stderr}`);
    assert.match(q.start.stdout, /^QUEST: #7 · started · q-\S+\nWAITS: push\nQUEST #7 · Clear every ticked to-do at once · 🏹 ranger\n$/);
    assert.equal(noteOrNull(q), null, 'the shell wrote no note');
    const r = hook(q.start.done, { config: q.config });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '', 'PostToolUse answers nothing');
    const n = note(q);
    const common = git(q.dir, 'rev-parse', '--path-format=absolute', '--git-common-dir');
    assert.deepEqual(
      [n.session, n.quest, n.issue, n.repo, n.ledger, n.common, n.class, n.from, n.icon, n.plain, n.title],
      [SESSION, q.quest, 7, 'github:demo/todo', join(common, 'xp', 'receipts.jsonl'), common, 'ranger', 'default', '🏹', 'waits only at the push · 1 review round', TITLE],
    );
  });

  it('then each stage leaves its receipt, and the status line shows the quest', async () => {
    const q = started();
    hook(q.start.done, { config: q.config });
    hook(ev('PreToolUse', { cwd: q.dir, tool_name: 'Skill', tool_input: { skill: 'xp:plan', args: '7' } }), { config: q.config });
    assert.deepEqual(read(q.ledger).filter((r) => r.kind === 'skill').map((r) => [r.skill, r.quest]), [['xp:plan', q.quest]]);
    const { statusLine } = await import('../plugins/xp/scripts/statusline.mjs');
    assert.equal(statusLine({ session_id: SESSION }, { config: q.config }), '🏹 ranger · Lv 1 · #7 Clear every ticked… · ▰▰▱▱▱▱▱▱▱ plan · 0 XP');
  });

  it("its card ticks every stage it ran, and names the class it played", () => {
    const q = started('knight');
    hook(q.start.done, { config: q.config });
    const stage = (skill) => hook(ev('PreToolUse', { cwd: q.dir, tool_name: 'Skill', tool_input: { skill, args: '7' } }), { config: q.config });
    stage('xp:challenge');
    const v = inSandbox(q, ['verdict', '--root', q.dir, '--issue', '7', '--session', SESSION, '--verdict', 'worth doing'], 'small and clear\n', verdictCommand(q.dir, 'worth doing'));
    assert.equal(v.status, 0, v.stderr);
    hook(v.done, { config: q.config });
    stage('xp:plan');
    stage('xp:build');
    git(q.dir, 'switch', '-q', '-c', 'feat/7-clear');
    writeFileSync(join(q.dir, 'todo.js'), 'module.exports = { clearDone: (t) => t.filter((x) => !x.done) };\n');
    commitAll(q.dir, 'Clear every ticked to-do at once (#7)');
    const g = sandboxed(q.config, () => spawnSync(process.execPath, [join(PLUGIN, 'scripts', 'gate.mjs'), '--root', q.dir, '--session', SESSION], { encoding: 'utf8', env: q.env }));
    assert.equal(g.status, 0, g.stdout + g.stderr);
    for (const skill of ['xp:docs', 'xp:sync', 'xp:review']) stage(skill);
    sandboxed(q.config, () => spawnSync(process.execPath, [QUEST, 'stop', '--root', q.dir, '--session', SESSION, '--stop', 'converged'], { input: 'nothing that blocks merge', encoding: 'utf8', env: q.env }));
    hook(ev('PostToolUse', { cwd: q.dir, tool_name: 'Bash', tool_input: { command: 'gh pr create --draft --base main --head feat/7-clear --title "Clear every ticked to-do at once" --body-file body.md' }, tool_response: { stdout: 'https://github.com/demo/todo/pull/31\n' } }), { config: q.config });
    const stop = hook(ev('Stop', { cwd: q.dir }), { config: q.config, gh: [{ match: '^pr view 31 ', stdout: JSON.stringify(VIEW(git(q.dir, 'rev-parse', 'HEAD'))) }] });
    const card = output(stop).systemMessage;
    assert.match(card, /^🏁 LEVEL COMPLETE · knight · /m);
    assert.match(card, /^✓ pick ✓ challenge ✓ plan ✓ build ✓ gate$/m);
    assert.match(card, /^✓ docs ✓ sync ✓ review ✓ turn-in$/m);
  });

  it('agree pays after a refusal, though the verdict was recorded in the sandbox', () => {
    const q = started();
    hook(q.start.done, { config: q.config });
    const v = inSandbox(q, ['verdict', '--root', q.dir, '--issue', '7', '--session', SESSION, '--verdict', 'already done'], 'the footer already shows it\n', verdictCommand(q.dir, 'already done'));
    assert.equal(v.status, 0, `the verdict goes on recorded: ${v.stderr}`);
    assert.equal(v.stdout, 'VERDICT: already done · the footer already shows it\n');
    assert.equal(existsSync(join(q.config, 'xp', 'pending', `${SESSION}-refusal.json`)), false, 'the shell wrote no note');
    hook(v.done, { config: q.config });
    const pending = readJson(join(q.config, 'xp', 'pending', `${SESSION}-refusal.json`));
    assert.deepEqual([pending.kind, pending.quest, pending.issue, pending.verdict, pending.class], ['refusal', q.quest, 7, 'already done', 'ranger']);
    const r = hook(ev('UserPromptSubmit', { prompt: 'agree' }), { config: q.config });
    assert.match(output(r).reason, /^🏁 LEVEL COMPLETE[\s\S]*❎ already done · you agreed[\s\S]*wise refusal 50/);
  });

  it("writes nothing the ledger doesn't bear out: another session, a quest it never started, a verdict it never recorded", () => {
    const q = started();
    hook({ ...q.start.done, session_id: '9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b' }, { config: q.config });
    assert.equal(existsSync(join(q.config, 'xp', 'sessions')), false, 'a start this session never made');
    const forged = { ...q.start.done, tool_response: { stdout: 'QUEST: #7 · started · q-20261124-100000-beef\n' } };
    hook(forged, { config: q.config });
    assert.equal(existsSync(join(q.config, 'xp', 'sessions')), false, 'a quest the ledger never started');
    hook(q.start.done, { config: q.config });
    const said = { ...q.start.done, tool_input: { command: verdictCommand(q.dir, 'already done') }, tool_response: { stdout: 'VERDICT: already done · the footer already shows it\nQUEST EXIT: 0\n' } };
    hook(said, { config: q.config });
    assert.equal(existsSync(join(q.config, 'xp', 'pending')), false, 'a verdict the ledger never recorded');
    for (const command of [`echo "node quest.mjs start --root ${q.dir}"`, `node "${PLUGIN}/scripts/quest.mjs" status --root "${q.dir}" --issue 7`]) {
      hook({ ...q.start.done, tool_input: { command }, tool_response: { stdout: 'VERDICT: already done · x\n' } }, { config: q.config });
    }
    assert.equal(existsSync(join(q.config, 'xp', 'pending')), false, 'neither a mention nor another command of the script');
  });

  it('leaves alone a note the script wrote itself, outside the sandbox', () => {
    const q = questRepo();
    const s = spawnSync(process.execPath, [QUEST, 'start', '--root', q.dir, '--issue', '7', '--session', SESSION], { input: `${TITLE}\n`, encoding: 'utf8', env: q.env });
    assert.equal(s.status, 0, s.stderr);
    const file = join(q.config, 'xp', 'sessions', `${SESSION}.json`);
    const written = readFileSync(file, 'utf8');
    hook(ev('PostToolUse', { cwd: q.dir, tool_name: 'Bash', tool_input: { command: startCommand(q.dir) }, tool_response: { stdout: `${s.stdout}QUEST EXIT: 0\n` } }), { config: q.config });
    assert.equal(readFileSync(file, 'utf8'), written);
  });
});

describe('hooks.json registers the game hook', () => {
  const config = readJson(join(PLUGIN, 'hooks', 'hooks.json')).hooks;
  const mine = (event) => (config[event] ?? []).filter((e) => e.hooks.some((h) => h.args?.some((a) => a.split('/').slice(-2).join('/') === 'hooks/game.mjs')));

  it('on its six events, in exec form, failing open', () => {
    assert.deepEqual(mine('PreToolUse').map((e) => e.matcher), ['Skill']);
    assert.deepEqual(mine('PostToolUse').map((e) => e.matcher), ['Bash', 'PowerShell', 'Bash']);
    for (const event of ['SessionStart', 'UserPromptExpansion', 'Stop', 'UserPromptSubmit']) assert.equal(mine(event).length, 1, event);
    for (const event of ['SessionStart', 'PreToolUse', 'UserPromptExpansion', 'PostToolUse', 'Stop', 'UserPromptSubmit']) {
      for (const entry of mine(event)) {
        const [h] = entry.hooks;
        assert.equal(h.command, 'node', 'exec form, no shell');
        assert.deepEqual(h.args, ['${CLAUDE_PLUGIN_ROOT}/hooks/game.mjs']);
        assert.equal(h.onFailure, undefined, 'a scoring error must never block: it fails open');
        assert.ok(h.timeout > 0 && h.timeout <= 60);
        assert.equal(h.async, undefined, 'never async');
      }
    }
    assert.equal(mine('PostToolUse')[0].hooks[0].if, 'Bash(gh pr create *)', 'a pre-filter only: the hook reads the command again');
    assert.equal(mine('PostToolUse')[1].hooks[0].if, 'PowerShell(gh pr create *)', 'the same for PowerShell, which the Bash entry never sees');
    assert.equal(mine('PostToolUse')[2].hooks[0].if, 'Bash(*quest.mjs *)', 'quest.mjs through Bash, whose notes the sandbox keeps from your configuration folder (D53)');
  });
});
