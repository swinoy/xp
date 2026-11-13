// Both manifests pass Claude Code's own validator in strict mode, which rejects any key it doesn't know.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { REPO, which } from './lib/repo.mjs';

const NOT_ON_PATH =
  'claude is not on PATH, so the manifest validations cannot run. Install Claude Code ' +
  '(npm install -g @anthropic-ai/claude-code, or the native installer), then run node --test again.';

/** Runs `claude plugin validate <target> --strict` and returns the spawn result. */
function validate(claude, target) {
  // An npm shim on Windows (claude.cmd) only starts through the shell; the arguments are fixed strings.
  const shim = /\.(cmd|bat)$/i.test(claude);
  const r = spawnSync(shim ? `"${claude}"` : claude, ['plugin', 'validate', target, '--strict'], {
    cwd: REPO,
    encoding: 'utf8',
    timeout: 120_000,
    shell: shim,
  });
  if (r.error) throw new Error(`claude could not be run: ${r.error.message}`);
  return r;
}

describe('claude plugin validate --strict', () => {
  const claude = which('claude');
  const scratch = mkdtempSync(join(tmpdir(), 'xp-validate-'));
  after(() => rmSync(scratch, { recursive: true, force: true }));

  it('CONTROL: a missing command is reported as missing', () => {
    assert.equal(which('xp-no-such-command-on-any-path'), null);
  });

  it('CONTROL: strict mode rejects a planted unknown manifest key', () => {
    assert.ok(claude, NOT_ON_PATH);
    mkdirSync(join(scratch, '.claude-plugin'), { recursive: true });
    writeFileSync(
      join(scratch, '.claude-plugin', 'plugin.json'),
      `${JSON.stringify({ name: 'planted', version: '0.0.1', notAManifestKey: true })}\n`,
    );
    const r = validate(claude, scratch);
    assert.notEqual(r.status, 0, `strict validation accepted an unknown key, so a pass below would prove nothing:\n${r.stdout}${r.stderr}`);
  });

  for (const target of ['.', './plugins/xp']) {
    it(`passes for ${target}`, () => {
      assert.ok(claude, NOT_ON_PATH);
      const r = validate(claude, target);
      assert.equal(r.status, 0, `claude plugin validate ${target} --strict exited ${r.status}:\n${r.stdout}${r.stderr}`);
    });
  }
});
