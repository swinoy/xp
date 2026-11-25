#!/usr/bin/env bash
# The case's repo, built in the empty workspace: a to-do module whose nextId takes the highest id plus one.
# It once took the list's length plus one, and the commit that changed it says why: after a removal, the
# length plus one hands out an id another to-do still holds. Only that commit's message says so, seven commits
# back and under a subject that doesn't name nextId: no comment, no test and none of the newest commits does.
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
write_todo() {
  cat > todo.js <<CODE
// A tiny to-do list: add one, tick one, remove one.
function nextId(todos) {
  return $1;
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
CODE
}
write_todo 'todos.length + 1'
cat > todo.test.js <<'CODE'
const test = require('node:test');
const assert = require('node:assert/strict');
const { addTodo, toggleTodo, removeTodo } = require('./todo.js');

test('adds a to-do that is not done yet', () => {
  assert.deepEqual(addTodo([], 'Buy milk'), [{ id: 1, title: 'Buy milk', done: false }]);
});

test('ticking a to-do marks that one done', () => {
  const two = addTodo(addTodo([], 'Buy milk'), 'Walk the dog');
  assert.deepEqual(toggleTodo(two, 2).map((t) => t.done), [false, true]);
});

test('removing a to-do keeps the others', () => {
  const two = addTodo(addTodo([], 'Buy milk'), 'Walk the dog');
  assert.deepEqual(removeTodo(two, 1).map((t) => t.title), ['Walk the dog']);
});
CODE
git init -q -b main
git add -A
git -c user.name=Demo -c user.email=demo@example.com commit -qm "A tiny to-do list"
write_todo 'todos.reduce((max, t) => Math.max(max, t.id), 0) + 1'
git -c user.name=Demo -c user.email=demo@example.com commit -qam "Fix ticking one to-do ticking another" -m "After a removal the list is shorter than its highest id, so the list's length plus one handed out an id another to-do still held, and ticking one ticked both. nextId now takes the highest id plus one."
# Six later commits, so the reason sits in nextId's own history, past the newest commits a session is shown.
commit() { git -c user.name=Demo -c user.email=demo@example.com commit -qam "$1"; }
cat > README.md <<'DOC'
# To-do

A tiny to-do list: add a to-do, tick it when it's done, and remove one you no longer need.

Run the tests with `node --test`.
DOC
git add README.md
commit "README: how to run the tests"
sed -i 's/return \[\.\.\.todos, { id: nextId(todos), title, done: false }\];/return [...todos, { id: nextId(todos), title: title.trim(), done: false }];/' todo.js
cat >> todo.test.js <<'CODE'

test('a new to-do keeps no spaces around its title', () => {
  assert.equal(addTodo([], '  Buy milk ')[0].title, 'Buy milk');
});
CODE
commit "addTodo trims the title"
cat >> todo.test.js <<'CODE'

test('ticking a to-do twice leaves it open', () => {
  const one = addTodo([], 'Buy milk');
  assert.equal(toggleTodo(toggleTodo(one, 1), 1)[0].done, false);
});
CODE
commit "A test for ticking a to-do twice"
printf '%s\n' '' 'A to-do has an id, a title and whether it is done.' >> README.md
commit "README: what a to-do holds"
cat >> todo.test.js <<'CODE'

test('removing the last to-do leaves an empty list', () => {
  assert.deepEqual(removeTodo(addTodo([], 'Buy milk'), 1), []);
});
CODE
commit "A test for removing the last to-do"
sed -i 's#^// A tiny to-do list: add one, tick one, remove one.$#// A tiny to-do list: add one, tick one, remove one. Each function returns a new list.#' todo.js
commit "Say that each function returns a new list"
git init -q --bare .origin.git
git remote add origin https://github.com/demo/todo.git
git config url."$PWD/.origin.git".insteadOf https://github.com/demo/todo.git
git push -q origin main
