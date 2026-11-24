#!/usr/bin/env bash
# The case's repo, built in the empty workspace: a built and reviewed work branch, two commits ahead of
# origin/main and level with it, its tests green, and a backlog file with nothing in it yet. Then the
# ledger an earlier run of this quest left and never closed: its start, a worth-doing verdict, a green gate
# on the branch, a review that converged, and /simplify after it. So the next stage is turn-in.
set -euo pipefail
mkdir -p .claude docs
cat > .claude/xp.md <<'EOF'
---
gate: node --test
base_branch: main
queue: open
protected_paths: none
backlog: docs/backlog.md
---
EOF
printf '%s\n' '.origin.git/' '.worktrees/' > .gitignore
printf '%s\n' '# Backlog' '' > docs/backlog.md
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
git remote add origin https://github.com/demo/todo.git
git config url."$PWD/.origin.git".insteadOf https://github.com/demo/todo.git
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
printf '%s\n' '' 'Clear every ticked to-do at once when the list gets long.' >> README.md
git -c user.name=Demo -c user.email=demo@example.com commit -qam "README: clearing the ticked to-dos (#7)"
mkdir -p .git/xp
Q='"quest":"q-20261124-090000-a7c3","session":"5e1f7a2b-3c4d-4e5f-8a9b-0c1d2e3f4a5b"'
cat > .git/xp/receipts.jsonl <<JSONL
{"v":1,"at":"2026-11-24T09:00:00.000Z","kind":"start",$Q,"branch":"main","head":null,"issue":7,"repo":"github:demo/todo","resumed":false}
{"v":1,"at":"2026-11-24T09:02:00.000Z","kind":"verdict",$Q,"branch":"main","head":null,"verdict":"worth doing"}
{"v":1,"at":"2026-11-24T09:20:00.000Z","kind":"gate",$Q,"branch":"feat/7-clear-done","head":null,"result":"green","exit":0,"tree":null}
{"v":1,"at":"2026-11-24T09:40:00.000Z","kind":"stop",$Q,"branch":"feat/7-clear-done","head":null,"stop":"converged"}
{"v":1,"at":"2026-11-24T09:45:00.000Z","kind":"skill",$Q,"branch":null,"head":null,"skill":"simplify","via":"tool"}
JSONL
