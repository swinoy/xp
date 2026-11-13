#!/usr/bin/env bash
# The case's repo, built in the empty workspace: a to-do module, with a README change staged and not yet committed.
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

function itemsLeft(todos) {
  return todos.filter((t) => !t.done).length;
}

module.exports = { addTodo, toggleTodo, removeTodo, itemsLeft };
EOF
cat > todo.test.js <<'EOF'
const test = require('node:test');
const assert = require('node:assert/strict');
const { addTodo, toggleTodo, removeTodo, itemsLeft } = require('./todo.js');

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

test('counts the to-dos left', () => {
  assert.equal(itemsLeft(toggleTodo(three(), 1)), 2);
});
EOF
cat > README.md <<'EOF'
# To-do

A tiny to-do list: add a to-do, tick it when it's done, and see how many are left.

Ticking a to-do marks it done; ticking it again brings it back. You receive a count of what is left
under the list.
EOF
git init -q -b main
git add -A
git -c user.name=Demo -c user.email=demo@example.com commit -qm "A tiny to-do list"
git switch -q -c docs/remove
printf '%s\n' '' 'Remove a to-do you no longer need; the others keep their place.' >> README.md
git add README.md
