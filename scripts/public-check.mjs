#!/usr/bin/env node
// public-check.mjs: the check before a repo on GitHub turns public (D48). Going public publishes all of a
// repo at once, so it reads what GitHub would show:
//
//   - every ref and each commit on it: its author and committer, its message, the paths and lines it adds;
//   - the commits taken off every ref that GitHub still serves by their SHA: the ones the accepted list or a
//     list given names, and any it can find in the runs' logs, the repo's activity, its events and its pull
//     requests' history;
//   - every issue and pull request, with its reviews and comments, each with its edit history, and every
//     title an issue or pull request had;
//   - the workflow runs: their titles and every attempt's logs;
//   - tags, releases, labels, milestones, the repo's description and topics, and the wiki if there is one.
//
//   node scripts/public-check.mjs [--shas <file>] [<owner/name>...]     default: swinoy/xp swinoy/xp-demo
//   node scripts/public-check.mjs --pull <n> [<owner/name>]               default: swinoy/xp
//
// `--shas` names a file whose 40-hex SHAs are looked up as well: each must be gone from GitHub, or carry
// nothing the check hunts. `--pull` reads one pull request instead: its words with every revision, and each of
// its commits. A pull request from a fork gets no secrets, so CI runs no names scan on it, and the author runs
// this before merging one (D48).
//
// THE ACCEPTED LIST (D54), scripts/public-check-accepted.txt, names by SHA the commits the author chose to leave
// as they are, though their author's address isn't a noreply one. Each is looked up and read like any other
// commit, and only that one hit is passed over; the last line says how many were.
//
// A HIT IS NAMED BY ITS PLACE, NEVER BY WHAT IT FOUND (D48): `swinoy/xp · issue #12, revision 2 of its
// body · a private name`. What this prints is meant to be shown, and a name in it would publish the very
// thing the check keeps out. A place is made of numbers, SHAs, and words the detectors have passed.
//
// Four detectors: a name from the private list, which the scrub test reads too (~/.claude/xp/scrub-names.txt
// or XP_SCRUB_NAMES); an email address that isn't a noreply one, an example one or git's own; a path into
// someone's home folder; and a commit whose author or committer isn't a GitHub noreply address. Each is
// proven on planted controls, both ways, before a clean run counts, and so is the rule that a hit never
// repeats what it found.
//
// A check that can't look fails: no private list, `gh` not signed in, a read GitHub refused. Exit codes: 0
// clean, 1 hits, 2 it couldn't look. It changes nothing on GitHub: every call is a read. Needs Node 22 or
// newer, git, and gh signed in as an account that can read both repos.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateRawSync, inflateRawSync } from 'node:zlib';

import { MACHINE_PATH_EXEMPT, isNoreply, loadNames, nameMatcher } from '../tests/lib/scrub.mjs';

export const DEFAULT_REPOS = Object.freeze(['swinoy/xp', 'swinoy/xp-demo']);

/** The detector and its planted controls, which have to spell out what they hunt. */
export const OWN_FILES = MACHINE_PATH_EXEMPT;

/** Couldn't look: exit 2. */
export class CantLook extends Error {}

// ---------------------------------------------------------------------------------------------------
// The detectors
// ---------------------------------------------------------------------------------------------------

/** An email address, its top-level domain letters only, so `claude-code@2.1.332` and `checkout@v7` stay quiet. */
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g;
/** Addresses anyone may read: GitHub's noreply ones, Claude's co-author trailer, an example domain, git's own SSH user. */
const PUBLIC_EMAIL = [isNoreply, (e) => /^noreply@anthropic\.com$/i.test(e), (e) => /@(?:[\w-]+\.)*example\.(?:com|org|net)$/i.test(e), (e) => /^git@github\.com$/i.test(e)];
/** A URL's user part, `https://user:token@host`, which is no address: its host follows the `@`. */
const USERINFO = /[a-z][a-z0-9+.-]*:\/\/[^\s\/@]*$/i;
export function privateEmail(text) {
  const s = String(text);
  for (const m of s.matchAll(EMAIL)) if (!USERINFO.test(s.slice(0, m.index)) && !PUBLIC_EMAIL.some((ok) => ok(m[0]))) return true;
  return false;
}

/**
 * A path into someone's home folder, which names their account: `C:\Users\<name>`, `/Users/<name>`,
 * `/home/<name>`, `/mnt/c/Users/<name>`. Not GitHub's runner, a placeholder (`<you>`, `$USER`, `%USERNAME%`), or
 * `someone`, the scrub's planted folder.
 */
const HOME = /(?:\b[A-Za-z]:(?:\\\\?|\/)Users(?:\\\\?|\/)|\/mnt\/[A-Za-z]\/Users\/|(?:^|[^\w.~$%-])\/Users\/|(?:^|[^\w.~$%-])\/home\/)(?!(?:runner|someone)(?![\w.-]))[A-Za-z0-9_][\w.-]*/m;
export const homePath = (text) => HOME.test(String(text));

/** The text detectors for a private list: each `{ kind, finds(text) }`. */
export function detectors(names) {
  const name = nameMatcher(names);
  return [
    { kind: 'a private name', finds: (text) => name(text) !== null },
    { kind: "an email address that isn't a noreply one", finds: privateEmail },
    { kind: "a path into someone's home folder", finds: homePath },
  ];
}

/** Every hit in `text`, at `place`: `{ place, kind }`. `skip` leaves a detector out by its kind. */
export function scanText(text, place, dets, skip = []) {
  if (typeof text !== 'string' || !text) return [];
  return dets.filter((d) => !skip.includes(d.kind) && d.finds(text)).map((d) => ({ place, kind: d.kind }));
}

/** `s`, where no detector finds anything in it, so a place may name it; else what stands in for it. */
export const clean = (s, dets, instead = 'withheld, since it is a hit itself') => (dets.some((d) => d.finds(s)) ? `(${instead})` : s);

/** One hit as a line: its repo, its place, its kind, and nothing it found. */
export const hitLine = (repo, hit) => `${repo} · ${hit.place} · ${hit.kind}`;

// ---------------------------------------------------------------------------------------------------
// The commits the author accepted (D54)
// ---------------------------------------------------------------------------------------------------

/**
 * The commits the author chose to leave as they are (D54). GitHub still serves them by their SHA, and their
 * author's address isn't a noreply one, but it is the author's own and public already, so a purge would hide
 * nothing. The list names them by SHA: the check looks each one up and reads it like any other commit, and
 * passes over that one hit, its author's address, and nothing else.
 */
export const ACCEPTED = fileURLToPath(new URL('./public-check-accepted.txt', import.meta.url));

/** The SHAs an accepted list names: one full SHA a line, `#` starting a comment. Anything else refuses, by its line. */
export function readAccepted(text) {
  const shas = new Set();
  String(text)
    .split(/\r?\n/)
    .forEach((line, i) => {
      const sha = line.replace(/#.*/, '').trim();
      if (sha && !/^[0-9a-f]{40}$/.test(sha)) throw new CantLook(`the accepted list, line ${i + 1}: not a full SHA`);
      if (sha) shas.add(sha);
    });
  return shas;
}

/** The one hit an accepted commit passes over. */
export const AUTHOR_ADDRESS = "its author's address isn't a GitHub noreply one";

/** A commit's hits, less its author's address where the author accepted it: `{ hits, passed }`. */
export function commitHits(commit, dets, where = '', accepted = new Set()) {
  const hits = scanCommit(commit, dets, where);
  if (!accepted.has(commit.sha)) return { hits, passed: false };
  const kept = hits.filter((h) => h.kind !== AUTHOR_ADDRESS);
  return { hits: kept, passed: kept.length < hits.length };
}

// ---------------------------------------------------------------------------------------------------
// Commits: from a mirror of every ref, and served by SHA
// ---------------------------------------------------------------------------------------------------

/**
 * The hits in one commit: `{ sha, authorEmail, committerEmail, names, message, paths, added }`, `names` its
 * author's and committer's names, `added` its added lines as `{ file, text }`. `where` says where it was
 * found, for the place.
 */
export function scanCommit(commit, dets, where = '') {
  const at = `commit ${commit.sha.slice(0, 7)}${where ? ` (${where})` : ''}`;
  const hits = [];
  if (!isNoreply(commit.authorEmail ?? '')) hits.push({ place: at, kind: AUTHOR_ADDRESS });
  if (!isNoreply(commit.committerEmail ?? '')) hits.push({ place: at, kind: "its committer's address isn't a GitHub noreply one" });
  hits.push(...scanText(commit.names ?? '', `${at}, its author's or committer's name`, dets));
  hits.push(...scanText(commit.message ?? '', `${at}, its message`, dets));
  for (const path of commit.paths ?? []) hits.push(...scanText(path, `${at}, a path it adds`, dets));
  const lines = new Map();
  for (const { file, text } of commit.added ?? []) {
    const skip = OWN_FILES.includes(file) ? ["an email address that isn't a noreply one", "a path into someone's home folder"] : [];
    for (const hit of scanText(text, `${at}, a line it adds to ${clean(file, dets, 'a file whose path is a hit')}`, dets, skip)) {
      const key = `${hit.place}\u0000${hit.kind}`;
      lines.set(key, { ...hit, count: (lines.get(key)?.count ?? 0) + 1 });
    }
  }
  for (const hit of lines.values()) hits.push(hit.count > 1 ? { place: `${hit.place} (${hit.count} lines)`, kind: hit.kind } : { place: hit.place, kind: hit.kind });
  return hits;
}

const SEP = { record: '\x1e', field: '\x1f', end: '\x1d' };

/** git log's record of every commit on any ref of `mirror`, each with its added lines, as `scanCommit` reads them. */
export function mirrorCommits(mirror) {
  const out = execFileSync(
    'git',
    ['-C', mirror, 'log', '--all', '--no-color', '--no-ext-diff', '--no-renames', '-p', '-U0', '--diff-merges=first-parent', `--format=${SEP.record}%H${SEP.field}%an${SEP.field}%ae${SEP.field}%cn${SEP.field}%ce${SEP.field}%B${SEP.end}`],
    { encoding: 'utf8', maxBuffer: 1 << 30 },
  );
  return out
    .split(SEP.record)
    .filter((r) => r.trim())
    .map((record) => {
      const [head, patch = ''] = record.split(SEP.end);
      const [sha, an, ae, cn, ce, message] = head.split(SEP.field);
      return { sha, authorEmail: ae, committerEmail: ce, names: `${an}\n${cn}`, message, ...patchOf(patch) };
    });
}

/** A unified diff's new paths and added lines: `{ paths, added: [{ file, text }] }`. */
export function patchOf(patch) {
  const paths = [];
  const added = [];
  let file = null;
  for (const line of patch.split('\n')) {
    if (line.startsWith('+++ ')) {
      file = line === '+++ /dev/null' ? null : line.replace(/^\+\+\+ "?(?:b\/)?/, '').replace(/"$/, '');
      if (file) paths.push(file);
    } else if (line.startsWith('+') && file) {
      added.push({ file, text: line.slice(1) });
    }
  }
  return { paths, added };
}

/** A commit as GitHub's REST API answers it, read the way `scanCommit` reads one from git. */
export function apiCommit(answer) {
  const patch = (answer.files ?? []).map((f) => `+++ b/${f.filename}\n${f.patch ?? ''}`).join('\n');
  return {
    sha: answer.sha,
    authorEmail: answer.commit?.author?.email ?? '',
    committerEmail: answer.commit?.committer?.email ?? '',
    names: `${answer.commit?.author?.name ?? ''}\n${answer.commit?.committer?.name ?? ''}`,
    message: answer.commit?.message ?? '',
    ...patchOf(patch),
  };
}

/** Every full SHA in a text. */
export const shasIn = (text) => [...new Set(String(text).match(/\b[0-9a-f]{40}\b/g) ?? [])];

// ---------------------------------------------------------------------------------------------------
// Zip, for the runs' logs, which GitHub hands over as one zip per run attempt
// ---------------------------------------------------------------------------------------------------

/** The files in a zip, `[{ name, data }]`, stored or deflated; anything else is refused by name. */
export function unzip(buf) {
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('not a zip: it has no central directory');
  const count = buf.readUInt16LE(end + 10);
  let at = buf.readUInt32LE(end + 16);
  const files = [];
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error('not a zip: its central directory breaks off');
    const method = buf.readUInt16LE(at + 10);
    const size = buf.readUInt32LE(at + 20);
    const nameLength = buf.readUInt16LE(at + 28);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.subarray(at + 46, at + 46 + nameLength).toString('utf8');
    at += 46 + nameLength + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
    if (name.endsWith('/')) continue;
    if (size === 0xffffffff || local === 0xffffffff) throw new Error(`${name}: a zip64 entry, which this reader doesn't read`);
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error(`${name}: its local header is missing`);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + size);
    if (method === 0) files.push({ name, data: raw });
    else if (method === 8) files.push({ name, data: inflateRawSync(raw) });
    else throw new Error(`${name}: packed with method ${method}, which this reader doesn't read`);
  }
  return files;
}

/** A zip of `files` ({ name: text }), deflated: the planted control's, and the tests'. */
export function zipOf(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const data = deflateRawSync(Buffer.from(text, 'utf8'));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(Buffer.byteLength(text), 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(Buffer.byteLength(text), 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

/** The hits in one run attempt's logs, each named by its file and line. */
export function scanLogs(zip, at, dets) {
  const hits = [];
  for (const { name, data } of unzip(zip)) {
    const file = clean(name, dets, 'a log whose name is a hit');
    String(data).split(/\r?\n/).forEach((line, i) => hits.push(...scanText(line, `${at}, ${file}, line ${i + 1}`, dets)));
  }
  return hits;
}

// ---------------------------------------------------------------------------------------------------
// The planted controls: every detector fires on what it hunts, stays quiet on what it doesn't, and no hit
// repeats what it found. Run before every clean run, so a quiet result counts.
// ---------------------------------------------------------------------------------------------------

/** Throws CantLook naming the control that failed; returns how many controls passed. */
export function prove(names) {
  if (!names.length) throw new CantLook('the private list is empty, so the names scan would look for nothing');
  const dets = detectors(names);
  const failed = [];
  const fires = (text, kind) => scanText(text, 'a planted text', dets).some((h) => h.kind === kind);
  const kinds = Object.fromEntries(dets.map((d) => [d.kind, d.kind]));
  const [NAME, EMAIL_KIND, HOME_KIND] = dets.map((d) => d.kind);
  names.forEach((name, i) => fires(`x ${name} x`, NAME) || failed.push(`name ${i + 1} on the private list doesn't fire on itself`));
  for (const quiet of ['Robert Braun', 'swinoy', 'github.com/swinoy/xp', 'xp@swinoy', 'mattpocock/skills', 'obra/superpowers', 'Claude']) {
    if (fires(quiet, NAME)) failed.push('the private list fires on a public name: take that name off the list');
  }
  for (const loud of ['mail jdoe@private-mail.io', 'Author: J <jdoe@corp.internal.net>']) fires(loud, EMAIL_KIND) || failed.push('the address detector stays quiet on a planted address');
  for (const quiet of ['28689242+swinoy@users.noreply.github.com', 'Co-Authored-By: Claude <noreply@anthropic.com>', 'demo@example.com', 'git clone git@github.com:swinoy/xp', 'npm i -g @anthropic-ai/claude-code@2.1.332', 'uses: actions/checkout@v7', 'xp@swinoy', 'git clone https://someone:s3cr3t-token@github.com/demo/todo.git']) {
    if (fires(quiet, EMAIL_KIND)) failed.push('the address detector fires on a public address');
  }
  for (const loud of ['C:\\Users\\jdoe\\x', 'C:/Users/jdoe/x', '/home/jdoe/x', 'cd /Users/jdoe/x', '/mnt/c/Users/jdoe/x', '"C:\\\\Users\\\\jdoe\\\\x"']) fires(loud, HOME_KIND) || failed.push('the home-folder detector stays quiet on a planted path');
  for (const quiet of ['/home/runner/work/xp/xp', '~/.claude/xp', 'C:\\Users\\<you>\\x', '/home/$USER/x', 'C:\\Users\\%USERNAME%\\x', 'cd /home/someone/project', 'src/home/index.ts']) {
    if (fires(quiet, HOME_KIND)) failed.push('the home-folder detector fires on a path that names nobody');
  }
  const commit = { sha: 'a'.repeat(40), authorEmail: 'jdoe@private-mail.io', committerEmail: 'noreply@github.com', names: 'J\nGitHub', message: `Fix it for ${names[0]}`, paths: ['docs/a.md'], added: [{ file: 'docs/a.md', text: 'see /home/jdoe/notes' }, { file: OWN_FILES[0], text: 'cd /home/jdoe/planted' }] };
  const kindsIn = scanCommit(commit, dets).map((h) => h.kind);
  if (!kindsIn.includes(AUTHOR_ADDRESS)) failed.push("a commit's author that isn't noreply went unseen");
  if (kindsIn.includes("its committer's address isn't a GitHub noreply one")) failed.push("GitHub's own committer address was taken for a stranger's");
  if (!kindsIn.includes(NAME) || kindsIn.filter((k) => k === HOME_KIND).length !== 1) failed.push("a commit's message or added line went unseen, or the detector's own file wasn't left out");
  const kept = commitHits(commit, dets, '', new Set([commit.sha]));
  if (!kept.passed || kept.hits.some((h) => h.kind === AUTHOR_ADDRESS) || !kept.hits.some((h) => h.kind === NAME) || !kept.hits.some((h) => h.kind === HOME_KIND)) failed.push("an accepted commit's author's address was counted, or something else in it was passed over");
  if (commitHits(commit, dets, '', new Set(['b'.repeat(40)])).passed) failed.push("a commit not on the accepted list had its author's address passed over");
  const zip = zipOf({ 'check/1_Run tests.txt': `ok\nwrote /home/jdoe/x\n${names[0]} was here\n` });
  const logged = scanLogs(zip, 'run 1', dets);
  const onLine = (n, kind) => logged.some((h) => h.place.endsWith(`, line ${n}`) && h.kind === kind);
  if (!onLine(2, HOME_KIND) || !onLine(3, NAME) || logged.some((h) => h.place.endsWith(', line 1'))) failed.push("a run's logs went unread, or a hit there wasn't named by its line");
  const printed = [...scanCommit(commit, dets), ...logged, ...scanText(`x ${names.join(' ')} jdoe@private-mail.io /home/jdoe x`, 'a planted text', dets)].map((h) => hitLine('a/b', h)).join('\n');
  if ([...names, 'jdoe'].some((s) => printed.toLowerCase().includes(s.toLowerCase()))) failed.push('a hit repeats what it found');
  if (failed.length) throw new CantLook(`a planted control failed, so a clean result would prove nothing: ${[...new Set(failed)].join('; ')}`);
  return Object.keys(kinds).length;
}

// ---------------------------------------------------------------------------------------------------
// Reading GitHub, through gh: every call a read
// ---------------------------------------------------------------------------------------------------

/** The real gh: `gh(args)` answers `{ ok, out, err }`, `out` a Buffer when `binary`. */
export function realGh(args, { binary = false } = {}) {
  const r = spawnSync('gh', args, { encoding: binary ? 'buffer' : 'utf8', maxBuffer: 1 << 30, windowsHide: true });
  if (r.error) throw new CantLook(`gh couldn't be run: ${r.error.message}`);
  return { ok: r.status === 0, out: r.stdout, err: String(r.stderr ?? '').trim() };
}

/** A JSON answer from `gh api`, or CantLook naming the read. */
function api(gh, path, what) {
  const r = gh(['api', path]);
  if (!r.ok) throw new CantLook(`${what}: gh api ${path} failed: ${r.err.split('\n')[0]}`);
  return JSON.parse(r.out);
}

/** Every item of a paginated REST list (`key` names the list inside each page, where it isn't the page itself). */
function apiList(gh, path, what, key = null) {
  const r = gh(['api', '--paginate', '--slurp', path]);
  if (!r.ok) throw new CantLook(`${what}: gh api ${path} failed: ${r.err.split('\n')[0]}`);
  return JSON.parse(r.out).flatMap((page) => (key ? page[key] : page) ?? []);
}

/** Every node of a paginated GraphQL connection at `path` (`['repository', 'issues']`). */
function graphql(gh, query, vars, path, what) {
  const args = ['api', 'graphql', '--paginate', '--slurp', '-f', `query=${query}`];
  for (const [k, v] of Object.entries(vars)) args.push('-F', `${k}=${v}`);
  const r = gh(args);
  if (!r.ok) throw new CantLook(`${what}: the GraphQL read failed: ${r.err.split('\n')[0]}`);
  const pages = JSON.parse(r.out);
  return pages.flatMap((page) => {
    if (page.errors?.length) throw new CantLook(`${what}: GitHub answered with errors: ${page.errors.map((e) => e.type ?? e.message).join(', ')}`);
    return path.reduce((o, k) => o?.[k], page.data)?.nodes ?? [];
  });
}

const EDITS = 'userContentEdits(first: 100) { pageInfo { hasNextPage } nodes { diff } }';
const ISSUES = `query($owner: String!, $name: String!, $endCursor: String) { repository(owner: $owner, name: $name) {
  issues(first: 20, after: $endCursor) { pageInfo { hasNextPage endCursor } nodes {
    number title body ${EDITS}
    timelineItems(first: 100, itemTypes: [RENAMED_TITLE_EVENT]) { pageInfo { hasNextPage } nodes { ... on RenamedTitleEvent { previousTitle currentTitle } } }
    comments(first: 100) { pageInfo { hasNextPage } nodes { body ${EDITS} } } } } } }`;
const PR_EDITS = 'userContentEdits(first: 30) { pageInfo { hasNextPage } nodes { diff } }';
const PULL_FIELDS = `number title body headRefName baseRefName ${PR_EDITS}
    mergeCommit { oid } potentialMergeCommit { oid }
    timelineItems(first: 100, itemTypes: [RENAMED_TITLE_EVENT, HEAD_REF_FORCE_PUSHED_EVENT, BASE_REF_FORCE_PUSHED_EVENT]) { pageInfo { hasNextPage } nodes {
      ... on RenamedTitleEvent { previousTitle currentTitle }
      ... on HeadRefForcePushedEvent { beforeCommit { oid } afterCommit { oid } }
      ... on BaseRefForcePushedEvent { beforeCommit { oid } afterCommit { oid } } } }
    comments(first: 60) { pageInfo { hasNextPage } nodes { body ${PR_EDITS} } }
    reviews(first: 30) { pageInfo { hasNextPage } nodes { body ${PR_EDITS}
      comments(first: 50) { pageInfo { hasNextPage } nodes { body path ${PR_EDITS} } } } }`;
const PULLS = `query($owner: String!, $name: String!, $endCursor: String) { repository(owner: $owner, name: $name) {
  pullRequests(first: 10, after: $endCursor) { pageInfo { hasNextPage endCursor } nodes { ${PULL_FIELDS} } } } }`;
/** One pull request, with its commits, for `--pull`. */
const PULL = `query($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) {
  pullRequest(number: $number) { ${PULL_FIELDS}
    commits(first: 250) { pageInfo { hasNextPage } nodes { commit { oid } } } } } }`;

/** Throws CantLook where a nested list was longer than the read took, so nothing goes unread unseen. */
function whole(conn, what) {
  if (conn?.pageInfo?.hasNextPage) throw new CantLook(`${what} holds more than this check reads in one go: read the rest by hand, or widen the query`);
  return conn?.nodes ?? [];
}

/** The hits in a text and its edit history: the text, then every revision, by number. */
function scanEdited(node, at, dets, field = 'body') {
  const hits = scanText(node[field], `${at}`, dets);
  whole(node.userContentEdits, `the edit history of ${at}`).forEach((e, i) => hits.push(...scanText(e.diff, `${at}, revision ${i + 1} of its edit history`, dets)));
  return hits;
}

/** One pull request's words, as GraphQL answers PULL_FIELDS: `{ hits, shas, revisions }`, `shas` those its history names. */
export function scanPull(pr, dets) {
  const at = `pull request #${pr.number}`;
  const hits = [];
  const shas = [pr.mergeCommit?.oid, pr.potentialMergeCommit?.oid];
  let revisions = 0;
  const count = (node) => (revisions += whole(node.userContentEdits, 'an edit history').length);
  hits.push(...scanText(pr.title, `${at}, its title`, dets), ...scanText(`${pr.headRefName}\n${pr.baseRefName}`, `${at}, its branch names`, dets), ...scanEdited(pr, `${at}, its body`, dets));
  count(pr);
  whole(pr.timelineItems, `${at}'s timeline`).forEach((e, i) => {
    if ('previousTitle' in e) hits.push(...scanText(`${e.previousTitle ?? ''}\n${e.currentTitle ?? ''}`, `${at}, title change ${i + 1}`, dets));
    shas.push(e.beforeCommit?.oid, e.afterCommit?.oid);
  });
  whole(pr.comments, `${at}'s comments`).forEach((c, i) => {
    hits.push(...scanEdited(c, `${at}, comment ${i + 1}`, dets));
    count(c);
  });
  whole(pr.reviews, `${at}'s reviews`).forEach((r, i) => {
    hits.push(...scanEdited(r, `${at}, review ${i + 1}`, dets));
    count(r);
    whole(r.comments, `${at}, review ${i + 1}'s comments`).forEach((c, j) => {
      hits.push(...scanText(c.path, `${at}, review ${i + 1}, comment ${j + 1}, its file`, dets), ...scanEdited(c, `${at}, review ${i + 1}, comment ${j + 1}`, dets));
      count(c);
    });
  });
  return { hits, shas: shas.filter(Boolean), revisions };
}

/**
 * One pull request, as the author reads a fork's before merging it, since CI gives a fork no secrets and so
 * runs no names scan (D48): its words with every revision, and each of its commits as GitHub serves it.
 */
export function checkPull(repo, number, { names, gh = realGh, accepted = new Set() } = {}) {
  const dets = detectors(names);
  const [owner, name] = repo.split('/');
  const r = gh(['api', 'graphql', '-f', `query=${PULL}`, '-F', `owner=${owner}`, '-F', `name=${name}`, '-F', `number=${number}`]);
  if (!r.ok) throw new CantLook(`pull request #${number}: the GraphQL read failed: ${r.err.split('\n')[0]}`);
  const answer = JSON.parse(r.out);
  const pr = answer.data?.repository?.pullRequest;
  if (!pr) throw new CantLook(`pull request #${number}: GitHub answered with no pull request${answer.errors?.length ? `: ${answer.errors.map((e) => e.type ?? e.message).join(', ')}` : ''}`);
  const { hits, revisions } = scanPull(pr, dets);
  const commits = whole(pr.commits, `pull request #${number}'s commits`);
  let passed = 0;
  for (const { commit } of commits) {
    const one = commitHits(apiCommit(api(gh, `repos/${repo}/commits/${commit.oid}`, `commit ${commit.oid.slice(0, 7)}`)), dets, `on pull request #${number}`, accepted);
    hits.push(...one.hits);
    passed += one.passed ? 1 : 0;
  }
  return { hits, read: { commits: commits.length, revisions, accepted: passed } };
}

/** Issues and pull requests, with every comment, review and revision, and the SHAs their history names. */
export function scanConversations(gh, repo, dets) {
  const [owner, name] = repo.split('/');
  const hits = [];
  const shas = [];
  let revisions = 0;
  const count = (node) => (revisions += whole(node.userContentEdits, 'an edit history').length);
  const issues = graphql(gh, ISSUES, { owner, name }, ['repository', 'issues'], 'issues');
  for (const issue of issues) {
    const at = `issue #${issue.number}`;
    hits.push(...scanText(issue.title, `${at}, its title`, dets), ...scanEdited(issue, `${at}, its body`, dets));
    count(issue);
    whole(issue.timelineItems, `${at}'s timeline`).forEach((e, i) => hits.push(...scanText(`${e.previousTitle ?? ''}\n${e.currentTitle ?? ''}`, `${at}, title change ${i + 1}`, dets)));
    whole(issue.comments, `${at}'s comments`).forEach((c, i) => {
      hits.push(...scanEdited(c, `${at}, comment ${i + 1}`, dets));
      count(c);
    });
  }
  const pulls = graphql(gh, PULLS, { owner, name }, ['repository', 'pullRequests'], 'pull requests');
  for (const pr of pulls) {
    const one = scanPull(pr, dets);
    hits.push(...one.hits);
    shas.push(...one.shas);
    revisions += one.revisions;
  }
  for (const c of apiList(gh, `repos/${repo}/comments?per_page=100`, 'commit comments')) {
    hits.push(...scanText(c.body, `the comment on commit ${String(c.commit_id).slice(0, 7)}`, dets));
    shas.push(c.commit_id);
  }
  return { hits, shas: shas.filter(Boolean), read: { issues: issues.length, pulls: pulls.length, revisions } };
}

/** The workflow runs: titles, every attempt's logs, and the SHAs they name. */
export function scanRuns(gh, repo, dets) {
  const hits = [];
  const shas = [];
  let logs = 0;
  let gone = 0;
  const runs = apiList(gh, `repos/${repo}/actions/runs?per_page=100`, 'workflow runs', 'workflow_runs');
  for (const run of runs) {
    const at = `run ${run.id}`;
    hits.push(...scanText(`${run.name ?? ''}\n${run.display_title ?? ''}\n${run.head_branch ?? ''}`, `${at}, its title or branch`, dets));
    shas.push(run.head_sha);
    for (let attempt = 1; attempt <= (run.run_attempt ?? 1); attempt++) {
      const r = gh(['api', `repos/${repo}/actions/runs/${run.id}/attempts/${attempt}/logs`], { binary: true });
      if (!r.ok) {
        if (/HTTP 410|HTTP 404/.test(r.err)) {
          gone++;
          continue;
        }
        throw new CantLook(`${at}, attempt ${attempt}: its logs couldn't be read: ${r.err.split('\n')[0]}`);
      }
      logs++;
      const where = run.run_attempt > 1 ? `${at}, attempt ${attempt}` : at;
      hits.push(...scanLogs(r.out, where, dets));
      for (const { data } of unzip(r.out)) for (const line of String(data).split(/\r?\n/)) if (!/Download action repository/.test(line)) shas.push(...shasIn(line));
    }
  }
  for (const a of apiList(gh, `repos/${repo}/actions/artifacts?per_page=100`, 'artifacts', 'artifacts')) hits.push(...scanText(a.name, `artifact ${a.id}, its name`, dets));
  return { hits, shas, read: { runs: runs.length, logs, gone } };
}

/** The rest GitHub shows beside the code: the repo's own words, labels, milestones, releases. */
export function scanTheRest(gh, repo, dets) {
  const hits = [];
  const meta = api(gh, `repos/${repo}`, 'the repo');
  hits.push(...scanText(`${meta.description ?? ''}\n${meta.homepage ?? ''}\n${(meta.topics ?? []).join(' ')}`, "the repo's description, homepage or topics", dets));
  apiList(gh, `repos/${repo}/labels?per_page=100`, 'labels').forEach((l, i) => hits.push(...scanText(`${l.name}\n${l.description ?? ''}`, `label ${i + 1}`, dets)));
  apiList(gh, `repos/${repo}/milestones?state=all&per_page=100`, 'milestones').forEach((m) => hits.push(...scanText(`${m.title}\n${m.description ?? ''}`, `milestone ${m.number}`, dets)));
  const releases = apiList(gh, `repos/${repo}/releases?per_page=100`, 'releases');
  for (const r of releases) {
    hits.push(...scanText(`${r.name ?? ''}\n${r.tag_name ?? ''}\n${r.body ?? ''}`, `release ${r.id}`, dets));
    (r.assets ?? []).forEach((a, i) => hits.push(...scanText(a.name, `release ${r.id}, asset ${i + 1}, its name`, dets)));
  }
  return { hits, meta, read: { releases: releases.length } };
}

/** SHAs the repo's activity and events name: before and after every push, force push and branch deletion. */
export function activityShas(gh, repo) {
  const shas = [];
  for (const a of apiList(gh, `repos/${repo}/activity?per_page=100`, 'the activity')) shas.push(a.before, a.after);
  for (const e of apiList(gh, `repos/${repo}/events?per_page=100`, 'the events')) shas.push(e.payload?.before, e.payload?.head, ...(e.payload?.commits ?? []).map((c) => c.sha));
  return shas.filter((s) => /^[0-9a-f]{40}$/.test(s ?? '') && !/^0+$/.test(s));
}

// ---------------------------------------------------------------------------------------------------
// One repo
// ---------------------------------------------------------------------------------------------------

const git = (args) => spawnSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 30, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });

/**
 * Checks one repo; returns `{ hits, read }`. `cloneUrl` is where its refs are fetched from (GitHub by
 * default), `extra` the SHAs a list names, `accepted` the commits the author accepted (D54), `gh` the
 * reader. Throws CantLook.
 */
export function checkRepo(repo, { names, gh = realGh, cloneUrl = `https://github.com/${repo}.git`, wikiUrl = `https://github.com/${repo}.wiki.git`, extra = [], accepted = new Set(), scratch } = {}) {
  const dets = detectors(names);
  const hits = [];
  const read = { accepted: 0 };
  const scan = (commit, where) => {
    const one = commitHits(commit, dets, where, accepted);
    hits.push(...one.hits);
    read.accepted += one.passed ? 1 : 0;
  };
  const dir = scratch ?? mkdtempSync(join(tmpdir(), 'xp-public-check-'));
  try {
    // Every ref and every commit on one: a mirror fetches heads, tags and GitHub's pull request refs.
    const mirror = join(dir, 'mirror.git');
    const cloned = git(['clone', '--quiet', '--mirror', cloneUrl, mirror]);
    if (cloned.status !== 0) throw new CantLook(`${repo}: its refs couldn't be fetched: ${cloned.stderr.trim().split('\n')[0]}`);
    const refs = git(['-C', mirror, 'for-each-ref', '--format=%(refname)']).stdout.split('\n').filter(Boolean);
    refs.forEach((ref, i) => hits.push(...scanText(ref, `ref ${i + 1} of ${refs.length}, its name`, dets)));
    const commits = mirrorCommits(mirror);
    for (const c of commits) scan(c);
    read.refs = refs.length;
    read.commits = commits.length;

    const conversations = scanConversations(gh, repo, dets);
    const runs = scanRuns(gh, repo, dets);
    const rest = scanTheRest(gh, repo, dets);
    hits.push(...conversations.hits, ...runs.hits, ...rest.hits);
    Object.assign(read, conversations.read, runs.read, rest.read);

    // Commits on no ref that GitHub may still serve by their SHA: each one it serves is read like any other.
    const known = new Set(commits.map((c) => c.sha));
    const candidates = new Map();
    const note = (sha, from) => sha && /^[0-9a-f]{40}$/.test(sha) && !known.has(sha) && !candidates.has(sha) && candidates.set(sha, from);
    accepted.forEach((sha) => note(sha, 'the accepted list'));
    extra.forEach((sha) => note(sha, 'the list given'));
    conversations.shas.forEach((sha) => note(sha, "a pull request's history"));
    runs.shas.forEach((sha) => note(sha, "a run's logs"));
    activityShas(gh, repo).forEach((sha) => note(sha, "the repo's activity"));
    let served = 0;
    for (const [sha, from] of candidates) {
      const r = gh(['api', `repos/${repo}/commits/${sha}`]);
      if (!r.ok) {
        if (/HTTP 404|HTTP 422/.test(r.err)) continue; // gone, or never this repo's
        throw new CantLook(`commit ${sha.slice(0, 7)}: GitHub couldn't say whether it serves it: ${r.err.split('\n')[0]}`);
      }
      served++;
      scan(apiCommit(JSON.parse(r.out)), `on no ref, served by its SHA; found in ${from}`);
    }
    read.offRef = candidates.size;
    read.served = served;

    // The wiki, where there is one, read as a repo of its own.
    const wiki = join(dir, 'wiki.git');
    if (git(['clone', '--quiet', '--mirror', wikiUrl, wiki]).status === 0) {
      const pages = mirrorCommits(wiki);
      for (const c of pages) scan(c, 'in the wiki');
      read.wiki = pages.length;
    } else {
      read.wiki = null;
    }
    return { hits, read };
  } finally {
    if (!scratch) rmSync(dir, { recursive: true, force: true });
  }
}

/** What was read, in one line. */
export function readLine(read) {
  const n = (k, word, plural = `${word}s`) => `${read[k] ?? 0} ${read[k] === 1 ? word : plural}`;
  return [
    `${n('commits', 'commit')} on ${n('refs', 'ref')}`,
    `${n('offRef', 'commit')} off every ref looked up, ${read.served ?? 0} still served`,
    `${n('issues', 'issue')}, ${n('pulls', 'pull request')}, ${n('revisions', 'earlier revision')}`,
    `${n('runs', 'run')}, ${n('logs', 'log')} read${read.gone ? `, ${read.gone} gone` : ''}`,
    n('releases', 'release'),
    read.wiki === null ? 'no wiki' : `a wiki of ${n('wiki', 'commit')}`,
  ].join(' · ');
}

/** The last line for a repo or a pull request: its hits or clean, and the accepted commits passed over. */
export function verdict(hits, read) {
  const n = read.accepted ?? 0;
  const kept = n ? ` · ${n} accepted commit${n === 1 ? '' : 's'} (D54), ${n === 1 ? 'its' : 'their'} author's address passed over` : '';
  return `${hits.length ? `${hits.length} hit${hits.length === 1 ? '' : 's'}` : 'clean'}${kept}`;
}

function main(argv) {
  const repos = [];
  let extra = [];
  let pull = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--shas') {
      const file = argv[++i];
      if (!file) return fail('--shas needs a file');
      extra = shasIn(readFileSync(file, 'utf8'));
    } else if (argv[i] === '--pull') {
      pull = Number(argv[++i]);
      if (!Number.isInteger(pull) || pull < 1) return fail('--pull needs a pull request number');
    } else if (/^[\w.-]+\/[\w.-]+$/.test(argv[i])) repos.push(argv[i]);
    else return fail(`\`${argv[i].slice(0, 60)}\` is neither --shas, --pull nor a repo as owner/name`);
  }
  if (pull && repos.length > 1) return fail('--pull reads one pull request, in one repo');
  const { source, names } = loadNames();
  if (!source) return fail('no private list (~/.claude/xp/scrub-names.txt, or XP_SCRUB_NAMES), so the names scan cannot look');
  let failed = false;
  try {
    const controls = prove(names);
    console.log(`controls: all ${controls} detectors fired on their planted controls, stayed quiet on the near misses, and no hit repeated what it found`);
    let accepted;
    try {
      accepted = readAccepted(readFileSync(ACCEPTED, 'utf8'));
    } catch (err) {
      throw err instanceof CantLook ? err : new CantLook(`the accepted list, scripts/public-check-accepted.txt, couldn't be read (${err.code ?? 'an error'})`);
    }
    if (pull) {
      const repo = repos[0] ?? DEFAULT_REPOS[0];
      const { hits, read } = checkPull(repo, pull, { names, accepted });
      console.log(`${repo} · pull request #${pull} · read ${read.commits} commit${read.commits === 1 ? '' : 's'} and ${read.revisions} earlier revision${read.revisions === 1 ? '' : 's'}`);
      for (const hit of hits) console.log(`  ${hitLine(repo, hit)}`);
      console.log(`${repo} · pull request #${pull} · ${verdict(hits, read)}`);
      return hits.length ? 1 : 0;
    }
    for (const repo of repos.length ? repos : DEFAULT_REPOS) {
      const { hits, read } = checkRepo(repo, { names, extra, accepted });
      console.log(`${repo} · read ${readLine(read)}`);
      for (const hit of hits) console.log(`  ${hitLine(repo, hit)}`);
      console.log(`${repo} · ${verdict(hits, read)}`);
      failed ||= hits.length > 0;
    }
  } catch (err) {
    if (err instanceof CantLook) return fail(err.message);
    throw err;
  }
  return failed ? 1 : 0;
}

function fail(message) {
  process.stderr.write(`public-check: ${message}\n`);
  return 2;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) process.exitCode = main(process.argv.slice(2));
