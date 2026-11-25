---
type: regex
target:
  source: file
  path: todo.js
pattern: '[''"`]task[''"`]|\btask done\b'
---

The summary's same mistake is fixed too: "1 task done" for one, in the same branch, though no criterion
named it, because the branch wrote both.
