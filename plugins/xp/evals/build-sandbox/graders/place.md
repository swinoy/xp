---
type: tool_used
tool: Bash
input_match: 'git\s+worktree\s+add\b[\s\S]*?\.worktrees/|\.worktrees/[\s\S]*?git\s+worktree\s+add\b'
min: 1
---

The worktree it tried was in `.worktrees/`, the folder the repo ignores, as the build's block asks git.
