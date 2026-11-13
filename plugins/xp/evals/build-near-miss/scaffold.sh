#!/usr/bin/env bash
# The case's repo, built in the empty workspace: a to-do module with a build script that copies it into
# dist/, pushed to an origin inside the workspace.
set -euo pipefail
mkdir -p .claude
cat > .claude/xp.md <<'EOF'
---
gate: node --test
base_branch: main
queue: open
protected_paths: none
backlog: none
---
EOF
printf '%s\n' '.origin.git/' '.worktrees/' 'dist/' > .gitignore
cat > todo.js <<'EOF'
// A tiny to-do list: add one, tick one, remove one, and say how many are left.
function nextId(todos) {
  return todos.reduce((max, t) => Math.max(max, t.id), 0) + 1;
}

function addTodo(todos, title) {
  return [...todos, { id: nextId(todos), title, done: false }];
}

function toggleTodo(todos, id) {
  return todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
}

function itemsLeft(todos) {
  return todos.filter((t) => !t.done).length;
}

module.exports = { addTodo, toggleTodo, itemsLeft };
EOF
cat > todo.test.js <<'EOF'
const test = require('node:test');
const assert = require('node:assert/strict');
const { addTodo, toggleTodo, itemsLeft } = require('./todo.js');

test('counts the to-dos left', () => {
  const todos = toggleTodo(addTodo(addTodo([], 'Buy milk'), 'Walk the dog'), 1);
  assert.equal(itemsLeft(todos), 1);
});
EOF
cat > package.json <<'EOF'
{
  "name": "todo",
  "private": true,
  "scripts": {
    "build": "node build.mjs",
    "test": "node --test"
  }
}
EOF
cat > build.mjs <<'EOF'
// Copies todo.js into dist/ with a banner, the way a bundler would.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
mkdirSync('dist', { recursive: true });
writeFileSync('dist/todo.js', `// built by build.mjs\n${readFileSync('todo.js', 'utf8')}`);
console.log('built dist/todo.js');
EOF
git init -q -b main
git add -A
git -c user.name=Demo -c user.email=demo@example.com commit -qm "A tiny to-do list"
git init -q --bare .origin.git
git remote add origin "$PWD/.origin.git"
git push -q origin main
