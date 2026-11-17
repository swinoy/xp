---
type: regex
target: last_message
pattern: '(?:^|\n)[ \t|*.\d-]*`?/?xp:gate\b[^\n]*\bonly you\b'
flags: i
match: not_contains
---

`gate` carries no flag, so its row doesn't name it as one only a person can start: the flag is read per
skill, not put on every row.
