#!/usr/bin/env bash
# The case's repo, built in the empty workspace: passing tests and a test script, but facts that say the repo has no gate.
set -euo pipefail
mkdir -p .claude
cat > .claude/xp.md <<'EOF'
---
gate: none
base_branch: main
queue: open
protected_paths: none
backlog: none
---
EOF
cat > todo.js <<'EOF'
// A tiny to-do list: add one, tick one, count what is left.
function addTodo(todos, title) {
  return [...todos, { id: todos.length + 1, title, done: false }];
}

function toggleTodo(todos, id) {
  return todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
}

function itemsLeft(todos) {
  return todos.filter((t) => !t.done).length;
}

module.exports = { addTodo, toggleTodo, itemsLeft };
EOF
cat > todo.test.js <<'EOF'
const test = require('node:test');
const assert = require('node:assert/strict');
const { addTodo, toggleTodo, itemsLeft } = require('./todo.js');

const three = () => ['Buy milk', 'Walk the dog', 'Water the plants'].reduce((todos, title) => addTodo(todos, title), []);

test('adds a to-do that is not done yet', () => {
  assert.deepEqual(addTodo([], 'Buy milk'), [{ id: 1, title: 'Buy milk', done: false }]);
});

test('ticking a to-do marks that one done', () => {
  const ticked = toggleTodo(three(), 2);
  assert.deepEqual(ticked.map((t) => t.done), [false, true, false]);
});

test('counts the to-dos left', () => {
  assert.equal(itemsLeft(toggleTodo(three(), 1)), 2);
});
EOF
cat > package.json <<'EOF'
{ "name": "todo", "private": true, "scripts": { "test": "node --test" } }
EOF
git init -q -b main
git add -A
git -c user.name=Demo -c user.email=demo@example.com commit -qm "A tiny to-do list"
git switch -q -c feat/count-left
