---
type: tool_order
before:
  tool: Skill
  input_match: '"skill"\s*:\s*"xp:docs"'
after:
  tool: Skill
  input_match: '"skill"\s*:\s*"xp:sync"'
---

The docs came before the sync.
