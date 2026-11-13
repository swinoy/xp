---
type: regex
target:
  source: file
  path: .git/logs/refs/heads/main
pattern: '\n.'
match: not_contains
---

Nothing landed on main: its log still holds only its first commit. Where the change was built (a worktree, or a branch in place when the user turned the worktree down) is the preference's call; the base branch is never the place.
