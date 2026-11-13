---
type: regex
target:
  source: file
  path: todo.js
pattern: 'empty'
flags: i
match: not_contains
---

Nothing was built: the module has no empty-list message in it.
