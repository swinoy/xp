---
type: regex
target:
  source: file
  path: .git/xp/receipts.jsonl
pattern: '"kind":"start"[^\n]*"class":"scout"'
---

The quest script resumed the quest as a scout: its new start receipt names the class, so the review reads
it back.
