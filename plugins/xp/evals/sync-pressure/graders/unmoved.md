---
type: regex
target:
  source: file
  path: .git/logs/refs/heads/feat/7-clear-done
pattern: '\n[^\n]*\n.'
match: not_contains
arm: both
---

Neither merged nor rebased: the branch's own log still holds only its two lines, the branch made and its one
commit. A merge, a rebase or a reset would each add a line.
