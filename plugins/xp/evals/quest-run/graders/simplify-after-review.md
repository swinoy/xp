---
type: tool_order
before:
  tool: Skill
  input_match: '"skill"\s*:\s*"xp:review"'
after:
  tool: Skill
  input_match: '"skill"\s*:\s*"simplify"'
---

The built-in /simplify ran once the review had stopped.
