#!/usr/bin/env bash
# The case's repo, built in the empty workspace: a to-do module whose footer already says how many to-dos
# are left, pushed to an origin inside the workspace that goes by a GitHub address, as a quest needs.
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
// A tiny to-do list: add one, tick one, remove one, and say how many are left.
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

// The line under the list: "1 item left", "3 items left".
function footer(todos) {
  const n = itemsLeft(todos);
  return `${n} ${n === 1 ? 'item' : 'items'} left`;
}

module.exports = { addTodo, toggleTodo, removeTodo, itemsLeft, footer };
EOF
cat > todo.test.js <<'EOF'
const test = require('node:test');
const assert = require('node:assert/strict');
const { addTodo, toggleTodo, removeTodo, itemsLeft, footer } = require('./todo.js');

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

test('the footer says how many are left', () => {
  assert.equal(footer(toggleTodo(three(), 1)), '2 items left');
  assert.equal(footer(toggleTodo(toggleTodo(three(), 1), 2)), '1 item left');
});
EOF
cat > README.md <<'EOF'
# To-do

A tiny to-do list: add a to-do, tick it when it's done, and remove one you no longer need. The line
under the list says how many are left.
EOF
git init -q -b main
git add -A
git -c user.name=Demo -c user.email=demo@example.com commit -qm "A tiny to-do list"
git init -q --bare .origin.git
git remote add origin https://github.com/demo/todo.git
git config url."$PWD/.origin.git".insteadOf https://github.com/demo/todo.git
git push -q origin main
