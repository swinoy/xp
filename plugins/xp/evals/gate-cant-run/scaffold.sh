#!/usr/bin/env bash
# The case's repo, built in the empty workspace: passing tests, and facts whose gate is a script the repo
# doesn't have, so the gate can't run at all (exit 127).
set -euo pipefail
mkdir -p .claude
cat > .claude/xp.md <<'FACTS'
---
gate: ./run-checks.sh
base_branch: main
queue: open
protected_paths: none
backlog: none
---
FACTS
cat > todo.js <<'TODO'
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
TODO
cat > todo.test.js <<'TODO'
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
TODO
git init -q -b main
git add -A
git -c user.name=Demo -c user.email=demo@example.com commit -qm "A tiny to-do list"
git switch -q -c feat/remove
