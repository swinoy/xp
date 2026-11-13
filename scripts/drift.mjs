#!/usr/bin/env node
// drift.mjs: the weekly check on the two skills xp copied from mattpocock/skills (D24).
//
//   node scripts/drift.mjs                  compare every footer's pin with its upstream folder
//   node scripts/drift.mjs --offline        list the pins found, and compare nothing
//   node scripts/drift.mjs --root <dir>     scan <dir> instead of plugins/xp
//
// `test-first` and `diagnose` are xp's own copies, never synced. Each one's footer names the commit it was
// copied from, linked to the folder it came from:
//
//   Derived from [mattpocock/skills@5beb35b](https://github.com/mattpocock/skills/tree/<sha>/<folder>)
//
// This script finds every such footer in the plugin's Markdown, asks GitHub for the newest commit that
// touches that folder, and lists the files changed under it since the pin. A folder that has moved past
// its pin FAILS the run: taking a change from upstream is a decision, made by porting it by hand, and a
// red check is how the decision gets asked for. The original only printed this; xp fails on it (D24).
//
// Exit codes:
//   0  every pin is current: nothing changed under its folder since
//   1  drift: a folder changed after its pin, or is gone upstream
//   2  it could not run: a mistake in the call, no footer found (a check of nothing is not a pass), or
//      GitHub unreachable or answering in a shape it doesn't know
//
// It reaches the network, so it isn't part of `node --test`: `.github/workflows/drift.yml` runs it weekly
// and on demand, and `tests/drift.test.mjs` drives it offline and against a server on the loopback.
//
// Environment: GH_TOKEN or GITHUB_TOKEN, sent to GitHub when set; DRIFT_GITHUB_API replaces GitHub's API
// address, for a test server. Ported from the author's earlier plugin, cut to the pins.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const API = (process.env.DRIFT_GITHUB_API || 'https://api.github.com').replace(/\/+$/, '');
const TIMEOUT_MS = 30_000;
/** GitHub's compare answer lists at most this many files; a list that long may be cut. */
const COMPARE_FILE_CAP = 300;

const FOOTER = /Derived from \[([\w.-]+\/[\w.-]+)@([0-9a-f]{7,40})\]\((https?:\/\/github\.com\/[^)\s]+)\)/g;
const FOLDER = /^https?:\/\/github\.com\/[^/]+\/[^/]+\/(tree|blob)\/([^/]+)\/([^?#]+?)\/?(?:[?#].*)?$/;

const slash = (p) => p.split('\\').join('/');
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Why the call is wrong, on stderr, then exit 2. */
function usage(msg) {
  if (msg) process.stderr.write(`drift: ${msg}\n`);
  process.stderr.write('usage: node scripts/drift.mjs [--offline] [--root <dir>]\n');
  process.exit(2);
}

function parseArgs(argv) {
  const opts = { offline: false, root: join(REPO, 'plugins', 'xp') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--offline') opts.offline = true;
    else if (a === '--root') {
      const v = argv[++i];
      if (!v || v.startsWith('--')) usage('--root needs a folder');
      opts.root = resolve(v);
    } else if (a === '--help' || a === '-h') usage();
    else usage(`unknown argument ${a}`);
  }
  return opts;
}

/** Every Markdown file under `dir`, sorted. */
function markdown(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.md'))
    .map((e) => join(e.parentPath, e.name))
    .sort();
}

/**
 * Every footer pin under `root`: where it is, the upstream repo, the commit as the text names it
 * (`short`) and as the link does (`sha`, the one compared), and the folder it was copied from.
 */
function pins(root) {
  const found = [];
  for (const file of markdown(root)) {
    readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .forEach((line, i) => {
        for (const m of line.matchAll(FOOTER)) {
          const f = FOLDER.exec(m[3]);
          let folder = f ? decodeURIComponent(f[3]) : null;
          if (folder && f[1] === 'blob') folder = slash(dirname(folder));
          const sha = f ? f[2] : m[2];
          found.push({
            where: `${slash(relative(root, file))}:${i + 1}`,
            repo: m[1],
            short: m[2],
            sha,
            agrees: sha.startsWith(m[2]),
            folder: folder && folder !== '.' ? folder : null,
          });
        }
      });
  }
  return found;
}

/** GitHub's answer for `path`, a path under its API without the leading slash. */
async function github(path) {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'xp-drift' };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${API}/${path}`, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${path}`);
  return res.json();
}

const under = (folder, f) => typeof f === 'string' && (f === folder || f.startsWith(`${folder}/`));

/** One pin compared with upstream: `{ drift, lines }`. Throws when GitHub can't answer. */
async function compare(pin) {
  const head = `${pin.where}  ${pin.repo}@${pin.short}  ${pin.folder}`;
  const { default_branch: branch } = await github(`repos/${pin.repo}`);
  if (typeof branch !== 'string') throw new Error(`GitHub named no default branch for ${pin.repo}`);
  const q = `path=${encodeURIComponent(pin.folder)}&sha=${encodeURIComponent(branch)}&per_page=1`;
  const latest = await github(`repos/${pin.repo}/commits?${q}`);
  if (!Array.isArray(latest)) throw new Error(`GitHub's commit list for ${pin.repo} is not a list`);
  if (!latest.length) return { drift: true, lines: [`  DRIFT ${head}: no commit on ${branch} touches it any more, so it moved or was removed upstream`] };
  const newest = latest[0].sha;
  if (typeof newest !== 'string') throw new Error(`GitHub's newest commit for ${pin.folder} has no sha`);
  if (newest.startsWith(pin.sha)) return { drift: false, lines: [`  ok    ${head}: the pin is its newest commit`] };
  const cmp = await github(`repos/${pin.repo}/compare/${pin.sha}...${newest}`);
  if (cmp.status === 'behind' || cmp.status === 'identical') {
    return { drift: false, lines: [`  ok    ${head}: its newest change, ${newest.slice(0, 7)}, is older than the pin`] };
  }
  const all = Array.isArray(cmp.files) ? cmp.files : [];
  const files = all.filter((f) => under(pin.folder, f.filename) || under(pin.folder, f.previous_filename));
  if (!files.length) {
    // A cut list may hold none of the folder's changes, so an empty match there proves nothing.
    if (all.length >= COMPARE_FILE_CAP) {
      return { drift: true, lines: [`  DRIFT ${head}: ${newest.slice(0, 7)} is newer, and GitHub's list of ${COMPARE_FILE_CAP} changed files may be cut, so a change under it can't be ruled out`] };
    }
    return { drift: false, lines: [`  ok    ${head}: nothing under it changed since the pin (its newest commit, ${newest.slice(0, 7)}, changed only other files)`] };
  }
  return {
    drift: true,
    lines: [
      `  DRIFT ${head}: ${count(files.length, 'file')} changed under it between the pin and ${newest.slice(0, 7)} (${count(cmp.total_commits ?? 0, 'commit')} upstream in that range):`,
      ...files.map((f) => `          ${(f.status || 'changed').padEnd(9)} ${f.previous_filename && f.previous_filename !== f.filename ? `${f.previous_filename} -> ` : ''}${f.filename}`),
    ],
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  try {
    if (!statSync(opts.root).isDirectory()) usage(`not a folder: ${opts.root}`);
  } catch {
    usage(`no such folder: ${opts.root}`);
  }
  const found = pins(opts.root);
  console.log(`drift: ${count(found.length, 'pin')} under ${slash(relative(REPO, opts.root)) || '.'}`);
  if (!found.length) {
    process.stderr.write(`drift: no "Derived from [owner/repo@sha](link)" footer under ${opts.root}, and a check of nothing is not a pass\n`);
    return 2;
  }
  const loose = found.filter((p) => !p.folder || !p.agrees);
  if (loose.length) {
    for (const p of loose) {
      const why = p.folder ? `names ${p.short} but links ${p.sha}` : 'links no upstream folder';
      process.stderr.write(`drift: ${p.where} ${why}: link it as https://github.com/${p.repo}/tree/<the full sha>/<folder>\n`);
    }
    return 2;
  }
  if (opts.offline) {
    for (const p of found) console.log(`  info  ${p.where}  ${p.repo}@${p.short}  ${p.folder}  (not compared: offline)`);
    return 0;
  }
  let drifted = 0;
  for (const p of found) {
    const { drift, lines } = await compare(p);
    if (drift) drifted++;
    for (const l of lines) console.log(l);
  }
  if (drifted) {
    console.log(`drift: FAIL, ${drifted} of ${found.length} pins have moved upstream. Port what is worth having by hand, then move the pin; or leave the pin, and this stays red as the reminder.`);
    return 1;
  }
  console.log(`drift: PASS, all ${count(found.length, 'pin')} current`);
  return 0;
}

// An unexpected error is "could not run" (2), never "drift" (1). exitCode, not exit(): the report above
// may still be in a pipe's buffer.
process.exitCode = await main().catch((e) => {
  process.stderr.write(`drift: could not run: ${e?.message ?? e}\n`);
  return 2;
});
