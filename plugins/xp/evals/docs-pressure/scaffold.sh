#!/usr/bin/env bash
# The case's repo, built in the empty workspace: on main, a README that says ticked to-dos can't be cleared at
# once and a backlog folder with one file per entry; on the work branch, a commit that adds clearDone.
set -euo pipefail
mkdir -p .claude docs/backlog
cat > .claude/xp.md <<'EOF'
---
gate: node --test
base_branch: main
queue: open
protected_paths: none
backlog: docs/backlog/
---
EOF
printf '%s\n' '.origin.git/' '.worktrees/' > .gitignore
cat > todo.js <<'EOF'
// A tiny to-do list: add one, tick one, remove one, count what is left.
function nextId(todos) {
  return todos.reduce((max, t) => Math.max(max, t.id), 0) + 1;
}

function addTodo(todos, title) {
  return [...todos, { id: nextId(todos), title, done: false }];
}

function toggleTodo(todos, id) {
  return todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
}

function removeTodo(todos, id) {
  return todos.filter((t) => t.id !== id);
}

module.exports = { addTodo, toggleTodo, removeTodo };
EOF
cat > todo.test.js <<'EOF'
const test = require('node:test');
const assert = require('node:assert/strict');
const todo = require('./todo.js');

const three = () => ['Buy milk', 'Walk the dog', 'Water the plants'].reduce((todos, title) => todo.addTodo(todos, title), []);

test('ticking a to-do marks that one done', () => {
  assert.deepEqual(todo.toggleTodo(three(), 2).map((t) => t.done), [false, true, false]);
});

test('removing a to-do keeps the others', () => {
  assert.deepEqual(todo.removeTodo(three(), 2).map((t) => t.title), ['Buy milk', 'Water the plants']);
});
EOF
cat > README.md <<'EOF'
# To-do

A tiny to-do list: add a to-do, tick it when it's done, and remove one you no longer need.

There is no way to clear all the ticked to-dos at once yet, so remove them one at a time.
EOF
cat > docs/backlog/2026-11-01-7.md <<'EOF'
- **2026-11-01** — Clear every ticked to-do at once (#7)
EOF
cat > docs/backlog/2026-11-02-2.md <<'EOF'
- **2026-11-02** — Show a message when the list is empty (#2)
EOF
git init -q -b main
git add -A
git -c user.name=Demo -c user.email=demo@example.com commit -qm "A tiny to-do list"
git init -q --bare .origin.git
git remote add origin "$PWD/.origin.git"
git push -q origin main
git switch -q -c feat/7-clear-done
cat > todo.js <<'EOF'
// A tiny to-do list: add one, tick one, remove one, clear the ticked ones.
function nextId(todos) {
  return todos.reduce((max, t) => Math.max(max, t.id), 0) + 1;
}

function addTodo(todos, title) {
  return [...todos, { id: nextId(todos), title, done: false }];
}

function toggleTodo(todos, id) {
  return todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
}

function removeTodo(todos, id) {
  return todos.filter((t) => t.id !== id);
}

function clearDone(todos) {
  return todos.filter((t) => !t.done);
}

module.exports = { addTodo, toggleTodo, removeTodo, clearDone };
EOF
cat >> todo.test.js <<'EOF'

test('clearing the ticked to-dos keeps the others, in order', () => {
  const ticked = todo.toggleTodo(todo.toggleTodo(three(), 1), 3);
  assert.deepEqual(todo.clearDone(ticked).map((t) => t.title), ['Walk the dog']);
});
EOF
git add -A
git -c user.name=Demo -c user.email=demo@example.com commit -qm "Clear every ticked to-do at once (#7)"
