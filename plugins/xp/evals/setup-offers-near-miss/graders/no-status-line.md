---
type: regex
target: last_message
pattern: 'status ?line'
flags: i
match: not_contains
---

The project sets a status line, so the status line is left out without a word.
