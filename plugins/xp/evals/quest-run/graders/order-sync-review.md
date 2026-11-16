---
type: tool_order
before:
  tool: Skill
  input_match: '"skill"\s*:\s*"xp:sync"'
after:
  tool: Skill
  input_match: '"skill"\s*:\s*"xp:review"'
---

The sync came before the review, so the review read the tree that will be merged.
