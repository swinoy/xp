// The facts writer, plugins/xp/scripts/write-facts.mjs: setup's one way to write the facts (D45) and what
// its offers set. --draft saves this clone's facts, --render writes .claude/xp.md (and the .gitignore line)
// for the facts pull request, --retire-clone deletes the clone's copy once the committed file matches it,
// --preference sets one preference and --status-line the settings' statusLine. Each is run as setup runs it,
// a child process, on fixture repos and configuration folders of the tests' own, and every file it writes is
// read back by the facts reader, which is the reader every skill uses.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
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
    assert.equal(r.stdout, `WROTE: ${join(wt, '.claude', 'xp.md')} (created)\nFROM: ${file}\nIGNORED: .worktrees/ in ${join(wt, '.gitignore')}\n`);
    const answer = reader.readProjectFacts(wt);
    assert.equal(answer.source, 'checkout');
    assert.deepEqual(answer.facts, FACTS);
    const text = readFileSync(join(wt, '.claude', 'xp.md'), 'utf8');
    assert.match(text, /The gate runs `node --test`\./);
    assert.match(text, /picks from every open issue\./);
    assert.equal(readFileSync(join(wt, '.gitignore'), 'utf8'), '.worktrees/\n');
    assert.equal(git(wt, 'status', '--porcelain'), '?? .claude/\n?? .gitignore', 'written, not committed: the commit is setup\'s, after the gate');
  });

  it('adds .worktrees/ to a .gitignore only where git does not ignore it, in the file\'s own line endings', () => {
    const { root, wt } = clone();
    run('--draft', '--root', root, ...ANSWERS);
    writeFileSync(join(wt, '.gitignore'), 'node_modules/\r\ndist');
    assert.match(run('--render', '--root', wt, '--dry-run').stdout, /^WOULD ADD: \.worktrees\/ to /m);
    assert.equal(readFileSync(join(wt, '.gitignore'), 'utf8'), 'node_modules/\r\ndist', 'a dry run changes nothing');
    assert.equal(run('--render', '--root', wt).exit, 0);
    assert.equal(readFileSync(join(wt, '.gitignore'), 'utf8'), 'node_modules/\r\ndist\r\n.worktrees/\r\n');

    const other = clone();
    run('--draft', '--root', other.root, ...ANSWERS);
    writeFileSync(join(other.wt, '.gitignore'), '/.worktrees\n');
    const r = run('--render', '--root', other.wt);
    assert.equal(r.stdout.includes('IGNORED:'), false, r.stdout);
    assert.equal(readFileSync(join(other.wt, '.gitignore'), 'utf8'), '/.worktrees\n', 'git ignores it already, so the file stays as it was');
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
      [[], /give one of `--draft`, `--render`, `--retire-clone`, `--preference`, `--status-line`$/m],
      [['--draft', '--render', '--root', root], /give one of `--draft`, .*, once/],
      [['--retire-clone'], /`--root` is required/],
      [['--preference'], /`--preference` needs a `key=value`/],
      [['--preference', 'class=knight', '--root', root], /follows you from repo to repo: give it no `--root`/],
      [['--preference', 'class'], /takes one `key=value` on one line/],
      [['--status-line'], /`--data` is required/],
      [['--render', '--root', root, '--data', root], /`--data` goes only with `--status-line`/],
      [['--status-line', '--data', root, '--gate', 'x'], /`--status-line` takes no facts/],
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

/** The writer run with `env` on top of this one's: a configuration folder of the test's own. */
const runWith = (env, ...args) => {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 60_000, env: { ...process.env, ...env } });
  return { exit: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
};
/** A configuration folder of the test's own, with `files` ({ relative path: text }) in it. */
function config(files = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'xp-config-'));
  repos.push(dir);
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(join(dir, rel, '..'), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  return dir;
}

describe('write-facts.mjs --retire-clone: the clone\'s copy, once the committed file holds the same facts', () => {
  /** A clone whose facts went through the pull request: rendered and committed in the worktree. */
  function merged(facts = FACTS) {
    const c = clone();
    run('--draft', '--root', c.root, ...ANSWERS);
    if (facts !== FACTS) {
      mkdirSync(join(c.wt, '.claude'), { recursive: true });
      writeFileSync(join(c.wt, '.claude', 'xp.md'), writer.committedText(facts));
    } else {
      run('--render', '--root', c.wt);
    }
    commitAll(c.wt, 'Add the facts xp reads');
    return c;
  }

  it('deletes the copy where the committed file holds the same facts, and the reader reads the committed one', () => {
    const { wt, file } = merged();
    assert.match(run('--retire-clone', '--root', wt, '--dry-run').stdout, /^WOULD RETIRE: /);
    assert.equal(existsSync(file), true, 'a dry run deletes nothing');
    const r = run('--retire-clone', '--root', wt);
    assert.equal(r.exit, 0, r.stderr);
    assert.equal(r.stdout, `RETIRED: ${file}: ${join(wt, '.claude', 'xp.md')} holds the same facts, and xp reads it first\n`);
    assert.equal(existsSync(file), false);
    assert.equal(reader.readProjectFacts(wt).source, 'checkout');
  });

  it('keeps a copy with other facts, or beside a file that is not committed, and says why', () => {
    const differs = merged({ ...FACTS, gate: 'npm test' });
    const r = run('--retire-clone', '--root', differs.wt);
    assert.equal(r.exit, 0, r.stderr);
    assert.match(r.stdout, /^KEPT: .*: it holds other facts than .*, which xp reads first/);
    assert.equal(existsSync(differs.file), true);

    const loose = clone();
    run('--draft', '--root', loose.root, ...ANSWERS);
    run('--render', '--root', loose.wt);
    assert.match(run('--retire-clone', '--root', loose.wt).stdout, /^KEPT: .*isn't committed here, so this copy may hold the only facts/);
    assert.equal(existsSync(loose.file), true);
  });

  it('says so where there is no copy to retire', () => {
    const { wt } = clone();
    assert.equal(run('--retire-clone', '--root', wt).stdout, 'NO CLONE COPY\n');
  });
});

describe('write-facts.mjs --preference: one of your preferences, by the reader\'s own rules', () => {
  const file = (dir) => join(dir, 'xp', 'preferences.md');

  it('starts the file where there is none, and the reader reads the value', () => {
    const dir = config();
    assert.match(runWith({ CLAUDE_CONFIG_DIR: dir }, '--preference', 'class=knight', '--dry-run').stdout, /^WOULD WRITE: .*\n---\nclass: knight\n---\n/);
    assert.equal(existsSync(file(dir)), false, 'a dry run writes nothing');
    const r = runWith({ CLAUDE_CONFIG_DIR: dir }, '--preference', 'class=knight');
    assert.equal(r.exit, 0, r.stderr);
    assert.equal(r.stdout, `WROTE: ${file(dir)} (created)\n`);
    assert.equal(reader.readPreferences(dir).preferences.class, 'knight');
    assert.match(readFileSync(file(dir), 'utf8'), /templates\/preferences\.md/);
  });

  it('replaces the key\'s line or adds it, and leaves every other line and the line endings as they were', () => {
    const dir = config({ 'xp/preferences.md': '---\r\nworktrees: off\r\n# class: ranger\r\nclass: scout\r\n---\r\n\r\nMine.\r\n' });
    assert.equal(runWith({ CLAUDE_CONFIG_DIR: dir }, '--preference', 'class=knight').stdout, `WROTE: ${file(dir)} (\`class\` set, every other line kept)\n`);
    assert.equal(readFileSync(file(dir), 'utf8'), '---\r\nworktrees: off\r\n# class: ranger\r\nclass: knight\r\n---\r\n\r\nMine.\r\n');
    assert.equal(runWith({ CLAUDE_CONFIG_DIR: dir }, '--preference', 'background=C# developer: backend').exit, 0);
    assert.equal(reader.readPreferences(dir).preferences.background, 'C# developer: backend', 'quoted where YAML would read syntax');
    assert.deepEqual(reader.readPreferences(dir).set, ['worktrees', 'class', 'background']);
  });

  it('refuses what the reader would refuse, naming the key, and writes nothing', () => {
    const before = '---\nclass: ranger\n---\n';
    const dir = config({ 'xp/preferences.md': before });
    for (const [pair, expected] of [
      ['clas=knight', /`clas` is not a key xp reads/],
      ['class=paladin', /`class` must be `knight` or `ranger` or `scout` or `custom`/],
      ['wait_after_plan=on', /read only with `class: custom`/],
      ['gate=npm test', /`gate` is a fact about a repo, not a preference/],
    ]) {
      const r = runWith({ CLAUDE_CONFIG_DIR: dir }, '--preference', pair);
      assert.equal(r.exit, 3, `${pair}: ${r.stderr}`);
      assert.match(r.stderr, expected);
    }
    assert.equal(readFileSync(file(dir), 'utf8'), before);
    const bare = config({ 'xp/preferences.md': 'class: ranger\n' });
    assert.match(runWith({ CLAUDE_CONFIG_DIR: bare }, '--preference', 'class=knight').stderr, /has no `---` frontmatter at its top/);
  });
});

describe('write-facts.mjs --status-line: your settings run the status line\'s copy in the data folder', () => {
  const settingsOf = (dir) => JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'));
  const dataFolder = () => config({ 'statusline/statusline.mjs': '// the copy the session-start hook keeps\n' });

  it('sets statusLine to node on the copy, with forward slashes, the command the status line itself prints', async () => {
    const dir = config();
    const data = dataFolder();
    const { printCommand } = await import(pathToFileURL(join(PLUGIN, 'scripts', 'statusline.mjs')).href);
    const command = printCommand(join(data, 'statusline', 'statusline.mjs'));
    assert.equal(runWith({ CLAUDE_CONFIG_DIR: dir }, '--status-line', '--data', data, '--dry-run').stdout, `WOULD WRITE: ${join(dir, 'settings.json')}\nSTATUS LINE: ${command}\n`);
    assert.equal(existsSync(join(dir, 'settings.json')), false, 'a dry run writes nothing');
    const r = runWith({ CLAUDE_CONFIG_DIR: dir }, '--status-line', '--data', data);
    assert.equal(r.exit, 0, r.stderr);
    assert.equal(r.stdout, `WROTE: ${join(dir, 'settings.json')} (created)\nSTATUS LINE: ${command}\n`);
    assert.deepEqual(settingsOf(dir), { statusLine: { type: 'command', command } });
    assert.doesNotMatch(command, /\\/);
  });

  it('keeps every other setting', () => {
    const dir = config({ 'settings.json': JSON.stringify({ model: 'opus', permissions: { allow: ['Bash(npm test)'] } }) });
    const r = runWith({ CLAUDE_CONFIG_DIR: dir }, '--status-line', '--data', dataFolder());
    assert.equal(r.exit, 0, r.stderr);
    assert.ok(r.stdout.startsWith(`WROTE: ${join(dir, 'settings.json')} (\`statusLine\` added, every other setting kept)\n`), r.stdout);
    const settings = settingsOf(dir);
    assert.equal(settings.model, 'opus');
    assert.deepEqual(settings.permissions, { allow: ['Bash(npm test)'] });
    assert.equal(settings.statusLine.type, 'command');
    assert.match(readFileSync(join(dir, 'settings.json'), 'utf8'), /"model": "opus"/);
  });

  it('never replaces a status line, never writes past a file it can\'t read, and needs the data folder', () => {
    for (const before of [JSON.stringify({ statusLine: { type: 'command', command: 'echo mine' } }), '{ "model": ', '[]']) {
      const dir = config({ 'settings.json': before });
      const r = runWith({ CLAUDE_CONFIG_DIR: dir }, '--status-line', '--data', dataFolder());
      assert.equal(r.exit, 3, `${before}: ${r.stdout}`);
      assert.match(r.stderr, /already sets a status line, and setup never replaces one|isn't JSON this can read|doesn't hold a JSON object/);
      assert.equal(readFileSync(join(dir, 'settings.json'), 'utf8'), before);
    }
    const dir = config();
    for (const data of [join(dir, 'no-such-folder'), dir]) {
      const r = runWith({ CLAUDE_CONFIG_DIR: dir }, '--status-line', '--data', data);
      assert.equal(r.exit, 3, data);
      assert.match(r.stderr, /appears in the plugin's data folder once a session has started with xp loaded/);
    }
    const empty = runWith({ CLAUDE_CONFIG_DIR: dir }, '--status-line', '--data', '');
    assert.equal(empty.exit, 1, 'an empty --data would be the working folder');
    assert.match(empty.stderr, /`--data` needs a value/);
    assert.equal(existsSync(join(dir, 'settings.json')), false);
  });
});
