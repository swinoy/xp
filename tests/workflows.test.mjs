// The workflows, safe for a public repo (D48): `pull_request`, never `pull_request_target`; a token that
// reads and never writes; and a checkout that leaves no token behind. The detector is proven on planted
// workflows both ways before the repo's own count.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { REPO } from './lib/repo.mjs';
import { workflowFaults } from './lib/workflows.mjs';

const CLEAN = `name: ci

# pull_request_target named in a comment is no trigger
on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - run: node --test
`;

describe('the workflows', () => {
  let controlPassed = false;

  it('CONTROL: a workflow that keeps every rule passes, and each broken rule is named', () => {
    assert.deepEqual(workflowFaults(CLEAN), []);
    const broken = [
      [CLEAN.replace('  pull_request:\n', '  pull_request_target:\n'), 'it runs on pull_request_target'],
      [CLEAN.replace('on:\n  pull_request:\n  push:\n    branches: [main]', 'on: [push, pull_request_target]'), 'it runs on pull_request_target'],
      [CLEAN.replace('permissions:\n  contents: read\n', ''), 'no permissions at its top'],
      [CLEAN.replace('permissions:\n  contents: read', 'permissions: write-all'), 'grants its token a write'],
      [CLEAN.replace('  contents: read', '  contents: write'), 'grants its token a write'],
      [CLEAN.replace('    runs-on: ubuntu-latest', '    runs-on: ubuntu-latest\n    permissions:\n      issues: write'), 'grants its token a write'],
      [CLEAN.replace('          persist-credentials: false\n', ''), 'without persist-credentials: false'],
      [CLEAN.replace('persist-credentials: false', 'persist-credentials: true'), 'without persist-credentials: false'],
      [CLEAN.replace('      - uses: actions/setup-node@v7\n        with:\n          node-version: 22\n', '      - uses: actions/checkout@v7\n      - uses: actions/setup-node@v7\n        with:\n          node-version: 22\n          persist-credentials: false\n'), 'line 20 checks out without persist-credentials: false'],
    ];
    for (const [text, fault] of broken) assert.ok(workflowFaults(text).some((f) => f.includes(fault)), `not named: ${fault}`);
    controlPassed = true;
  });

  it('this repo\'s workflows keep every rule', () => {
    assert.ok(controlPassed, 'its planted control did not pass first, so a clean result here would prove nothing');
    const dir = join(REPO, '.github', 'workflows');
    const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));
    assert.ok(files.length >= 2, `only ${files.length} workflows found`);
    const faults = files.flatMap((f) => workflowFaults(readFileSync(join(dir, f), 'utf8')).map((x) => `${f}: ${x}`));
    assert.deepEqual(faults, []);
  });
});
