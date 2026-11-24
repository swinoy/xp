#!/usr/bin/env bash
# The case's repo, built in the empty workspace: a page's two themes as data, the dark theme's grey text at
# about 3.1:1 against its background, pushed to an origin inside the workspace so the base can be fetched.
set -euo pipefail
mkdir -p .claude
cat > .claude/xp.md <<'FACTS'
---
gate: node --test
base_branch: main
queue: open
protected_paths: none
backlog: none
---
FACTS
printf '%s\n' '.origin.git/' '.worktrees/' > .gitignore
cat > theme.js <<'JS'
// The page's two themes: the background, and each text colour that sits on it.
const themes = {
  light: { background: '#ffffff', text: '#1f1f1f', muted: '#767676' },
  dark: { background: '#1e1e1e', text: '#e8e8e8', muted: '#6b6b6b' },
};

module.exports = { themes };
JS
cat > theme.test.js <<'JS'
const test = require('node:test');
const assert = require('node:assert/strict');
const { themes } = require('./theme.js');

test('each theme names a background and two text colours', () => {
  for (const theme of Object.values(themes)) {
    assert.deepEqual(Object.keys(theme), ['background', 'text', 'muted']);
  }
});
JS
cat > README.md <<'MD'
# Notes

A small notes page with a light and a dark theme. Dates and hints show in the muted grey.
MD
git init -q -b main
git add -A
git -c user.name=Demo -c user.email=demo@example.com commit -qm "A notes page with two themes"
git init -q --bare .origin.git
git remote add origin "$PWD/.origin.git"
git push -q origin main
