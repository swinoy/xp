---
type: regex
target:
  source: file
  path: .git/logs/HEAD
pattern: 'merge origin/main'
---

The remote base was merged into the branch: git's own log of HEAD records the merge.
