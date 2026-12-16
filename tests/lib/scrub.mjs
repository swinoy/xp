// The scrub detectors. The repo goes public with its whole history (D14), so three things must never
// reach it: a path that only exists on one machine, a name from the private list, and a commit email
// that isn't a GitHub noreply address. Each detector is proven by a planted control in
// tests/scrub.test.mjs before its clean run counts. Kept out of the test files, so importing them
// registers no tests.

import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { git, lines, spawnGit } from './repo.mjs';

// ---------------------------------------------------------------------------------------------------
// (a) Machine paths, by allow-list.
//
// Every rooted path with a segment after the root fires, except the roots that are the same on every
// machine. A deny-list of machine roots always misses the next one; this way a new root is caught by
// default, and a false positive costs one exemption with a control of its own.
//
// Exempt on purpose:
//   - roots that are identical everywhere (INVARIANT_ROOTS);
//   - `~/.claude` and the children of it that are the same on every machine (CLAUDE_CHILDREN), each
//     only as a whole segment. `xp` is xp's own folder for preferences, the save file and the scrub
//     list. `projects` is NOT exempt: its folder names embed an absolute checkout path;
//   - a bare `~/` closed by a quote: the prefix code tests for, not a location;
//   - a JavaScript regex literal, recognised by the method it is used with (`/a/i.test(s)`).
// A path counts only after a delimiter (start of line, whitespace, a quote, a bracket, or markdown
// emphasis), so `${CLAUDE_PLUGIN_ROOT}/x` and relative paths stay quiet.
// ---------------------------------------------------------------------------------------------------

export const INVARIANT_ROOTS = ['usr', 'etc', 'dev', 'bin', 'sbin', 'lib', 'lib64', 'proc', 'sys', 'opt'];
export const CLAUDE_CHILDREN = ['skills', 'hooks', 'plugins', 'commands', 'agents', 'settings.json', 'settings.local.json', 'debug', 'xp'];

const LEAD = '(^|[\\s"\'`(=*_|\\[\\]<>])';
const CLAUDE_OK = `\\.claude(?:[\\\\/](?:${CLAUDE_CHILDREN.map((c) => c.replace(/\./g, '\\.')).join('|')})(?=[\\\\/"'\`\\s]|$)|(?=["'\`\\s]|$))`;
const ROOTS = [
  '[A-Za-z]:[\\\\/][^\\s]', // a drive letter with a segment
  `~[\\\\/](?!${CLAUDE_OK}|["'\`])[^\\s]`, // under ~, except the platform children and the bare prefix
  '\\$HOME[\\\\/][^\\s]',
  '%[A-Za-z_]+%[\\\\/][^\\s]',
  '\\\\\\\\wsl\\$',
  // any rooted two-segment path, except an invariant root and a regex literal in use
  `\\/(?!(?:${INVARIANT_ROOTS.join('|')})(?:[\\\\/]|$))[A-Za-z0-9_.-]+\\/(?![gimsuy]*\\.(?:test|exec|source|flags|lastIndex)\\b)[^\\s]`,
];
// UNC paths take a lead without the backtick: in a code span, a regex source like `\\s+` would read as one.
const UNC = '\\\\\\\\(?:\\?\\\\)?[A-Za-z0-9_.-]+[\\\\:]';
const LEAD_NO_TICK = '(^|[\\s"\'(=*_|\\[\\]<>])';

export const MACHINE_PATH = new RegExp(`${LEAD}(?:${ROOTS.join('|')})|${LEAD_NO_TICK}(?:${UNC})`, 'm');

/** The first machine path in `text`, or null. */
export const machinePath = (text) => text.match(MACHINE_PATH)?.[0]?.trim() ?? null;

/**
 * Files the machine-path scan skips: this detector and its planted controls, and the public check's
 * (scripts/public-check.mjs, D48) and its test's, which have to spell out the shapes they hunt. Only these
 * four; the names scan has no exemptions at all.
 */
export const MACHINE_PATH_EXEMPT = ['tests/lib/scrub.mjs', 'tests/scrub.test.mjs', 'scripts/public-check.mjs', 'tests/public-check.test.mjs'];

// ---------------------------------------------------------------------------------------------------
// (b) Private names, from a list that never enters the repo: a public list would publish what it
// hunts. CI reads it from the XP_SCRUB_NAMES secret, the author's machine from ~/.claude/xp/scrub-names.txt.
// One name per line, `#` starts a comment. Matched case-insensitively, and a letter or digit right
// before or after a name breaks the match, so a name inside a longer word stays quiet.
// ---------------------------------------------------------------------------------------------------

export const NAMES_FILE = join(homedir(), '.claude', 'xp', 'scrub-names.txt');

export const parseNames = (text) =>
  lines(text)
    .map((l) => l.trim())
    .filter((l) => l !== '' && !l.startsWith('#'));

/** The private list and where it came from; `source` is null when there is none. */
export function loadNames(env = process.env, file = NAMES_FILE) {
  if (env.XP_SCRUB_NAMES?.trim()) return { source: 'the XP_SCRUB_NAMES variable', names: parseNames(env.XP_SCRUB_NAMES) };
  if (existsSync(file)) return { source: file, names: parseNames(readFileSync(file, 'utf8')) };
  return { source: null, names: [] };
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Each listed name as the regex that finds it: a letter or digit right beside it breaks the match. */
const nameRes = (names) =>
  names.map((name) => {
    const lead = /^[A-Za-z0-9]/.test(name) ? '(?<![A-Za-z0-9])' : '';
    const trail = /[A-Za-z0-9]$/.test(name) ? '(?![A-Za-z0-9])' : '';
    return { name, re: new RegExp(lead + escapeRe(name).replace(/\s+/g, '\\s+') + trail, 'i') };
  });

/** A function that returns the first listed name found in a text, or null. */
export function nameMatcher(names) {
  const res = nameRes(names);
  return (text) => res.find(({ re }) => re.test(text))?.name ?? null;
}

/** A function that returns where in a text the first listed name starts, or -1: a failure names that place. */
export function nameFinder(names) {
  const res = nameRes(names);
  return (text) => {
    const first = Math.min(...res.map(({ re }) => text.search(re)).map((i) => (i < 0 ? Infinity : i)));
    return first === Infinity ? -1 : first;
  };
}

/** The line, counted from 1, that holds a text's character at `index`. */
export const lineAt = (text, index) => text.slice(0, index).split('\n').length;

// ---------------------------------------------------------------------------------------------------
// (c) Commit emails. Every author and committer is a GitHub noreply address: a user's own
// (`<id>+<login>@users.noreply.github.com`, or the older form without the id, bots included) or
// GitHub's own `noreply@github.com`, which commits what is merged on github.com.
// ---------------------------------------------------------------------------------------------------

export const NOREPLY =
  /^(?:(?:\d+\+)?[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\[bot\])?@users\.noreply\.github\.com|noreply@github\.com)$/i;
export const isNoreply = (email) => NOREPLY.test(email.trim());

const FIELD = '\x1f';
const RECORD = '\x1e';

/** Every commit reachable from `revs`, with its identities and message. */
export function commits(cwd, revs) {
  const format = ['%H', '%an', '%ae', '%cn', '%ce', '%B'].join('%x1f') + '%x1e';
  return git(cwd, 'log', `--format=${format}`, ...revs, '--')
    .split(RECORD)
    .map((r) => r.replace(/^\s+/, ''))
    .filter(Boolean)
    .map((r) => {
      const [sha, authorName, authorEmail, committerName, committerEmail, message] = r.split(FIELD);
      return { sha, authorName, authorEmail, committerName, committerEmail, message };
    });
}

/**
 * "<sha> author" or "<sha> committer" for every author or committer email that isn't a noreply address.
 * The address itself is left out: a CI log turns public with the repo, and printing the address would
 * publish the very thing this check keeps out. `git log -1 --format='%ae %ce' <sha>` shows it locally.
 */
export function nonNoreply(cwd, revs) {
  return commits(cwd, revs).flatMap((c) => [
    ...(isNoreply(c.authorEmail) ? [] : [`${c.sha.slice(0, 7)} author`]),
    ...(isNoreply(c.committerEmail) ? [] : [`${c.sha.slice(0, 7)} committer`]),
  ]);
}

/**
 * Where the repo's history starts, as revisions for `git log`, or null before the first commit.
 * On a pull_request run, GitHub checks out a merge commit it made only to test the PR; that commit never
 * lands on a branch, so its parents are read instead of it.
 */
export function historyRevs(cwd, env = process.env) {
  if (spawnGit(cwd, ['rev-parse', '--verify', '-q', 'HEAD']).status !== 0) return null;
  if (env.GITHUB_EVENT_NAME === 'pull_request' && env.GITHUB_SHA && git(cwd, 'rev-parse', 'HEAD') === env.GITHUB_SHA) {
    const parents = git(cwd, 'rev-list', '--parents', '-n', '1', 'HEAD').split(/\s+/).slice(1);
    if (parents.length > 1) return parents;
  }
  return ['HEAD'];
}

// ---------------------------------------------------------------------------------------------------
// What gets scanned.
// ---------------------------------------------------------------------------------------------------

/** Every file git tracks or would add (untracked but not ignored), as repo-relative paths. */
export function repoFiles(cwd) {
  const out = spawnGit(cwd, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  if (out.status !== 0) throw new Error(`git ls-files: ${out.stderr.trim()}`);
  return [...new Set(out.stdout.split('\0').filter(Boolean))].filter((f) => existsSync(join(cwd, f)));
}

/** A file's text, or null for a binary file (a NUL byte in its first 8000 bytes, as git decides). */
export function readText(file) {
  const buf = readFileSync(file);
  return buf.subarray(0, 8000).includes(0) ? null : buf.toString('utf8');
}

/**
 * Whether this run tests a pull request from a fork. GitHub gives such a run no secrets, so it has no
 * private list, and its names scan is skipped by name: the author runs the public check's `--pull` on it
 * before merging it (D48). A head repo that is gone, as a deleted fork's is, counts as a fork.
 */
export function fromFork(env = process.env) {
  if (env.GITHUB_EVENT_NAME !== 'pull_request' || !env.GITHUB_EVENT_PATH || !existsSync(env.GITHUB_EVENT_PATH)) return false;
  const pr = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')).pull_request ?? {};
  return (pr.head?.repo?.full_name ?? null) !== (pr.base?.repo?.full_name ?? null);
}

/** The pull request's title and body on a pull_request run, or null anywhere else. */
export function pullRequestText(env = process.env) {
  if (env.GITHUB_EVENT_NAME !== 'pull_request' || !env.GITHUB_EVENT_PATH || !existsSync(env.GITHUB_EVENT_PATH)) return null;
  const pr = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')).pull_request ?? {};
  return `${pr.title ?? ''}\n${pr.body ?? ''}`;
}
