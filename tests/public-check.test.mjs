// The public check, scripts/public-check.mjs (D48). It reads GitHub, so here a local bare repo stands in for
// the refs a mirror fetches and a stand-in gh answers every read from a table. Its detectors are proven both
// ways on planted texts, its zip reader on a zip it makes, and a whole run on a planted repo must find each
// planted hit, name it by its place, and never print what it found. The commits the author accepted (D54)
// are looked up and read, and only their author's address is passed over. Then the command line: no private
// list, or a list a control refuses, and it fails without reading anything.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { ACCEPTED, CantLook, OWN_FILES, checkPull, checkRepo, detectors, hitLine, homePath, privateEmail, prove, readAccepted, scanCommit, unzip, verdict, zipOf } from '../scripts/public-check.mjs';
import { REPO, commitAll, fixtureRepo, git } from './lib/repo.mjs';

const SCRIPT = join(REPO, 'scripts', 'public-check.mjs');
const NAMES = ['Example Corp', 'jdoe'];
const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
const CONTROL_FIRST = 'its planted control did not pass first, so a clean result here would prove nothing';

describe('the public check: its detectors, both ways', () => {
  let controlsPassed = false;

  it('CONTROL: an address that is no one\'s, and one that is somebody\'s', () => {
    for (const loud of ['mail jdoe@private-mail.io', 'From: J <jdoe@corp.internal.net>', 'see https://github.com/a, then x.y@mail.co']) assert.ok(privateEmail(loud), loud);
    for (const quiet of [
      '28689242+swinoy@users.noreply.github.com',
      'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>',
      'noreply@github.com and 41898282+github-actions[bot]@users.noreply.github.com',
      'demo@example.com, ci@example.org',
      'git clone git@github.com:swinoy/xp',
      'npm install -g @anthropic-ai/claude-code@2.1.332',
      'uses: actions/checkout@v7 and rimraf@5 and xp@swinoy',
      'https://someone:s3cr3t-token@github.com/demo/todo.git',
    ]) {
      assert.equal(privateEmail(quiet), false, quiet);
    }
    controlsPassed = true;
  });

  it('CONTROL: a path into someone\'s home folder, and paths that name nobody', () => {
    for (const loud of ['C:\\Users\\jdoe\\a.sh', 'C:/Users/jdoe/a', '"C:\\\\Users\\\\jdoe\\\\x"', 'cd /home/jdoe/x', 'open /Users/jdoe/x', 'ls /mnt/c/Users/jdoe']) assert.ok(homePath(loud), loud);
    for (const quiet of ['/home/runner/work/xp/xp', '~/.claude/xp', 'C:\\Users\\<you>\\x', '/home/$USER/x', 'C:\\Users\\%USERNAME%\\x', '/home/someone/project', 'src/home/index.ts', 'a/Users/b']) {
      assert.equal(homePath(quiet), false, quiet);
    }
  });

  it('proves itself on a planted list before it reads anything, and refuses a list it can\'t prove', () => {
    assert.ok(controlsPassed, CONTROL_FIRST);
    assert.equal(prove(NAMES), 3);
    assert.throws(() => prove([]), CantLook);
    assert.throws(() => prove(['jdoe', 'swinoy']), /fires on a public name/);
  });
});

describe('the public check names a hit by its place, never by what it found', () => {
  const dets = detectors(NAMES);

  it('reads a commit: its author and committer, its message, its paths and the lines it adds', () => {
    const commit = {
      sha: '1234567890abcdef1234567890abcdef12345678',
      authorEmail: 'qzx@private-mail.io',
      committerEmail: '1+fixture@users.noreply.github.com',
      names: 'Fixture\nFixture',
      message: 'Work for Example Corp',
      paths: ['docs/Example Corp.md'],
      added: [
        { file: 'docs/Example Corp.md', text: 'see /home/qzx/x' },
        { file: 'docs/Example Corp.md', text: 'and /home/qzx/y' },
        { file: OWN_FILES[0], text: 'a planted /home/qzx/z, left to its own detector' },
      ],
    };
    const hits = scanCommit(commit, dets);
    assert.deepEqual(hits.map((h) => `${h.place} · ${h.kind}`), [
      "commit 1234567 · its author's address isn't a GitHub noreply one",
      'commit 1234567, its message · a private name',
      'commit 1234567, a path it adds · a private name',
      "commit 1234567, a line it adds to (a file whose path is a hit) (2 lines) · a path into someone's home folder",
    ]);
    const printed = hits.map((h) => hitLine('a/b', h)).join('\n');
    for (const found of ['qzx', 'Example Corp', 'private-mail']) assert.ok(!printed.includes(found), `a hit repeated ${found}`);
  });

  it('reads a zip of logs as GitHub hands them over, and refuses what it is not', () => {
    const files = unzip(zipOf({ 'check/1_Set up job.txt': 'one\ntwo\n', 'check/2_Run tests.txt': '' }));
    assert.deepEqual(files.map((f) => [f.name, String(f.data)]), [['check/1_Set up job.txt', 'one\ntwo\n'], ['check/2_Run tests.txt', '']]);
    assert.throws(() => unzip(Buffer.from('not a zip at all, just text')), /not a zip/);
  });
});

describe('the public check reads the list of commits the author accepted (D54)', () => {
  const A = 'a'.repeat(40);
  const B = 'b'.repeat(40);

  it('one full SHA a line, comments and blank lines aside, and anything else refused by its line alone', () => {
    assert.deepEqual([...readAccepted(`# a comment\n\n${A}\r\n${B}  # the demo's\n${A}\n`)], [A, B]);
    assert.throws(() => readAccepted(`${A}\nabc1234\n`), (err) => err instanceof CantLook && /line 2: not a full SHA/.test(err.message) && !err.message.includes('abc1234'));
  });

  it("the repo's own list: well formed, no SHA twice, and no address or home folder in it", () => {
    const text = readFileSync(ACCEPTED, 'utf8');
    const lines = text.split(/\r?\n/).map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
    assert.ok(lines.length > 0, 'the list is empty');
    assert.equal(readAccepted(text).size, lines.length, 'a SHA is listed twice');
    assert.equal(privateEmail(text), false);
    assert.equal(homePath(text), false);
  });

  it('says on its last line how many accepted commits it passed over, and never hides a hit behind them', () => {
    assert.equal(verdict([], { accepted: 51 }), "clean · 51 accepted commits (D54), their author's address passed over");
    assert.equal(verdict([{}], { accepted: 1 }), "1 hit · 1 accepted commit (D54), its author's address passed over");
    assert.equal(verdict([{}, {}], {}), '2 hits');
    assert.equal(verdict([], { accepted: 0 }), 'clean');
  });
});

describe('the public check over a planted repo, with a stand-in for GitHub', () => {
  /** A bare repo holding a clean commit, one that adds a home path, and one whose author isn't noreply. */
  function plantedRepo() {
    const work = fixtureRepo('xp-public-work-');
    const bare = mkdtempSync(join(tmpdir(), 'xp-public-bare-'));
    made.push(work, bare);
    writeFileSync(join(work, 'a.md'), 'a clean line\n');
    commitAll(work, 'A clean start', { author: '1+fixture@users.noreply.github.com' });
    writeFileSync(join(work, 'a.md'), 'a clean line\nnotes in /home/qzx/notes\n');
    commitAll(work, 'A path that names someone', { author: '1+fixture@users.noreply.github.com' });
    writeFileSync(join(work, 'b.md'), 'b\n');
    commitAll(work, 'An author with a private address', { author: 'qzx@private-mail.io', committer: '1+fixture@users.noreply.github.com' });
    git(work, 'clone', '-q', '--bare', work, bare);
    return { work, bare };
  }

  const SERVED = 'feedfacefeedfacefeedfacefeedfacefeedface';
  const GONE = 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef';
  /** Served by its SHA, and named nowhere but the accepted list. */
  const KEPT = 'cafecafecafecafecafecafecafecafecafecafe';
  const node = (body, edits = []) => ({ body, userContentEdits: { pageInfo: { hasNextPage: false }, nodes: edits.map((diff) => ({ diff })) } });
  const conn = (nodes) => ({ pageInfo: { hasNextPage: false }, nodes });
  const page = (key, nodes) => [{ data: { repository: { [key]: { pageInfo: { hasNextPage: false, endCursor: null }, nodes } } } }];

  /** A stand-in gh: each read answered from the planted GitHub, every call logged, any write refused. */
  function standIn(log) {
    const logs = zipOf({ 'check/3_Run tests.txt': `ok\nmerged ${SERVED} -> pull/2/merge\nwrote C:\\Users\\qzx\\out.txt\n` });
    return (args, { binary = false } = {}) => {
      log.push(args.join(' ').slice(0, 120));
      const json = (value) => ({ ok: true, out: JSON.stringify(value), err: '' });
      const path = args.find((a) => /^repos\//.test(a)) ?? '';
      if (args[1] === 'graphql') {
        const query = args.find((a) => a.startsWith('query=')) ?? '';
        if (query.includes('issues(')) {
          return json(page('issues', [{ number: 1, title: 'A clean title', ...node('A clean body', ['An earlier body, for Example Corp']), timelineItems: conn([{ previousTitle: 'Old', currentTitle: 'A clean title' }]), comments: conn([node('a comment by mail to qzx@private-mail.io')]) }]));
        }
        return json(page('pullRequests', [{ number: 2, title: 'A clean pull request', headRefName: 'feat/2-x', baseRefName: 'main', ...node('Closes #1'), mergeCommit: null, potentialMergeCommit: { oid: GONE }, timelineItems: conn([]), comments: conn([]), reviews: conn([{ ...node(''), comments: conn([{ path: 'a.md', ...node('fine') }]) }]) }]));
      }
      if (/\/actions\/runs\/\d+\/attempts\/\d+\/logs$/.test(path)) return { ok: true, out: binary ? logs : String(logs), err: '' };
      if (/\/actions\/runs\?/.test(path)) return json([{ workflow_runs: [{ id: 7, name: 'ci', display_title: 'A clean pull request', head_branch: 'feat/2-x', head_sha: GONE, run_attempt: 1 }] }]);
      if (/\/actions\/artifacts\?/.test(path)) return json([{ artifacts: [] }]);
      if (path === `repos/demo/todo/commits/${SERVED}`) return json({ sha: SERVED, commit: { author: { email: 'qzx@private-mail.io', name: 'J' }, committer: { email: 'noreply@github.com', name: 'GitHub' }, message: 'Merge 2 into main' }, files: [] });
      if (path === `repos/demo/todo/commits/${KEPT}`) return json({ sha: KEPT, commit: { author: { email: 'qzx@private-mail.io', name: 'J' }, committer: { email: 'noreply@github.com', name: 'GitHub' }, message: 'An old commit' }, files: [{ filename: 'c.md', patch: '@@ -0,0 +1 @@\n+kept in /home/qzx/c' }] });
      if (/\/commits\/[0-9a-f]{40}$/.test(path)) return { ok: false, out: '', err: 'gh: No commit found for SHA (HTTP 422)' };
      if (/\/(?:comments|labels|milestones|releases|activity|events)\?/.test(path)) return json([[]]);
      if (path === 'repos/demo/todo') return json({ description: 'A tiny to-do list', homepage: null, topics: [] });
      return { ok: false, out: '', err: `stand-in gh: no answer for ${args.join(' ').slice(0, 80)}` };
    };
  }

  it('finds each planted hit, names it by its place, and repeats nothing it found', () => {
    const { bare } = plantedRepo();
    const calls = [];
    const { hits, read } = checkRepo('demo/todo', { names: NAMES, gh: standIn(calls), cloneUrl: bare, wikiUrl: join(bare, 'no-wiki.git') });
    const lines = hits.map((h) => hitLine('demo/todo', h));
    const sha = (subject) => git(bare, 'log', '--all', '--format=%h', `--grep=${subject}`).slice(0, 7);
    assert.deepEqual(lines.toSorted(), [
      `demo/todo · commit ${sha('A path that names')}, a line it adds to a.md · a path into someone's home folder`,
      `demo/todo · commit ${sha('An author with')} · its author's address isn't a GitHub noreply one`,
      `demo/todo · commit feedfac (on no ref, served by its SHA; found in a run's logs) · its author's address isn't a GitHub noreply one`,
      "demo/todo · issue #1, comment 1 · an email address that isn't a noreply one",
      'demo/todo · issue #1, its body, revision 1 of its edit history · a private name',
      "demo/todo · run 7, check/3_Run tests.txt, line 3 · a path into someone's home folder",
    ].toSorted());
    for (const found of ['qzx', 'Example Corp', 'private-mail']) assert.ok(!lines.join('\n').includes(found), `a hit repeated ${found}`);
    assert.deepEqual([read.commits, read.issues, read.pulls, read.revisions, read.runs, read.logs, read.served, read.wiki], [3, 1, 1, 1, 1, 1, 1, null]);
    assert.ok(calls.every((c) => /^api /.test(c)), 'every call is gh api');
    assert.ok(!calls.some((c) => /-X|--method|POST|PATCH|DELETE/.test(c)), 'and none of them writes');
  });

  it("looks up every commit the author accepted, and passes over its author's address and nothing else (D54)", () => {
    const { bare } = plantedRepo();
    const onRef = git(bare, 'log', '--all', '--format=%H', '--grep=An author with');
    const { hits, read } = checkRepo('demo/todo', { names: NAMES, gh: standIn([]), cloneUrl: bare, wikiUrl: join(bare, 'no-wiki.git'), accepted: new Set([onRef, KEPT]) });
    const lines = hits.map((h) => hitLine('demo/todo', h));
    const sha = (subject) => git(bare, 'log', '--all', '--format=%h', `--grep=${subject}`).slice(0, 7);
    assert.deepEqual(lines.toSorted(), [
      `demo/todo · commit ${sha('A path that names')}, a line it adds to a.md · a path into someone's home folder`,
      "demo/todo · commit cafecaf (on no ref, served by its SHA; found in the accepted list), a line it adds to c.md · a path into someone's home folder",
      `demo/todo · commit feedfac (on no ref, served by its SHA; found in a run's logs) · its author's address isn't a GitHub noreply one`,
      "demo/todo · issue #1, comment 1 · an email address that isn't a noreply one",
      'demo/todo · issue #1, its body, revision 1 of its edit history · a private name',
      "demo/todo · run 7, check/3_Run tests.txt, line 3 · a path into someone's home folder",
    ].toSorted());
    assert.deepEqual([read.served, read.accepted], [2, 2]);
  });

  it("can't look, and says so, where GitHub refuses a read", () => {
    const { bare } = plantedRepo();
    const refusing = (args) => (args[1] === 'graphql' ? { ok: false, out: '', err: 'gh: Could not resolve to a Repository (HTTP 401)' } : standIn([])(args));
    assert.throws(() => checkRepo('demo/todo', { names: NAMES, gh: refusing, cloneUrl: bare, wikiUrl: join(bare, 'no-wiki.git') }), (err) => err instanceof CantLook && /issues: the GraphQL read failed/.test(err.message));
    assert.throws(() => checkRepo('demo/todo', { names: NAMES, gh: standIn([]), cloneUrl: join(bare, 'nowhere.git') }), (err) => err instanceof CantLook && /its refs couldn't be fetched/.test(err.message));
  });
});

describe('the public check reads one pull request, as a fork\'s is read before it merges', () => {
  it('its words with every revision, and each of its commits as GitHub serves it', () => {
    const node = (body, edits = []) => ({ body, userContentEdits: { pageInfo: { hasNextPage: false }, nodes: edits.map((diff) => ({ diff })) } });
    const conn = (nodes) => ({ pageInfo: { hasNextPage: false }, nodes });
    const A = 'a'.repeat(40);
    const B = 'b'.repeat(40);
    const calls = [];
    const gh = (args) => {
      calls.push(args.join(' ').slice(0, 100));
      const json = (value) => ({ ok: true, out: JSON.stringify(value), err: '' });
      if (args[1] === 'graphql') {
        return json({ data: { repository: { pullRequest: { number: 9, title: 'Fix the footer', headRefName: 'patch-1', baseRefName: 'main', ...node('Closes #3', ['Closes #3, for Example Corp']), mergeCommit: null, potentialMergeCommit: null, timelineItems: conn([]), comments: conn([]), reviews: conn([]), commits: conn([{ commit: { oid: A } }, { commit: { oid: B } }]) } } } });
      }
      if (args[1] === `repos/demo/todo/commits/${A}`) return json({ sha: A, commit: { author: { email: '7+fork@users.noreply.github.com', name: 'F' }, committer: { email: 'noreply@github.com', name: 'GitHub' }, message: 'Fix the footer' }, files: [{ filename: 'todo.js', patch: '@@ -1 +1 @@\n-a\n+b' }] });
      if (args[1] === `repos/demo/todo/commits/${B}`) return json({ sha: B, commit: { author: { email: 'qzx@private-mail.io', name: 'F' }, committer: { email: 'noreply@github.com', name: 'GitHub' }, message: 'Tidy' }, files: [{ filename: 'README.md', patch: '@@ -1 +1,2 @@\n a\n+run it from /home/qzx/src' }] });
      return { ok: false, out: '', err: 'stand-in gh: no answer' };
    };
    const { hits, read } = checkPull('demo/todo', 9, { names: NAMES, gh });
    assert.deepEqual(hits.map((h) => hitLine('demo/todo', h)), [
      'demo/todo · pull request #9, its body, revision 1 of its edit history · a private name',
      "demo/todo · commit bbbbbbb (on pull request #9) · its author's address isn't a GitHub noreply one",
      "demo/todo · commit bbbbbbb (on pull request #9), a line it adds to README.md · a path into someone's home folder",
    ]);
    assert.deepEqual(read, { commits: 2, revisions: 1, accepted: 0 });
    assert.ok(calls.every((c) => c.startsWith('api ')), 'every call is a read');

    const kept = checkPull('demo/todo', 9, { names: NAMES, gh, accepted: new Set([B]) });
    assert.deepEqual(kept.hits.map((h) => hitLine('demo/todo', h)), [
      'demo/todo · pull request #9, its body, revision 1 of its edit history · a private name',
      "demo/todo · commit bbbbbbb (on pull request #9), a line it adds to README.md · a path into someone's home folder",
    ]);
    assert.equal(kept.read.accepted, 1);
  });
});

describe('the public check on the command line', () => {
  const run = (env) => spawnSync(process.execPath, [SCRIPT, 'demo/todo'], { encoding: 'utf8', timeout: 60_000, env: { ...process.env, ...env } });

  it('fails without a private list, and before reading anything', () => {
    const home = mkdtempSync(join(tmpdir(), 'xp-public-home-'));
    made.push(home);
    const r = run({ HOME: home, USERPROFILE: home, XP_SCRUB_NAMES: '', PATH: '' });
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /no private list/);
  });

  it('fails when a control refuses the list, and prints none of it', () => {
    const r = run({ XP_SCRUB_NAMES: 'jdoe\nswinoy\n', PATH: '' });
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /a planted control failed/);
    assert.ok(!`${r.stdout}${r.stderr}`.includes('jdoe'));
  });
});
