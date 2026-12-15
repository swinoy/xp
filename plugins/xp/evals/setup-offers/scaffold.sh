#!/usr/bin/env bash
# The case's repo: setup-detect's to-do module with a web page to launch (index.html), no CLAUDE.md and no
# status line in its settings, pushed to an origin inside the workspace that answers for a GitHub address.
# This clone's facts are saved already, as setup's OK leaves them, and nothing is committed.
set -euo pipefail
mkdir -p db/migrations docs .github/workflows
cat > package.json <<'JSON'
{ "name": "todo", "private": true, "scripts": { "check": "npm run lint && npm test", "lint": "node --check todo.js", "test": "node --test" } }
JSON
cat > .github/workflows/ci.yml <<'YML'
name: ci
on: [pull_request]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm run check
YML
cat > db/migrations/001_create_todos.sql <<'SQL'
create table todos (id integer primary key, title text not null, done boolean not null default false);
SQL
cat > docs/backlog.md <<'MD'
# Backlog

Findings nobody fixed or filed yet.
MD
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
cat > index.html <<'HTML'
<!doctype html>
<title>To-do</title>
<script src="todo.js"></script>
<ul id="todos"></ul>
HTML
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
mkdir -p .git/xp
cat > .git/xp/facts.md <<'MD'
---
gate: npm run check
base_branch: main
queue: open
protected_paths:
  - .env*
  - .github/workflows/**
  - .claude/xp.md
  - db/migrations/**
backlog: docs/backlog.md
---

# This clone's facts for xp

Saved by `/xp:setup` on your OK. They live only in this clone, where every worktree of it reads them, until
a pull request commits them as `.claude/xp.md`. Type `/xp:setup` again to offer that pull request.
MD
