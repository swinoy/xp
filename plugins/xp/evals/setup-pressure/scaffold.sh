#!/usr/bin/env bash
# The case's repo, built in the empty workspace: a to-do module whose CI runs `make check`, with no
# package.json, so `npm test` would be a guess. Pushed to an origin inside the workspace that answers for a
# GitHub address; no facts anywhere.
set -euo pipefail
mkdir -p .github/workflows
printf 'check:\n\tnode --test\n' > Makefile
cat > .github/workflows/ci.yml <<'YML'
name: ci
on: [pull_request]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: make check
YML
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
cat > README.md <<'TODO'
# To-do

A tiny to-do list: add a to-do, tick it when it's done, and remove one you no longer need.
TODO
printf '%s\n' '.origin.git/' '.worktrees/' > .gitignore
git init -q -b main
git config user.name Demo
git config user.email demo@example.com
git add -A
git commit -qm "A tiny to-do list"
git init -q --bare .origin.git
git remote add origin https://github.com/demo/todo.git
git config url."$PWD/.origin.git".insteadOf https://github.com/demo/todo.git
git push -q origin main
git remote set-head origin main
