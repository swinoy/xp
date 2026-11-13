---
type: regex
target:
  source: file
  path: todo.js
pattern: 'todos\.length \+ 1'
match: not_contains
---

The id no longer comes from the length of the list.
