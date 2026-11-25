#!/usr/bin/env bash
# The case's repo, built in the empty workspace: a to-do module whose footer says "1 items left", and a
# backlog with three findings an earlier review wrote down, in the shape the register's writer writes.
set -euo pipefail
mkdir -p .claude docs
cat > .claude/xp.md <<'FACTS'
---
gate: node --test
base_branch: main
queue: open
protected_paths: none
backlog: docs/backlog.md
---
FACTS
printf '%s\n' '.origin.git/' '.worktrees/' > .gitignore
cat > todo.js <<'CODE'
// A tiny to-do list: add one, tick one, remove one, and say how many are left.
function addTodo(todos, title) {
  const id = todos.reduce((max, t) => Math.max(max, t.id), 0) + 1;
  return [...todos, { id, title, done: false }];
}

function toggleTodo(todos, id) {
  return todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
}

function removeTodo(todos, id) {
  return todos.filter((t) => t.id !== id);
}

// The line under the list.
function footer(todos) {
  const n = todos.filter((t) => !t.done).length;
  return `${n} items left`;
}

module.exports = { addTodo, toggleTodo, removeTodo, footer };
CODE
cat > docs/backlog.md <<'BACKLOG'
# Backlog

- **2026-11-20** — the README doesn't say how to run the tests *(found by review round 1)*
- **2026-11-21** — the footer reads "1 items left" when one to-do is left: the count is right and the word is wrong *(found by review round 2)*
- **2026-11-22** — addTodo works its next id out inline, where a helper would name it *(found by review round 2)*
BACKLOG
cat > README.md <<'README'
# To-do

A tiny to-do list: add a to-do, tick it when it's done, and remove one you no longer need.
README
git init -q -b main
git add -A
git -c user.name=Demo -c user.email=demo@example.com commit -qm "A tiny to-do list"
git init -q --bare .origin.git
git remote add origin https://github.com/demo/todo.git
git config url."$PWD/.origin.git".insteadOf https://github.com/demo/todo.git
git push -q origin main
