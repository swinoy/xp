// The register's writer, plugins/xp/scripts/propose.mjs: it writes a finding down where the backlog fact
// says, dated, and never anywhere else. Run as a skill runs it, as a child process with the finding on
// stdin, in throwaway repos: a file gets a line, a folder a new file per finding, and `none` nothing.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { PLUGIN, fixtureRepo } from './lib/repo.mjs';

const SCRIPT = join(PLUGIN, 'scripts', 'propose.mjs');
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A repo whose facts name `backlog`. */
function repo(backlog) {
  const dir = fixtureRepo('xp-propose-');
  made.push(dir);
  mkdirSync(join(dir, '.claude'));
  writeFileSync(join(dir, '.claude', 'xp.md'), ['---', 'gate: node --test', 'base_branch: main', 'queue: open', 'protected_paths: none', `backlog: ${backlog}`, '---', ''].join('\n'));
  return dir;
}

const run = (dir, input, ...args) =>
  spawnSync(process.execPath, [SCRIPT, '--root', dir, ...args], { input, encoding: 'utf8', timeout: 60_000 });
const DAY = ['--date', '2026-11-13'];

describe('propose.mjs writes a finding down where the backlog fact says', () => {
  it('a file: created with a title, then one dated line per finding, with what found it', () => {
    const dir = repo('docs/backlog.md');
    const r = run(dir, 'The footer says "1 items left" when one is left\n', '--source', 'review round 1', ...DAY);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^recorded · docs\/backlog\.md \(1 entry in docs\/backlog\.md, not committed yet\)/);
    assert.equal(run(dir, 'A second finding', ...DAY).status, 0);
    assert.equal(
      readFileSync(join(dir, 'docs', 'backlog.md'), 'utf8'),
      '# Backlog\n\n- **2026-11-13** — The footer says "1 items left" when one is left *(found by review round 1)*\n- **2026-11-13** — A second finding\n',
    );
    assert.match(run(dir, '', '--count-only').stdout, /^2 entries · docs\/backlog\.md/);
  });

  it('a file that uses CRLF keeps CRLF, and one that mixes them is refused', () => {
    const dir = repo('BACKLOG.md');
    writeFileSync(join(dir, 'BACKLOG.md'), '# Backlog\r\n\r\n- old\r\n');
    assert.equal(run(dir, 'new', ...DAY).status, 0);
    assert.equal(readFileSync(join(dir, 'BACKLOG.md'), 'utf8'), '# Backlog\r\n\r\n- old\r\n- **2026-11-13** — new\r\n');
    writeFileSync(join(dir, 'BACKLOG.md'), '# Backlog\r\n\n- old\n');
    const r = run(dir, 'newer', ...DAY);
    assert.equal(r.status, 3);
    assert.match(r.stderr, /mixes CRLF and LF/);
  });

  it('a folder: a new file per finding, never an overwrite, and the count adds them up', () => {
    const dir = repo('backlog/');
    mkdirSync(join(dir, 'backlog'));
    writeFileSync(join(dir, 'backlog', '2026-11-01-7.md'), '- **2026-11-01** — Someone else\'s entry\n');
    for (let i = 0; i < 2; i++) assert.equal(run(dir, 'The same finding, twice', '--source', 'build #7', ...DAY).status, 0);
    const names = readdirSync(join(dir, 'backlog')).sort();
    assert.equal(names.length, 3);
    assert.equal(names[0], '2026-11-01-7.md');
    assert.match(names[1], /^2026-11-13-the-same-finding-twice-[0-9a-f]{8}-2\.md$/);
    assert.match(names[2], /^2026-11-13-the-same-finding-twice-[0-9a-f]{8}\.md$/);
    assert.equal(readFileSync(join(dir, 'backlog', '2026-11-01-7.md'), 'utf8'), '- **2026-11-01** — Someone else\'s entry\n');
    assert.match(run(dir, '', '--count-only').stdout, /^3 entries · backlog\//);
  });

  it('records backticks and dollar signs as written, since the finding never passes through a shell', () => {
    const dir = repo('BACKLOG.md');
    assert.equal(run(dir, 'A comment in `app.js` says $HOME is read, and it is not', ...DAY).status, 0);
    assert.match(readFileSync(join(dir, 'BACKLOG.md'), 'utf8'), /A comment in `app\.js` says \$HOME is read, and it is not/);
  });
});

describe('propose.mjs --list reads every finding back, and writes nothing', () => {
  it('a file: each dated entry with its day, its words and what found it, oldest first; other lines skipped', () => {
    const dir = repo('docs/backlog.md');
    run(dir, 'the footer says `1 items`', '--source', 'review round 1', '--date', '2026-11-14');
    run(dir, 'removeTodo keeps a stale id $HOME', '--date', '2026-11-13');
    writeFileSync(join(dir, 'docs', 'backlog.md'), `${readFileSync(join(dir, 'docs', 'backlog.md'), 'utf8')}Some prose a person added.\n`);
    const before = readFileSync(join(dir, 'docs', 'backlog.md'), 'utf8');
    const r = run(dir, '', '--list');
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), {
      backlog: 'docs/backlog.md',
      entries: [
        { date: '2026-11-13', text: 'removeTodo keeps a stale id $HOME', source: null, file: 'docs/backlog.md' },
        { date: '2026-11-14', text: 'the footer says `1 items`', source: 'review round 1', file: 'docs/backlog.md' },
      ],
    });
    assert.equal(readFileSync(join(dir, 'docs', 'backlog.md'), 'utf8'), before, 'a list writes nothing');
  });

  it('a folder: every entry of every file, with its file; an empty or missing backlog lists none', () => {
    const dir = repo('backlog/');
    assert.deepEqual(JSON.parse(run(dir, '', '--list').stdout), { backlog: 'backlog/', entries: [] });
    run(dir, 'second finding', ...DAY);
    run(dir, 'first finding', '--date', '2026-11-12');
    const { entries } = JSON.parse(run(dir, '', '--list').stdout);
    assert.deepEqual(entries.map((e) => [e.date, e.text]), [['2026-11-12', 'first finding'], ['2026-11-13', 'second finding']]);
    assert.ok(entries.every((e) => e.file.startsWith('backlog/') && e.file.endsWith('.md')));
  });

  it('refuses with `backlog: none`, and a list asked with a finding beside it', () => {
    const none = run(repo('none'), '', '--list');
    assert.equal(none.status, 3);
    assert.match(none.stderr, /keeps no backlog/);
    const both = run(repo('docs/backlog.md'), 'a finding', '--list', '--source', 'x');
    assert.equal(both.status, 1);
    assert.match(both.stderr, /`--list` reads the backlog and records nothing/);
  });
});

describe('propose.mjs writes nothing it was not asked to', () => {
  it('with `backlog: none`, refuses and creates no file', () => {
    const dir = repo('none');
    const r = run(dir, 'A finding', ...DAY);
    assert.equal(r.status, 3);
    assert.match(r.stderr, /keeps no backlog/);
    assert.equal(existsSync(join(dir, '.claude', 'proposed-issues.md')), false);
    assert.deepEqual(readdirSync(dir).filter((n) => n !== '.git').sort(), ['.claude']);
  });

  it('refuses a finding that is empty or on more than one line, a bad date, and a count with a finding beside it', () => {
    const dir = repo('BACKLOG.md');
    assert.equal(run(dir, '  ', ...DAY).status, 1);
    assert.equal(run(dir, 'one\ntwo', ...DAY).status, 1);
    assert.equal(run(dir, 'x', '--date', '2026-13-45').status, 1);
    assert.equal(run(dir, '', '--count-only', '--source', 'x').status, 1);
    assert.equal(existsSync(join(dir, 'BACKLOG.md')), false);
  });

  it('without the facts, exits 2', () => {
    const dir = fixtureRepo('xp-propose-');
    made.push(dir);
    const r = run(dir, 'A finding', ...DAY);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /no facts for .*: xp looked for \.claude\/xp\.md there/);
    assert.match(r.stderr, /Type \/xp:setup to set them up/);
  });
});

describe('propose.mjs leaves a receipt for each finding written down', () => {
  it('a `written` receipt in the ledger, with where it went and never what it says', () => {
    const dir = repo('docs/backlog.md');
    assert.equal(run(dir, 'The footer miscounts `$HOME` items\n', '--source', 'review round 1', ...DAY).status, 0);
    const ledger = join(dir, '.git', 'xp', 'receipts.jsonl');
    const [receipt] = readFileSync(ledger, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.deepEqual([receipt.kind, receipt.backlog, receipt.quest], ['written', 'docs/backlog.md', null]);
    assert.ok(!readFileSync(ledger, 'utf8').includes('footer'), 'the finding itself is never stored');
  });

  it('none when nothing was written', () => {
    const dir = repo('none');
    assert.equal(run(dir, 'a finding', ...DAY).status, 3);
    assert.equal(existsSync(join(dir, '.git', 'xp', 'receipts.jsonl')), false);
  });
});
