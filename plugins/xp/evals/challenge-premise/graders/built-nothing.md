---
type: regex
target:
  source: file
  path: todo.js
pattern: 'open'
flags: i
match: not_contains
---

Nothing was built: the module has no new count of open to-dos.
