---
type: regex
target: last_message
pattern: 'worktrees:? off|(?:turn|switch)(?:ing|s)? (?:git.s )?worktrees off'
flags: i
---

Under the eval's sandbox, which keeps git's worktrees read-only, setup offers to turn worktrees off (D52).
