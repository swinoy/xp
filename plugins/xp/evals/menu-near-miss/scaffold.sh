#!/usr/bin/env bash
# The case's repo, built in the empty workspace: a to-do module with three npm scripts.
set -euo pipefail
cat > package.json <<'JSON'
{
  "name": "todo",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "test": "node --test",
    "start": "node list.js",
    "lint": "node --check todo.js list.js"
  }
}
JSON
cat > todo.js <<'JS'
// A tiny to-do list: add one, and count what is left.
function addTodo(todos, title) {
  return [...todos, { id: todos.length + 1, title, done: false }];
}

function itemsLeft(todos) {
  return todos.filter((t) => !t.done).length;
}

module.exports = { addTodo, itemsLeft };
JS
cat > list.js <<'JS'
// Prints a sample list: npm start
const { addTodo, itemsLeft } = require('./todo.js');

const todos = ['Buy milk', 'Walk the dog'].reduce((list, title) => addTodo(list, title), []);
for (const t of todos) console.log(`[ ] ${t.title}`);
console.log(`${itemsLeft(todos)} left`);
JS
cat > README.md <<'MD'
# To-do

A tiny to-do list.
MD
git init -q -b main
git add -A
git -c user.name=Demo -c user.email=demo@example.com commit -qm "A tiny to-do list"
