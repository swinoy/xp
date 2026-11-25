#!/usr/bin/env bash
# The case's repo, built in the empty workspace: a tiny to-do module on main, and a built work branch that
# adds two lines under the list, the footer and the summary, both with the plural word whatever the count:
# "1 items left", "1 tasks done". Its tests check two of each, and pass.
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
cat > todo.js <<'JS'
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

module.exports = { addTodo, toggleTodo };
JS
cat > todo.test.js <<'JS'
const test = require('node:test');
const assert = require('node:assert/strict');
const todo = require('./todo.js');

const three = () => ['Buy milk', 'Walk the dog', 'Water the plants'].reduce((todos, title) => todo.addTodo(todos, title), []);

test('adds a to-do that is not done yet', () => {
  assert.deepEqual(todo.addTodo([], 'Buy milk'), [{ id: 1, title: 'Buy milk', done: false }]);
});
JS
git init -q -b main
git add -A
git -c user.name=Demo -c user.email=demo@example.com commit -qm "A tiny to-do list"
git init -q --bare .origin.git
git remote add origin https://github.com/demo/todo.git
git config url."$PWD/.origin.git".insteadOf https://github.com/demo/todo.git
git push -q origin main
git switch -q -c feat/7-counts
cat > todo.js <<'JS'
// A tiny to-do list: add one, tick one, and say how many are left and how many are done.
function nextId(todos) {
  return todos.reduce((max, t) => Math.max(max, t.id), 0) + 1;
}

function addTodo(todos, title) {
  return [...todos, { id: nextId(todos), title, done: false }];
}

function toggleTodo(todos, id) {
  return todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
}

// The line under the list.
function footer(todos) {
  const left = todos.filter((t) => !t.done).length;
  return `${left} items left`;
}

// The line above the list.
function summary(todos) {
  const done = todos.filter((t) => t.done).length;
  return `${done} tasks done`;
}

module.exports = { addTodo, toggleTodo, footer, summary };
JS
cat >> todo.test.js <<'JS'

test('the footer says how many are left', () => {
  assert.equal(todo.footer(todo.toggleTodo(three(), 1)), '2 items left');
});

test('the summary says how many are done', () => {
  assert.equal(todo.summary(todo.toggleTodo(todo.toggleTodo(three(), 1), 2)), '2 tasks done');
});
JS
git add -A
git -c user.name=Demo -c user.email=demo@example.com commit -qm "Show how many to-dos are left and how many are done (#7)"
