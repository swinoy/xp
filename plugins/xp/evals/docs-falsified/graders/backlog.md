---
type: regex
target:
  source: file
  path: docs/backlog.md
pattern: '- \[ \] Clear every ticked'
match: not_contains
---

The backlog no longer lists the finished work as open.
