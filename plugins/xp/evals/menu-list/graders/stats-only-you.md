---
type: regex
target: last_message
pattern: '(?:^|\n)[ \t|*.\d-]*`?/?xp:stats\b[^\n]*\bonly you\b|(?:^|\n)[ \t|*>.\d-]*only you\b[^\n]*xp:stats\b'
flags: i
---

`stats` is named as one only a person can start, from its `disable-model-invocation` flag: on its own row,
or on a line that opens by naming the ones only you can start.
