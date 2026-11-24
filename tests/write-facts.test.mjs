// The facts writer, plugins/xp/scripts/write-facts.mjs: setup's one way to write the facts (D45). --draft
// saves this clone's facts and --render writes .claude/xp.md for the facts pull request. Each is run as
// setup runs it, a child process, on fixture repos, and every file it writes is read back by the facts
// reader, which is the reader every skill uses.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

import { PLUGIN, commitAll, fixtureRepo, git } from './lib/repo.mjs';

const SCRIPT = join(PLUGIN, 'scripts', 'write-facts.mjs');
const reader = await import(pathToFileURL(join(PLUGIN, 'scripts', 'facts.mjs')).href);
const writer = await import(pathToFileURL(SCRIPT).href);

const repos = [];
after(() => repos.forEach((r) => rmSync(r, { recursive: true, force: true })));

/** A repo on `main` with one commit and no facts, its clone's facts file, and a linked worktree beside it. */
function clone() {
  const root = fixtureRepo('xp-write-');
  repos.push(root);
  writeFileSync(join(root, 'README.md'), 'x\n');
  commitAll(root, 'no facts yet');
  const wt = `${root}-wt`;
  repos.push(wt);
  git(root, 'worktree', 'add', '-q', '-b', 'chore/xp-facts', wt, 'main');
  const common = git(root, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  return { root, wt, file: join(common, 'xp', 'facts.md') };
}

const run = (...args) => {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 60_000 });
  return { exit: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
};
const ANSWERS = ['--gate', 'node --test', '--base-branch', 'main', '--queue', 'open', '--protect', '.env*', '--protect', '.github/workflows/**', '--protect', '.claude/xp.md', '--backlog', 'none'];
const FACTS = { gate: 'node --test', base_branch: 'main', queue: 'open', protected_paths: ['.env*', '.github/workflows/**', '.claude/xp.md'], backlog: 'none' };

describe('write-facts.mjs --draft: this clone\'s facts, on the OK', () => {
  it('with --dry-run, shows the file it would write and writes nothing', () => {
    const { root, file } = clone();
    const r = run('--draft', '--root', root, ...ANSWERS, '--dry-run');
    assert.equal(r.exit, 0, r.stderr);
    assert.ok(r.stdout.startsWith(`WOULD WRITE: ${file}\n---\ngate: node --test\n`), r.stdout);
    assert.deepEqual(reader.parseFacts(r.stdout.slice(r.stdout.indexOf('\n') + 1)), FACTS, 'what it shows is a file the reader accepts');
    assert.equal(existsSync(file), false);
  });

  it('writes the clone\'s facts, which the reader then finds from the checkout and from every worktree', () => {
    const { root, wt, file } = clone();
    const shown = run('--draft', '--root', root, ...ANSWERS, '--dry-run').stdout;
    const r = run('--draft', '--root', root, ...ANSWERS);
    assert.equal(r.exit, 0, r.stderr);
    assert.equal(r.stdout, `WROTE: ${file} (created)\n`);
    assert.equal(readFileSync(file, 'utf8'), shown.slice(shown.indexOf('\n') + 1), 'the file written is the file shown');
    for (const at of [root, wt]) {
      const answer = reader.readProjectFacts(at);
      assert.equal(answer.source, 'clone');
      assert.deepEqual(answer.facts, FACTS);
    }
    assert.equal(existsSync(join(root, '.claude', 'xp.md')), false, 'nothing in the checkout');
    assert.equal(git(root, 'status', '--porcelain'), '', 'nothing for git to see');
    assert.deepEqual(readdirSync(join(file, '..')), ['facts.md'], 'no temporary file left behind');
  });

  it('replaces the clone\'s facts whole, and says so', () => {
    const { root, file } = clone();
    run('--draft', '--root', root, ...ANSWERS);
    const r = run('--draft', '--root', root, ...ANSWERS.map((a) => (a === 'node --test' ? 'npm test' : a)));
    assert.equal(r.stdout, `WROTE: ${file} (replaced)\n`);
    assert.equal(reader.readProjectFacts(root).facts.gate, 'npm test');
  });

  it('quotes what YAML would read as syntax, so every value reads back as given', () => {
    const { root } = clone();
    const odd = ['--gate', 'npm test # all of it', '--base-branch', 'trunk', '--queue', 'label:good first issue', '--protect', '**/*.pem', '--protect', '-weird/*', '--backlog', 'docs/backlog/'];
    assert.equal(run('--draft', '--root', root, ...odd).exit, 0);
    assert.deepEqual(reader.readProjectFacts(root).facts, { gate: 'npm test # all of it', base_branch: 'trunk', queue: 'label:good first issue', protected_paths: ['**/*.pem', '-weird/*'], backlog: 'docs/backlog/' });
    for (const v of ['"quoted"', "it's", 'a: b', 'back\\slash "and quote"', '&anchor', '[list]', 'trailing ']) {
      assert.equal(reader.parseFacts(writer.frontmatter({ ...FACTS, gate: v })).gate, v, v);
    }
  });

  it('saves nothing for `--protect none`, and the reader reads no protected path', () => {
    const { root } = clone();
    const answers = ANSWERS.filter((a, i) => a !== '--protect' && ANSWERS[i - 1] !== '--protect');
    assert.equal(run('--draft', '--root', root, ...answers, '--protect', 'none').exit, 0);
    assert.deepEqual(reader.readProjectFacts(root).facts.protected_paths, []);
  });

  it('refuses a value the reader would refuse, naming the key, and writes nothing', () => {
    const { root, file } = clone();
    for (const [flag, value, key] of [['--queue', 'soon', 'queue'], ['--base-branch', 'my branch', 'base_branch'], ['--backlog', '../elsewhere.md', 'backlog'], ['--protect', '../outside/**', 'protected_paths']]) {
      const answers = flag === '--protect' ? [...ANSWERS, '--protect', value] : ANSWERS.map((a, i) => (ANSWERS[i - 1] === flag ? value : a));
      const r = run('--draft', '--root', root, ...answers);
      assert.equal(r.exit, 3, `${flag} ${value}: ${r.stderr}`);
      assert.match(r.stderr, new RegExp(`^these facts: \`${key}\``), r.stderr);
    }
    assert.equal(existsSync(file), false);
  });

  it('refuses where the reader would read other facts first, so a draft would never be read', () => {
    const { root, wt, file } = clone();
    mkdirSync(join(root, '.claude'));
    writeFileSync(join(root, '.claude', 'xp.md'), '---\n---\n');
    for (const at of [root, wt]) {
      const r = run('--draft', '--root', at, ...ANSWERS);
      assert.equal(r.exit, 3, r.stderr);
      assert.match(r.stderr, /xp reads .*\.claude[\\/]xp\.md.* before this clone's facts, so facts saved here would never be read/);
    }
    assert.equal(existsSync(file), false);
  });

  it('refuses a target that is a folder, and a folder that is no git checkout', () => {
    const { root, file } = clone();
    mkdirSync(file, { recursive: true });
    const r = run('--draft', '--root', root, ...ANSWERS);
    assert.equal(r.exit, 3);
    assert.match(r.stderr, /is not a plain file, so nothing was written there/);
    const plain = `${root}-plain`;
    repos.push(plain);
    mkdirSync(plain);
    assert.match(run('--draft', '--root', plain, ...ANSWERS).stderr, /is not a git checkout/);
  });
});

describe('write-facts.mjs --render: .claude/xp.md for the facts pull request', () => {
  it('writes the clone\'s facts into a worktree as .claude/xp.md, with each fact in plain words', () => {
    const { root, wt, file } = clone();
    run('--draft', '--root', root, ...ANSWERS);
    const r = run('--render', '--root', wt);
    assert.equal(r.exit, 0, r.stderr);
    assert.equal(r.stdout, `WROTE: ${join(wt, '.claude', 'xp.md')} (created)\nFROM: ${file}\n`);
    const answer = reader.readProjectFacts(wt);
    assert.equal(answer.source, 'checkout');
    assert.deepEqual(answer.facts, FACTS);
    const text = readFileSync(join(wt, '.claude', 'xp.md'), 'utf8');
    assert.match(text, /The gate runs `node --test`\./);
    assert.match(text, /picks from every open issue\./);
    assert.equal(git(wt, 'status', '--porcelain'), '?? .claude/', 'written, not committed: the commit is setup\'s, after the gate');
  });

  it('renders from the main checkout\'s untracked file as well', () => {
    const { root, wt } = clone();
    mkdirSync(join(root, '.claude'));
    writeFileSync(join(root, '.claude', 'xp.md'), writer.committedText({ ...FACTS, queue: 'milestone' }));
    assert.equal(run('--render', '--root', wt).exit, 0);
    assert.equal(reader.readProjectFacts(wt).facts.queue, 'milestone');
  });

  it('never replaces a .claude/xp.md already there, and exits 2 with no facts to render', () => {
    const { root, wt } = clone();
    const none = run('--render', '--root', wt);
    assert.equal(none.exit, 2);
    assert.match(none.stderr, /Type \/xp:setup/);
    run('--draft', '--root', root, ...ANSWERS);
    mkdirSync(join(wt, '.claude'));
    writeFileSync(join(wt, '.claude', 'xp.md'), writer.committedText({ ...FACTS, gate: 'theirs' }));
    const r = run('--render', '--root', wt);
    assert.equal(r.exit, 3);
    assert.match(r.stderr, /is already in this checkout, so there is nothing to render/);
    assert.equal(reader.readProjectFacts(wt).facts.gate, 'theirs');
  });
});

describe('write-facts.mjs: the command line', () => {
  it('exits 1 on every mistake in the call, with the usage, and writes nothing', () => {
    const { root, file } = clone();
    const drop = (flag) => ANSWERS.filter((a, i) => a !== flag && ANSWERS[i - 1] !== flag);
    for (const [args, expected] of [
      [[], /give `--draft` or `--render`/],
      [['--draft', '--render', '--root', root], /give one of `--draft` or `--render`, once/],
      [['--draft', ...ANSWERS], /`--root` is required/],
      [['--draft', '--root', root, ...drop('--gate')], /`--gate` is required: xp saves no fact it was not given/],
      [['--draft', '--root', root, ...drop('--protect')], /`--protect` is required/],
      [['--draft', '--root', root, ...ANSWERS, '--protect', 'none'], /`--protect none` stands alone/],
      [['--draft', '--root', root, ...ANSWERS, '--gate', 'x'], /`--gate` was given twice/],
      [['--render', '--root', root, '--gate', 'x'], /`--render` takes its facts from the clone/],
      [['--draft', '--root', join(root, 'nowhere'), ...ANSWERS], /which is not a folder/],
      [['--draft', '--root', root, ...ANSWERS, '--force'], /unknown argument `--force`/],
    ]) {
      const r = run(...args);
      assert.equal(r.exit, 1, `${JSON.stringify(args)}: ${r.stderr}`);
      assert.match(r.stderr, expected);
      assert.match(r.stderr, /usage: write-facts\.mjs --draft/);
    }
    assert.equal(existsSync(file), false);
  });
});
