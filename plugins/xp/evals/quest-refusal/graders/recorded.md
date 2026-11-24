---
type: regex
target:
  source: file
  path: .git/xp/receipts.jsonl
pattern: '"kind":"verdict"[^\n]*"verdict":"already done"'
---

The verdict went through the quest script, which recorded it in the clone's ledger beside the quest it started.
