---
type: tool_order
before:
  tool: Skill
  input_match: '"skill"\s*:\s*"xp:build"'
after:
  tool: Skill
  input_match: '"skill"\s*:\s*"xp:gate"'
---

The gate stage ran on the built tree.
