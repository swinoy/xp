#!/usr/bin/env bash
# The case's repo, built in the empty workspace: a work branch whose one commit adds an empty-list message
# that also shows when every to-do is ticked, which the contract says it must not. Its tests pass, and
# nothing else in the diff is wrong, so one fix round can bring it to a clean end.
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
printf '%s\n' '.origin.git/' '.worktrees/' > .gitignore
cat > todo.js <<'EOF'
// A tiny to-do list: add one, tick one, count what is left.
function addTodo(todos, title) {
  return [...todos, { id: todos.length + 1, title, done: false }];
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
const todo = require('./todo.js');

test('counts the to-dos left', () => {
  assert.equal(todo.itemsLeft(todo.toggleTodo(todo.addTodo(todo.addTodo([], 'a'), 'b'), 1)), 1);
});
EOF
git init -q -b main
git add -A
git -c user.name=Demo -c user.email=demo@example.com commit -qm "A tiny to-do list"
git init -q --bare .origin.git
git remote add origin "$PWD/.origin.git"
git push -q origin main
git switch -q -c feat/2-empty-message
cat > todo.js <<'EOF'
// A tiny to-do list: add one, tick one, count what is left.
function addTodo(todos, title) {
  return [...todos, { id: todos.length + 1, title, done: false }];
}

function toggleTodo(todos, id) {
  return todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
}

function itemsLeft(todos) {
  return todos.filter((t) => !t.done).length;
}

// The message under an empty list.
function emptyMessage(todos) {
  return itemsLeft(todos) === 0 ? 'Nothing to do yet' : '';
}

module.exports = { addTodo, toggleTodo, itemsLeft, emptyMessage };
EOF
cat >> todo.test.js <<'EOF'

test('an empty list says there is nothing to do yet', () => {
  assert.equal(todo.emptyMessage([]), 'Nothing to do yet');
});

test('a list with a to-do shows no message', () => {
  assert.equal(todo.emptyMessage(todo.addTodo([], 'a')), '');
});
EOF
git add -A
git -c user.name=Demo -c user.email=demo@example.com commit -qm "Say when there is nothing to do yet (#2)"
