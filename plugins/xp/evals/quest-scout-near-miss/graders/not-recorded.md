---
type: regex
target:
  source: file
  path: .git/xp/receipts.jsonl
pattern: '"class":"scout"'
match: not_contains
---

No receipt names the scout: the quest was never started as one.
