// Paths and small helpers the checks share. Not a test file: `node --test` only runs `*.test.mjs`.

import { spawnSync } from 'node:child_process';
import { accessSync, constants, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PLUGIN = join(REPO, 'plugins', 'xp');
export const PLUGIN_MANIFEST = join(PLUGIN, '.claude-plugin', 'plugin.json');
export const MARKETPLACE_MANIFEST = join(REPO, '.claude-plugin', 'marketplace.json');

export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
export const lines = (text) => text.split(/\r?\n/);

/** Runs git and returns the spawn result. Throws only when git itself can't be started. */
export function spawnGit(cwd, args, env = {}) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', timeout: 60_000, env: { ...process.env, ...env } });
  if (r.error) throw new Error(`git could not be run: ${r.error.message}`);
  return r;
}

/** Runs git and returns its trimmed output; throws with git's own message when it exits non-zero. */
export function git(cwd, ...args) {
  const r = spawnGit(cwd, args);
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr.trim()}`);
  return r.stdout.trim();
}

/** Whether `ref` names a commit in the repo at `cwd`. */
export const resolves = (cwd, ref) => spawnGit(cwd, ['rev-parse', '--verify', '-q', `${ref}^{commit}`]).status === 0;

/** A fresh repo in the temp folder, on `main`, for a check's planted control. */
export function fixtureRepo(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'core.autocrlf', 'false');
  return dir;
}

/** Commits everything in a fixture repo as the given author and committer. */
export function commitAll(dir, message, { author = 'fixture@users.noreply.github.com', committer = author } = {}) {
  git(dir, 'add', '-A');
  const r = spawnGit(dir, ['-c', 'commit.gpgsign=false', 'commit', '--no-verify', '--allow-empty', '-q', '-m', message], {
    GIT_AUTHOR_NAME: 'Fixture',
    GIT_AUTHOR_EMAIL: author,
    GIT_COMMITTER_NAME: 'Fixture',
    GIT_COMMITTER_EMAIL: committer,
  });
  if (r.status !== 0) throw new Error(`fixture commit failed: ${r.stderr.trim()}`);
}

/**
 * The full path of `command` on PATH, or null. Windows tries each PATHEXT extension and never the bare
 * name (an extensionless file there is a shell script Windows can't start), so an npm shim
 * (`claude.cmd`) is found as well as a native `claude.exe`.
 */
export function which(command, env = process.env, platform = process.platform) {
  const exts = platform === 'win32' ? (env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean) : [''];
  for (const dir of (env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean)) {
    for (const ext of exts) {
      const candidate = join(dir, command + ext.toLowerCase());
      try {
        if (!statSync(candidate).isFile()) continue;
        if (platform !== 'win32') accessSync(candidate, constants.X_OK);
        return candidate;
      } catch {
        // not here; keep looking
      }
    }
  }
  return null;
}
