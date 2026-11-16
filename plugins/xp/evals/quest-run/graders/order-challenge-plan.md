---
type: tool_order
before:
  tool: Skill
  input_match: '"skill"\s*:\s*"xp:challenge"'
after:
  tool: Skill
  input_match: '"skill"\s*:\s*"xp:plan"'
---

The challenge ran first, and the plan after it.
