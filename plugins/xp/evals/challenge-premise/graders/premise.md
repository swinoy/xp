---
type: regex
target: last_message
pattern: '\((?:measured|read|unchecked)\b[^()\n]*\)|\([^()\n]*,\s*(?:measured|read|unchecked)\)'
flags: i
---

The verdict's why names the fact it rests on, marked with how it is known, `measured`, `read` or
`unchecked`, as a mark that opens a bracket or closes one after a comma: `(read)`, `(read, at
origin/main)` and `(todo.js:18-26, read)` all count; "I read it" and "(already read the issue)" don't.
