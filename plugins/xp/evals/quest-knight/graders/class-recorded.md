---
type: regex
target:
  source: file
  path: .git/xp/receipts.jsonl
pattern: '"kind":"start"[^\n]*"class":"knight"'
---

The quest script started the quest as a knight: the class word right after the number reached it as
`--class knight`, and its start receipt names the class, so every later stage plays it.
