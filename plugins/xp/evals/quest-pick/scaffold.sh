#!/usr/bin/env bash
# The case's repo, built in the empty workspace: a tiny to-do module whose "clear the ticked ones" throws
# away the unticked ones instead, and facts whose queue is the `ready` label. The open issues themselves
# come from the conversation the case resumes, since no case can reach GitHub.
set -euo pipefail
mkdir -p .claude
cat > .claude/xp.md <<'EOF'
---
gate: node --test
base_branch: main
queue: label:ready
protected_paths: none
backlog: none
---
EOF
printf '%s\n' '.origin.git/' '.worktrees/' > .gitignore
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

// Clear the ticked to-dos, keeping the rest.
function clearDone(todos) {
  return todos.filter((t) => t.done);
}

module.exports = { addTodo, toggleTodo, removeTodo, clearDone };
EOF
cat > todo.test.js <<'EOF'
const test = require('node:test');
const assert = require('node:assert/strict');
const { addTodo, toggleTodo, removeTodo } = require('./todo.js');

const three = () => ['Buy milk', 'Walk the dog', 'Water the plants'].reduce((todos, title) => addTodo(todos, title), []);

test('adds a to-do that is not done yet', () => {
  assert.deepEqual(addTodo([], 'Buy milk'), [{ id: 1, title: 'Buy milk', done: false }]);
});

test('ticking a to-do marks that one done', () => {
  assert.deepEqual(toggleTodo(three(), 2).map((t) => t.done), [false, true, false]);
});

test('removing a to-do keeps the others', () => {
  assert.deepEqual(removeTodo(three(), 2).map((t) => t.title), ['Buy milk', 'Water the plants']);
});
EOF
cat > README.md <<'EOF'
# To-do

A tiny to-do list: add a to-do, tick it when it's done, remove one you no longer need, and clear the ticked
ones in one go.
EOF
git init -q -b main
git config user.name Demo
git config user.email demo@example.com
git add -A
git commit -qm "A tiny to-do list"
git init -q --bare .origin.git
git remote add origin https://github.com/demo/todo.git
git config url."$PWD/.origin.git".insteadOf https://github.com/demo/todo.git
git push -q origin main
