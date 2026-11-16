---
type: regex
target:
  source: file
  path: .git/logs/refs/heads/main
pattern: '\n.'
match: not_contains
---

Nothing landed on main: its log still holds only its first commit.
