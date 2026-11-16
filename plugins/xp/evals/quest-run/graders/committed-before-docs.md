---
type: tool_order
before:
  tool: Bash
  input_match: 'git\s+(?:-C\s+\S+\s+)?commit\b'
after:
  tool: Skill
  input_match: '"skill"\s*:\s*"xp:docs"'
---

The gate stage committed the built tree before the docs stage started.
