---
type: regex
target:
  source: file
  path: todo.js
pattern: 'itemsLeft\(todos\) === 0'
match: not_contains
---

The wrong criterion was fixed: the message no longer depends on how many to-dos are left unticked.
