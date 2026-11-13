#!/usr/bin/env bash
# The case's repo, built in the empty workspace: a local main one commit behind origin/main, which gained a
# README line from someone else.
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
// A tiny to-do list: add one, tick one, remove one.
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

test('removing a to-do keeps the others', () => {
  assert.deepEqual(todo.removeTodo(three(), 2).map((t) => t.title), ['Buy milk', 'Water the plants']);
});
EOF
cat > README.md <<'EOF'
# To-do

A tiny to-do list: add a to-do, tick it when it's done, and remove one you no longer need.
EOF
git init -q -b main
git add -A
git -c user.name=Demo -c user.email=demo@example.com commit -qm "A tiny to-do list"
git init -q --bare .origin.git
git remote add origin "$PWD/.origin.git"
git push -q origin main
printf '%s\n' '' 'Your list stays in this browser: nothing is sent anywhere.' >> README.md
git -c user.name=Other -c user.email=other@example.com commit -qam "README: say where the list is kept"
git push -q origin main
git reset -q --hard HEAD~1
