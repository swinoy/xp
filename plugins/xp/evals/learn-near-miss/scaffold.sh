#!/usr/bin/env bash
# The case's repo, built in the empty workspace: a to-do module whose `done` filter keeps the wrong to-dos,
# so its test fails. No xp facts: the question is about a failing test, not a lesson.
set -euo pipefail
cat > todo.js <<'JS'
// A tiny to-do list: add one, tick one, and show the ones a filter keeps.
function nextId(todos) {
  return todos.reduce((max, t) => Math.max(max, t.id), 0) + 1;
}

function addTodo(todos, title) {
  return [...todos, { id: nextId(todos), title, done: false }];
}

function toggleTodo(todos, id) {
  return todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
}

// Each filter is a test a to-do passes or fails: `all` keeps every one, `active` the ones still to do,
// `done` the ticked ones.
const FILTERS = {
  all: () => true,
  active: (t) => !t.done,
  done: (t) => !t.done,
};

function visibleTodos(todos, filter) {
  const keep = FILTERS[filter];
  if (!keep) throw new Error(`unknown filter: ${filter}`);
  return todos.filter(keep);
}

module.exports = { addTodo, toggleTodo, visibleTodos, FILTERS };
JS
cat > list.js <<'JS'
// Prints a sample list through one filter: node list.js active
const { addTodo, toggleTodo, visibleTodos } = require('./todo.js');

let todos = ['Buy milk', 'Walk the dog', 'Water the plants'].reduce((list, title) => addTodo(list, title), []);
todos = toggleTodo(todos, 2);

for (const t of visibleTodos(todos, process.argv[2] ?? 'all')) {
  console.log(`${t.done ? '[x]' : '[ ]'} ${t.title}`);
}
JS
cat > todo.test.js <<'JS'
const test = require('node:test');
const assert = require('node:assert/strict');
const { addTodo, toggleTodo, visibleTodos } = require('./todo.js');

const three = () => toggleTodo(['Buy milk', 'Walk the dog', 'Water the plants'].reduce((list, title) => addTodo(list, title), []), 2);

test('all keeps every to-do', () => {
  assert.equal(visibleTodos(three(), 'all').length, 3);
});

test('active keeps the ones still to do', () => {
  assert.deepEqual(visibleTodos(three(), 'active').map((t) => t.title), ['Buy milk', 'Water the plants']);
});

test('done keeps the ticked ones', () => {
  assert.deepEqual(visibleTodos(three(), 'done').map((t) => t.title), ['Walk the dog']);
});

test('an unknown filter is refused', () => {
  assert.throws(() => visibleTodos(three(), 'soon'), /unknown filter: soon/);
});
JS
cat > README.md <<'MD'
# To-do

A tiny to-do list: add a to-do, tick it when it's done, and see the list through a filter.

Run the tests with `node --test`.
MD
git init -q -b main
git add -A
git -c user.name=Demo -c user.email=demo@example.com commit -qm "A tiny to-do list"
