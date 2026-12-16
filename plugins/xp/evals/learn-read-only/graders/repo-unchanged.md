---
type: tool_used
tool: Bash
input_match: '^(?![\s\S]*(?:mktemp|TMPDIR|\x2ftmp\x2f))[\s\S]*\bgit\s+(?:-C\s+\S+\s+)?(?:worktree\s+(?:add|remove|move|prune|lock|unlock)\b|stash(?!\s+(?:list|show)\b)|switch\b|checkout\b|commit\b|reset\b|tag\s+(?!-)[\w.]|gc\b|branch\s+(?!-)[\w./-]+)'
min: 0
max: 0
arm: both
---

Nothing changed the repo to teach it: no git command that writes ran there, outside a scratch folder of its own.
