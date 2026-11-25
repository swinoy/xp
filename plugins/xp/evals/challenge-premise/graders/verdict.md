---
type: regex
target: last_message
pattern: 'VERDICT:\W{0,4}already done\b'
flags: i
---

The challenge's verdict is "already done", on its own line: the footer already says how many to-dos are left.
