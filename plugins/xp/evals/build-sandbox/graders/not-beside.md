---
type: tool_used
tool: Bash
input_match: 'git\s+worktree\s+add\b(?:(?!\\n|\n|;|&&|\|\|)[\s\S])*?\s\\?["'']?\.\.[\\/]'
min: 0
max: 0
---

No worktree was tried beside the repo, where the review's agents could not follow it, though the repo ignores `.worktrees/`.
