// The scrub: nothing in the repo, its history or its pull requests may carry a machine path, a name from
// the private list, or a commit email that isn't a GitHub noreply address. Each detector's planted
// control runs first, and its clean run fails if the control didn't pass: a detector only ever seen
// quiet can't be told apart from one that can't fire.

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { REPO, commitAll, fixtureRepo, git, spawnGit } from './lib/repo.mjs';
import {
  MACHINE_PATH,
  MACHINE_PATH_EXEMPT,
  NAMES_FILE,
  commits,
  historyRevs,
  isNoreply,
  loadNames,
  machinePath,
  nameMatcher,
  nonNoreply,
  parseNames,
  pullRequestText,
  readText,
  repoFiles,
} from './lib/scrub.mjs';

const files = repoFiles(REPO);
const CONTROL_FIRST = 'its planted control did not pass first, so a clean result here would prove nothing';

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
    controlPassed = true;
  });

  it('exempts only the detector and its controls, and both still exist', () => {
    for (const f of MACHINE_PATH_EXEMPT) assert.ok(files.includes(f), `${f} is exempt but gone; drop it from MACHINE_PATH_EXEMPT`);
  });

  it('no file in the repo carries a machine path', () => {
    assert.ok(controlPassed, CONTROL_FIRST);
    assert.ok(files.length > 5, `only ${files.length} files found, so this scan would pass on an empty repo`);
    const hits = [];
    for (const f of files) {
      if (MACHINE_PATH_EXEMPT.includes(f)) continue;
      const text = readText(join(REPO, f));
      const hit = text === null ? null : machinePath(text);
      if (hit) hits.push(`${f}: ${hit}`);
    }
    assert.deepEqual(hits, []);
  });
});

describe('(b) private names', () => {
  const list = loadNames();
  const NO_LIST = `no private list here (the XP_SCRUB_NAMES variable or ${NAMES_FILE}); CI runs this scan with its secret`;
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
    controlPassed = true;
  });

  it('the private list is loaded, and required in CI', (t) => {
    if (list.source === null && !process.env.CI) return t.skip(NO_LIST);
    assert.ok(list.source !== null, 'CI has no XP_SCRUB_NAMES secret, so the names scan cannot look. Set it: gh secret set XP_SCRUB_NAMES');
    assert.ok(list.names.length > 0, `the private list from ${list.source} has no names in it`);
  });

  it('CONTROL: every name on the private list fires on itself, and the public names stay quiet', (t) => {
    if (list.source === null) return t.skip(NO_LIST);
    const match = nameMatcher(list.names);
    list.names.forEach((name, i) => assert.notEqual(match(`x ${name} x`), null, `name ${i + 1} on the private list doesn't match itself`));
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
      assert.equal(match(ok), null, `the private list matches the public "${ok}"; take that name off the list`);
    }
    listControlPassed = true;
  });

  it('no file, and no file path, in the repo carries a private name', (t) => {
    if (list.source === null) return t.skip(NO_LIST);
    assert.ok(controlPassed && listControlPassed, CONTROL_FIRST);
    const match = nameMatcher(list.names);
    const hits = [];
    for (const f of files) {
      const inPath = match(f);
      if (inPath) hits.push(`${f} (its path): ${inPath}`);
      const text = readText(join(REPO, f));
      const inText = text === null ? null : match(text);
      if (inText) hits.push(`${f}: ${inText}`);
    }
    assert.deepEqual(hits, []);
  });

  it('no commit message, commit name, branch or pull request carries a private name', (t) => {
    if (list.source === null) return t.skip(NO_LIST);
    assert.ok(controlPassed && listControlPassed, CONTROL_FIRST);
    const match = nameMatcher(list.names);
    const hits = [];
    const revs = historyRevs(REPO);
    for (const c of revs ? commits(REPO, revs) : []) {
      const hit = match(`${c.authorName}\n${c.committerName}\n${c.message}`);
      if (hit) hits.push(`commit ${c.sha.slice(0, 7)}: ${hit}`);
    }
    const branch = spawnGit(REPO, ['symbolic-ref', '--short', '-q', 'HEAD']).stdout.trim();
    for (const b of new Set([branch, process.env.GITHUB_HEAD_REF ?? ''])) {
      const hit = b ? match(b) : null;
      if (hit) hits.push(`branch ${b}: ${hit}`);
    }
    const pr = pullRequestText();
    const prHit = pr === null ? null : match(pr);
    if (prHit) hits.push(`the pull request's title or body: ${prHit}`);
    assert.deepEqual(hits, []);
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
    const revs = historyRevs(REPO);
    if (!revs) return t.skip('no commits yet; the check below covers the identity the first one will use');
    const hits = nonNoreply(REPO, revs);
    assert.deepEqual(
      hits,
      [],
      `not a GitHub noreply address: ${hits.join(', ')}. See each one locally with git log -1 --format='%ae %ce' <sha>, and fix the history before anything else lands on it`,
    );
  });

  it('the next commit made here will use a GitHub noreply address', (t) => {
    if (process.env.CI) return t.skip('CI makes no commits');
    assert.ok(controlPassed, CONTROL_FIRST);
    const email = spawnGit(REPO, ['config', 'user.email']).stdout.trim();
    assert.ok(
      isNoreply(email),
      `git config user.email is ${email ? `"${email}"` : 'not set'}; set the repo-local noreply address (CLAUDE.md, Commit identity) before committing`,
    );
  });
});
