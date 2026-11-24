// The gate script, plugins/xp/scripts/gate.mjs: it runs the gate the facts name, prints the tail of its
// output with its log and exit code, and records the run (D39). Run as the gate skill runs it, as a child
// process, in throwaway repos: a gate the guard would stop, and a repo without facts, must run nothing.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { read } from '../plugins/xp/scripts/ledger.mjs';
import { PLUGIN, commitAll, fixtureRepo, git } from './lib/repo.mjs';

const SCRIPT = join(PLUGIN, 'scripts', 'gate.mjs');
const QUEST = join(PLUGIN, 'scripts', 'quest.mjs');
const SESSION = '0f8a2c4e-1b3d-4e5f-8a9b-0c1d2e3f4a5b';
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** The facts, with this gate. A value is quoted, as a facts file may quote one. */
const facts = (gate) => ['---', `gate: ${gate === 'none' ? 'none' : JSON.stringify(gate)}`, 'base_branch: main', 'queue: open', 'protected_paths: none', 'backlog: none', '---', ''].join('\n');

/** A repo on a work branch with this gate, and a configuration folder of its own. */
function repo(gate) {
  const dir = fixtureRepo('xp-gate-');
  const config = mkdtempSync(join(tmpdir(), 'xp-gate-config-'));
  made.push(dir, config);
  if (gate !== null) {
    mkdirSync(join(dir, '.claude'));
    writeFileSync(join(dir, '.claude', 'xp.md'), facts(gate));
  }
  writeFileSync(join(dir, 'a.txt'), 'one\n');
  commitAll(dir, 'base');
  git(dir, 'switch', '-q', '-c', 'feat/7-thing');
  return { dir, config };
}

const env = (config) => ({ ...process.env, CLAUDE_CONFIG_DIR: config });
const run = ({ dir, config }, ...extra) => spawnSync(process.execPath, [SCRIPT, '--root', dir, ...extra], { cwd: dir, encoding: 'utf8', timeout: 60_000, env: env(config) });
const ledger = ({ dir }) => read(join(dir, '.git', 'xp', 'receipts.jsonl'));
const node = (code) => `node -e "${code}"`;
/** A command that leaves `ran.txt` behind, so a refusal can be shown to have run nothing. */
const MARKER = node("require('fs').writeFileSync('ran.txt', '')");
const bashOrSh = !(process.platform === 'win32' && !process.env.MSYSTEM);

describe('gate.mjs runs the gate and records it', () => {
  it('green: prints the root, the command, the output, the log and the exit, and records it with the tree', () => {
    const r = repo(node("console.log('all 3 tests pass')"));
    const g = run(r);
    assert.equal(g.status, 0, g.stdout + g.stderr);
    const top = git(r.dir, 'rev-parse', '--show-toplevel');
    assert.match(g.stdout, new RegExp(`^GATE ROOT: ${top.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\nGATE: node -e .*\nall 3 tests pass\nGATE LOG: .+\nGATE EXIT: 0\n$`));
    const log = /^GATE LOG: (.+)$/m.exec(g.stdout)[1];
    made.push(log);
    assert.match(readFileSync(log, 'utf8'), /all 3 tests pass/);
    const [rec] = ledger(r);
    assert.deepEqual([rec.kind, rec.result, rec.exit, rec.branch, rec.quest], ['gate', 'green', 0, 'feat/7-thing', null]);
    assert.equal(rec.tree, git(r.dir, 'rev-parse', 'HEAD^{tree}'), 'the clean tree that was gated');
    assert.ok(!JSON.stringify(rec).includes('all 3 tests pass'), 'the output is never stored');
  });

  it('red: exit 1, with the gate\'s own exit code shown and recorded', () => {
    const r = repo(node('process.exit(3)'));
    const g = run(r);
    assert.equal(g.status, 1, g.stdout + g.stderr);
    assert.match(g.stdout, /\nGATE EXIT: 3\n$/);
    assert.deepEqual(ledger(r).map((x) => [x.result, x.exit]), [['red', 3]]);
  });

  it("can't run: exit 127 is recorded as cant-run, which checked nothing", { skip: !bashOrSh && 'cmd.exe has no exit 127' }, () => {
    const r = repo('xp-no-such-command-anywhere --version');
    const g = run(r);
    assert.equal(g.status, 1);
    assert.match(g.stdout, /\nGATE EXIT: 127\n$/);
    assert.deepEqual(ledger(r).map((x) => x.result), ['cant-run']);
  });

  it('shows the last 40 lines and keeps the rest in the log', () => {
    const r = repo(node("for (let i = 1; i <= 100; i++) console.log('line ' + i)"));
    const g = run(r);
    assert.equal(g.status, 0, g.stderr);
    assert.ok(!/^line 60$/m.test(g.stdout) && /^line 61$/m.test(g.stdout) && /^line 100$/m.test(g.stdout), g.stdout);
    const log = /^GATE LOG: (.+)$/m.exec(g.stdout)[1];
    made.push(log);
    assert.match(readFileSync(log, 'utf8'), /^line 1$/m);
  });

  it("records the run for the session's quest, where its note names an open one", () => {
    const r = repo(node('process.exit(0)'));
    git(r.dir, 'remote', 'add', 'origin', 'https://github.com/demo/todo.git');
    const s = spawnSync(process.execPath, [QUEST, 'start', '--root', r.dir, '--issue', '7', '--session', SESSION], { encoding: 'utf8', env: env(r.config) });
    const id = /(q-\S+)/.exec(s.stdout)[1];
    assert.equal(run(r, '--session', SESSION).status, 0);
    assert.equal(ledger(r).at(-1).quest, id);
  });
});

describe('gate.mjs runs nothing it refuses', () => {
  it('CONTROL: the marker gate leaves its file when it does run', () => {
    const r = repo(MARKER);
    assert.equal(run(r).status, 0);
    assert.ok(existsSync(join(r.dir, 'ran.txt')));
  });

  it('exits 4 on `gate: none`, runs nothing, and records it as unverified', () => {
    const r = repo('none');
    const g = run(r);
    assert.equal(g.status, 4, g.stdout + g.stderr);
    assert.match(g.stdout, /^GATE: none · this repo configures no gate .*unverified$/m);
    assert.deepEqual(ledger(r).map((x) => [x.result, x.exit]), [['none', null]]);
  });

  it('exits 3 on a gate the guard would deny or ask about, runs none of it, and records nothing', () => {
    for (const gate of [`${MARKER} && git push origin feat/7-thing`, `${MARKER}; rm -rf .`]) {
      const r = repo(gate);
      const g = run(r);
      assert.equal(g.status, 3, g.stdout + g.stderr);
      assert.match(g.stdout, /^GATE: not run · the guard would (?:deny|ask about) this gate command, so nothing ran/);
      assert.equal(existsSync(join(r.dir, 'ran.txt')), false);
      assert.deepEqual(ledger(r), []);
    }
  });

  it('exits 3 without facts, naming /xp:setup, and runs nothing', () => {
    const r = repo(null);
    const g = run(r);
    assert.equal(g.status, 3);
    assert.match(g.stdout, /^GATE: not run · no facts for .*\/xp:setup/s);
  });

  it('exits 2 on a mistake in the call', () => {
    const r = repo(MARKER);
    for (const args of [['--session'], ['--fast', 'x'], ['--session', 'a', '--session', 'b']]) {
      const g = run(r, ...args);
      assert.equal(g.status, 2, `${args.join(' ')}: ${g.stdout}`);
      assert.match(g.stderr, /^gate\.mjs: .+\nusage: gate\.mjs --root/);
    }
    const none = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
    assert.equal(none.status, 2);
    assert.equal(existsSync(join(r.dir, 'ran.txt')), false);
  });
});
