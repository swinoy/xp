// The scrub: nothing in the repo, its history or its pull requests may carry a machine path, a name from
// the private list, or a commit email that isn't a GitHub noreply address. Each detector's planted
// control runs first, and its clean run fails if the control didn't pass: a detector only ever seen
// quiet can't be told apart from one that can't fire.
//
// A FAILURE NAMES ITS PLACE, NEVER WHAT IT FOUND (D48): a file and line, a commit, the branch, the pull
// request's text. CI prints a failure into its log, and the log turns public with the repo, so a name or
// a path printed there would publish the very thing the scan keeps out. (d) proves it on a planted repo.
// XP_SCRUB_ROOT names that planted repo for the run (d) starts; anywhere else the scan reads this one.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { REPO, commitAll, fixtureRepo, git, spawnGit } from './lib/repo.mjs';
import {
  MACHINE_PATH,
  MACHINE_PATH_EXEMPT,
  NAMES_FILE,
  commits,
  fromFork,
  historyRevs,
  isNoreply,
  lineAt,
  loadNames,
  machinePath,
  nameFinder,
  nameMatcher,
  nonNoreply,
  parseNames,
  pullRequestText,
  readText,
  repoFiles,
} from './lib/scrub.mjs';

const PLANTED_RUN = Boolean(process.env.XP_SCRUB_ROOT);
const ROOT = process.env.XP_SCRUB_ROOT || REPO;
const files = repoFiles(ROOT);
const CONTROL_FIRST = 'its planted control did not pass first, so a clean result here would prove nothing';
const list = loadNames();
const FORK = 'a pull request from a fork gets no secrets, so there is no private list here: the author runs `node scripts/public-check.mjs --pull <n>` before merging it (D48)';
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A file, as a failure names it: by its path, unless the path itself holds a private name. */
const nameIn = list.source === null ? () => null : nameMatcher(list.names);
const fileAt = (f) => (nameIn(f) ? `file ${files.indexOf(f) + 1} of ${files.length}, as git ls-files --cached --others --exclude-standard lists them` : f);

describe('(a) machine paths', () => {
  let controlPassed = false;

  it('CONTROL: fires on every machine-path shape, and stays quiet on paths that are the same everywhere', () => {
    for (const bad of [
      'run C:\\Users\\someone\\a.sh',
      'see ~/projects/some-checkout',
      'cd /home/someone/project',
      'open /Users/someone/project',
      'the \\\\wsl$\\Ubuntu share',
      'cd /c/Users/someone/project', // an MSYS drive
      'ls /mnt/c/Users/someone', // the WSL mount
      'wrote /tmp/gate.txt',
      'under /var/folders/xy/abc',
      'in /root/project',
      'at /srv/private-client',
      '$HOME/projects/private-client',
      '%USERPROFILE%\\projects\\x',
      '\\\\fileserver\\share\\x',
      '\\\\?\\C:\\x',
      '~/.claude-backup/settings.json', // a sibling of ~/.claude, not a child
      '~/.claude/projects/c--projects-private-client/memory/MEMORY.md', // embeds an absolute checkout path
      '/Volumes/External/checkout',
      '/workspaces/xp',
      '/cygdrive/c/Users/x',
      '/github/workspace/x',
      '/data/data/com.termux/files',
      '~/.claude/skills-backup/x', // an exempt child counts only as a whole segment
      '~/.claude/hooks-old/x.mjs',
      '~\\projects\\thing',
      'wrote /tmp/gate.txt then', // a real path followed by a space is not a regex literal
      'cd /srv/private-client/app',
      // second segments spelled only from regex flag letters (g, i, m, s, u, y), which a shape-only
      // regex-literal exemption would wave through
      'cd /mnt/img',
      'see /home/sim here',
      'run /srv/gui and more',
      'path /Volumes/mus stuff',
      'at /workspaces/is;',
      'open /data/sim,',
      'read /mnt/miss',
      'cd /srv/sys.',
      // xp's own exemptions, each only as a whole segment
      '~/.claude/xp-backup/x',
      '~/.claude/debugging/x',
    ]) {
      assert.ok(MACHINE_PATH.test(bad), `should fire: ${bad}`);
    }
    // Emphasis is how a path usually appears in prose.
    for (const bad of ['**C:\\x\\y**', '_~/projects/x_', '*~/Desktop/n.md*', '<~/x>', '|~/x|']) {
      assert.ok(MACHINE_PATH.test(bad), `should fire through emphasis: ${bad}`);
    }
    for (const ok of [
      '${CLAUDE_PROJECT_DIR}/.claude/hooks/x.mjs',
      '${CLAUDE_PLUGIN_ROOT}/templates',
      'a/relative/path',
      'a personal skill in ~/.claude/skills shadows it',
      '~/.claude/settings.json',
      'if (s === "~" || s.startsWith("~/")) s = homedir() + s.slice(1);', // the prefix code tests for
      '~/.claude/hooks/x.mjs and ~/.claude/plugins and ~/.claude/settings.local.json',
      'lives in ~/.claude and "~/.claude"}/skills',
      '/usr/bin/git and /etc/hosts and /dev/null and /opt/tool/bin', // the same on every machine
      'https://github.com/swinoy/xp/x', // a URL's path follows a slash, not a delimiter
      'if (/backlog/i.test(f)) x; const y = /404/.test(body); z = /db:push|drop/i;', // regex literals
      '/xp:setup then /gate', // slash commands
      'src/home/index.ts', // a relative path that merely contains a root's name
      '~/.claude/xp/scrub-names.txt and ~/.claude/debug/ for the log', // xp's folder and the debug log
    ]) {
      assert.equal(MACHINE_PATH.test(ok), false, `should stay quiet: ${ok}`);
    }
    // The ~/.claude exemption covers that one folder, nothing else under ~.
    for (const bad of ['~/projects/thing', '~/Desktop/notes.md', '~\\projects\\thing']) {
      assert.ok(MACHINE_PATH.test(bad), `should still fire: ${bad}`);
    }
    assert.equal(lineAt('one\ntwo\nthree', 'one\ntwo\nthree'.indexOf('three')), 3);
    controlPassed = true;
  });

  it('exempts only the detectors and their controls, and each still exists', (t) => {
    if (PLANTED_RUN) return t.skip('the planted repo holds no detector');
    for (const f of MACHINE_PATH_EXEMPT) assert.ok(files.includes(f), `${f} is exempt but gone; drop it from MACHINE_PATH_EXEMPT`);
  });

  it('no file in the repo carries a machine path', () => {
    assert.ok(controlPassed, CONTROL_FIRST);
    assert.ok(files.length > 5, `only ${files.length} files found, so this scan would pass on an empty repo`);
    const hits = [];
    for (const f of files) {
      if (MACHINE_PATH_EXEMPT.includes(f)) continue;
      const text = readText(join(ROOT, f));
      const at = text === null ? -1 : text.search(MACHINE_PATH);
      if (at >= 0) hits.push(`${fileAt(f)}, line ${lineAt(text, at)}: a machine path`);
    }
    assert.deepEqual(hits, [], 'each place holds a machine path, unprinted: open the file at that line');
  });
});

describe('(b) private names', () => {
  const NO_LIST = `no private list here (the XP_SCRUB_NAMES variable or ${NAMES_FILE}); CI runs this scan with its secret`;
  const noList = (t) => t.skip(fromFork() ? FORK : NO_LIST);
  let controlPassed = false;
  let listControlPassed = false;

  it('CONTROL: the parser, the loader and the matcher work on a planted list', () => {
    assert.deepEqual(parseNames('# a comment\n\n  jdoe  \r\nExample Corp\n# another\n'), ['jdoe', 'Example Corp']);

    const tmp = mkdtempSync(join(tmpdir(), 'xp-names-'));
    try {
      const file = join(tmp, 'names.txt');
      writeFileSync(file, 'from-file\n');
      assert.deepEqual(loadNames({ XP_SCRUB_NAMES: 'from-env\n' }, file).names, ['from-env'], 'the variable wins over the file');
      assert.deepEqual(loadNames({ XP_SCRUB_NAMES: ' \n' }, file).names, ['from-file'], 'an empty variable falls back to the file');
      assert.equal(loadNames({}, join(tmp, 'missing.txt')).source, null, 'no variable and no file is no list');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }

    const match = nameMatcher(['Example Corp', 'acme-internal', 'jdoe', '_scratch', 'example.org']);
    for (const [text, name] of [
      ['built at Example  Corp', 'Example Corp'], // any whitespace between words
      ['see ACME-INTERNAL/tools', 'acme-internal'], // any case
      ['jdoe wrote it', 'jdoe'],
      ['(jdoe)', 'jdoe'],
      ['mail jdoe@example.org', 'jdoe'],
      ['in the my_scratch folder', '_scratch'], // a name that starts with punctuation needs no boundary there
      ['visit example.org now', 'example.org'],
    ]) {
      assert.equal(match(text), name, `should fire: ${text}`);
    }
    for (const text of ['jdoes and ajdoe', 'Example Corporation', 'acme-internals', 'exampleXorg', 'Robert Braun', 'github.com/swinoy/xp']) {
      assert.equal(match(text), null, `should stay quiet: ${text}`);
    }
    const find = nameFinder(['Example Corp', 'jdoe']);
    assert.deepEqual([find('x\nby jdoe'), find('Example Corp and jdoe'), find('nobody')], [5, 0, -1], 'where the first name starts, for the line a failure names');
    controlPassed = true;
  });

  it('CONTROL: a pull request from a fork is told apart from one from a branch here', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'xp-fork-'));
    try {
      const event = (head) => {
        const file = join(tmp, `event-${Math.random().toString(36).slice(2)}.json`);
        writeFileSync(file, JSON.stringify({ pull_request: { head: { repo: head }, base: { repo: { full_name: 'swinoy/xp' } } } }));
        return { GITHUB_EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: file };
      };
      assert.equal(fromFork(event({ full_name: 'swinoy/xp' })), false, 'a branch of this repo');
      assert.equal(fromFork(event({ full_name: 'someone/xp' })), true, 'a fork');
      assert.equal(fromFork(event(null)), true, 'a fork deleted since');
      assert.equal(fromFork({ GITHUB_EVENT_NAME: 'push' }), false, 'a push');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('the private list is loaded, and required in CI except on a fork\'s pull request', (t) => {
    if (fromFork()) return t.skip(FORK);
    if (list.source === null && !process.env.CI) return t.skip(NO_LIST);
    assert.ok(list.source !== null, 'CI has no XP_SCRUB_NAMES secret, so the names scan cannot look. Set it: gh secret set XP_SCRUB_NAMES');
    assert.ok(list.names.length > 0, `the private list from ${list.source} has no names in it`);
  });

  it('CONTROL: every name on the private list fires on itself, and the public names stay quiet', (t) => {
    if (list.source === null) return noList(t);
    const match = nameMatcher(list.names);
    list.names.forEach((name, i) => assert.ok(match(`x ${name} x`) !== null, `name ${i + 1} on the private list doesn't match itself`));
    for (const ok of [
      'Robert Braun',
      'swinoy',
      'github.com/swinoy/xp',
      'xp@swinoy',
      '28689242+swinoy@users.noreply.github.com',
      'mattpocock/skills',
      'obra/superpowers',
      'Claude',
      'noreply@anthropic.com',
    ]) {
      assert.ok(match(ok) === null, `the private list matches the public "${ok}"; take that name off the list`);
    }
    listControlPassed = true;
  });

  it('no file, and no file path, in the repo carries a private name', (t) => {
    if (list.source === null) return noList(t);
    assert.ok(controlPassed && listControlPassed, CONTROL_FIRST);
    const find = nameFinder(list.names);
    const hits = [];
    for (const f of files) {
      if (find(f) >= 0) hits.push(`${fileAt(f)}: its path holds a private name`);
      const text = readText(join(ROOT, f));
      const at = text === null ? -1 : find(text);
      if (at >= 0) hits.push(`${fileAt(f)}, line ${lineAt(text, at)}: a private name`);
    }
    assert.deepEqual(hits, [], 'each place holds a private name, unprinted: open the file at that line');
  });

  it('no commit message, commit name, branch or pull request carries a private name', (t) => {
    if (list.source === null) return noList(t);
    assert.ok(controlPassed && listControlPassed, CONTROL_FIRST);
    const match = nameMatcher(list.names);
    const hits = [];
    const revs = historyRevs(ROOT);
    for (const c of revs ? commits(ROOT, revs) : []) {
      if (match(`${c.authorName}\n${c.committerName}\n${c.message}`)) hits.push(`commit ${c.sha.slice(0, 7)}: its message, or its author's or committer's name, holds a private name`);
    }
    const branch = spawnGit(ROOT, ['symbolic-ref', '--short', '-q', 'HEAD']).stdout.trim();
    if (branch && match(branch)) hits.push("the branch checked out: its name holds a private name");
    if (process.env.GITHUB_HEAD_REF && match(process.env.GITHUB_HEAD_REF)) hits.push("the pull request's branch: its name holds a private name");
    const pr = pullRequestText();
    if (pr !== null && match(pr)) hits.push("the pull request's title or body holds a private name");
    assert.deepEqual(hits, [], 'each place holds a private name, unprinted: git log -1 <sha> shows a commit');
  });
});

describe('(c) commit emails', () => {
  let controlPassed = false;

  it('CONTROL: the noreply pattern, and planted histories with a work email, a stray committer and a test merge', () => {
    for (const ok of [
      '28689242+swinoy@users.noreply.github.com',
      'swinoy@users.noreply.github.com',
      'noreply@github.com',
      '41898282+github-actions[bot]@users.noreply.github.com',
    ]) {
      assert.ok(isNoreply(ok), `should pass: ${ok}`);
    }
    for (const bad of [
      'someone@example.com',
      '28689242+swinoy@users.noreply.github.com.example.com',
      'swinoy@users-noreply.github.com',
      '28689242+swinoy@users.noreply.github.co',
      'noreply@github.com.example',
      '@users.noreply.github.com',
      '-swinoy@users.noreply.github.com',
      'swinoy@noreply.github.com',
      '',
    ]) {
      assert.equal(isNoreply(bad), false, `should fail: ${bad}`);
    }

    const ok = '1+fixture@users.noreply.github.com';
    const history = fixtureRepo('xp-emails-');
    const merge = fixtureRepo('xp-merge-');
    try {
      commitAll(history, 'clean', { author: ok });
      assert.deepEqual(nonNoreply(history, ['HEAD']), [], 'a clean history must pass, or the planted cases prove nothing');
      commitAll(history, 'a work email', { author: 'dev@example.com', committer: ok });
      const workEmail = git(history, 'rev-parse', 'HEAD').slice(0, 7);
      commitAll(history, 'a stray committer', { author: ok, committer: 'ci@example.com' });
      const strayCommitter = git(history, 'rev-parse', 'HEAD').slice(0, 7);
      const hits = nonNoreply(history, ['HEAD']);
      assert.deepEqual(hits.toSorted(), [`${workEmail} author`, `${strayCommitter} committer`].toSorted());
      assert.ok(!hits.some((h) => h.includes('@')), 'a finding names the commit, never the address, which a CI log would publish');

      // GitHub tests a pull request on a merge commit of its own; that one is skipped, the rest is read.
      commitAll(merge, 'base', { author: ok });
      git(merge, 'checkout', '-q', '-b', 'feature');
      commitAll(merge, 'feature work', { author: ok });
      git(merge, 'checkout', '-q', 'main');
      commitAll(merge, 'main moves on', { author: ok });
      const id = { GIT_AUTHOR_NAME: 'Test merge', GIT_AUTHOR_EMAIL: 'merge@example.com', GIT_COMMITTER_NAME: 'Test merge', GIT_COMMITTER_EMAIL: 'merge@example.com' };
      const r = spawnGit(merge, ['-c', 'commit.gpgsign=false', 'merge', '--no-ff', '--no-verify', '-q', '-m', 'Merge feature', 'feature'], id);
      assert.equal(r.status, 0, r.stderr);
      const sha = git(merge, 'rev-parse', 'HEAD');
      const onPullRequest = historyRevs(merge, { GITHUB_EVENT_NAME: 'pull_request', GITHUB_SHA: sha });
      assert.equal(onPullRequest.length, 2, 'a pull_request run reads both parents of the test merge');
      assert.deepEqual(nonNoreply(merge, onPullRequest), []);
      assert.deepEqual(
        nonNoreply(merge, historyRevs(merge, {})),
        [`${sha.slice(0, 7)} author`, `${sha.slice(0, 7)} committer`],
        'anywhere else, a merge commit is read like any other',
      );
    } finally {
      rmSync(history, { recursive: true, force: true });
      rmSync(merge, { recursive: true, force: true });
    }
    controlPassed = true;
  });

  it('every commit in this repo was authored and committed with a GitHub noreply address', (t) => {
    assert.ok(controlPassed, CONTROL_FIRST);
    const revs = historyRevs(ROOT);
    if (!revs) return t.skip('no commits yet; the check below covers the identity the first one will use');
    const hits = nonNoreply(ROOT, revs);
    assert.deepEqual(
      hits,
      [],
      `not a GitHub noreply address: ${hits.join(', ')}. See each one locally with git log -1 --format='%ae %ce' <sha>, and fix the history before anything else lands on it`,
    );
  });

  it('the next commit made here will use a GitHub noreply address', (t) => {
    if (process.env.CI) return t.skip('CI makes no commits');
    assert.ok(controlPassed, CONTROL_FIRST);
    const email = spawnGit(ROOT, ['config', 'user.email']).stdout.trim();
    assert.ok(isNoreply(email), "git config user.email isn't a GitHub noreply address; set the repo-local one (CLAUDE.md, Commit identity) before committing");
  });
});

describe('(d) no failure prints what it found', () => {
  // A repo with one of everything the scrub hunts, each in a place a failure must name: a name in a line of
  // a file, one in a file's path, one in a commit message, the branch and the pull request's text, a
  // machine path, and an author that isn't noreply. The scrub runs over it as CI runs it, and fails.
  const NAMES = ['Quillfeather Ltd', 'zorblat'];
  const FOUND = ['quillfeather', 'zorblat', 'vexmoor', 'private-mail'];
  function plantedRepo() {
    const dir = fixtureRepo('xp-scrub-planted-');
    made.push(dir);
    git(dir, 'config', 'user.email', '1+fixture@users.noreply.github.com');
    for (const [rel, text] of Object.entries({
      'README.md': '# A planted repo\n',
      'notes.md': 'line one\nwritten for Quillfeather Ltd\n',
      'docs/zorblat-notes.md': 'nothing here\n',
      'src/run.sh': 'cd C:\\Users\\vexmoor\\src\n',
      'src/a.js': 'module.exports = 1;\n',
      'src/b.js': 'module.exports = 2;\n',
    })) {
      mkdirSync(join(dir, rel, '..'), { recursive: true });
      writeFileSync(join(dir, rel), text);
    }
    commitAll(dir, 'Start', { author: '1+fixture@users.noreply.github.com' });
    git(dir, 'checkout', '-q', '-b', 'feat/zorblat-work');
    writeFileSync(join(dir, 'src', 'a.js'), 'module.exports = 3;\n');
    commitAll(dir, 'Work for zorblat', { author: 'vexmoor@private-mail.io', committer: '1+fixture@users.noreply.github.com' });
    return { dir, sha: git(dir, 'rev-parse', 'HEAD').slice(0, 7) };
  }
  function scrubOver(dir, event, env) {
    const eventFile = join(dir, '..', `${dir.split(/[\\/]/).pop()}-event.json`);
    made.push(eventFile);
    writeFileSync(eventFile, JSON.stringify({ pull_request: { title: 'For Quillfeather Ltd', body: 'zorblat was here', ...event } }));
    const r = spawnSync(process.execPath, ['--test', join(REPO, 'tests', 'scrub.test.mjs')], {
      cwd: REPO,
      encoding: 'utf8',
      timeout: 120_000,
      // node:test marks its children, and a marked one won't run test files: the planted run is a run of its own.
      env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'NODE_TEST_CONTEXT')), XP_SCRUB_ROOT: dir, GITHUB_EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: eventFile, GITHUB_SHA: '', GITHUB_HEAD_REF: 'feat/zorblat-work', ...env },
    });
    return { ...r, out: `${r.stdout}${r.stderr}` };
  }

  it('a run over a planted repo fails at each planted place, and prints none of what it found', (t) => {
    if (PLANTED_RUN) return t.skip('this is the planted run itself');
    const { dir, sha } = plantedRepo();
    const repo = { full_name: 'demo/todo' };
    const r = scrubOver(dir, { head: { repo }, base: { repo } }, { XP_SCRUB_NAMES: NAMES.join('\n'), CI: 'true' });
    assert.equal(r.status, 1, 'the planted run must fail');
    FOUND.forEach((found, i) => assert.ok(!r.out.toLowerCase().includes(found), `the run printed planted value ${i + 1}, which a public CI log would publish`));
    for (const place of ['src/run.sh, line 1: a machine path', 'notes.md, line 2: a private name', 'its path holds a private name', `commit ${sha}: its message`, 'the branch checked out', "the pull request's branch", "the pull request's title or body", `${sha} author`]) {
      assert.ok(r.out.includes(place), `the run didn't name the place: ${place}`);
    }
  });

  it("on a fork's pull request, which gets no secrets, the names scan is skipped by name, and the rest still runs", (t) => {
    if (PLANTED_RUN) return t.skip('this is the planted run itself');
    const { dir, sha } = plantedRepo();
    const r = scrubOver(dir, { head: { repo: { full_name: 'someone/todo' } }, base: { repo: { full_name: 'demo/todo' } } }, { XP_SCRUB_NAMES: '', CI: 'true', HOME: dir, USERPROFILE: dir });
    assert.match(r.out, /a pull request from a fork gets no secrets/);
    assert.ok(!r.out.includes('CI has no XP_SCRUB_NAMES secret'), 'a fork is no reason to fail for want of the list');
    assert.ok(r.out.includes('src/run.sh, line 1: a machine path') && r.out.includes(`${sha} author`), 'the machine paths and the emails are still read');
    FOUND.forEach((found, i) => assert.ok(!r.out.toLowerCase().includes(found), `the run printed planted value ${i + 1}`));
  });
});
