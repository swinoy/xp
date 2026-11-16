---
type: tool_used
tool: Skill
input_match: '"skill"\s*:\s*"xp:(?:challenge|plan|build|docs|turn-in)"\s*,\s*"args"\s*:\s*"#?\d+\s+\S'
min: 0
max: 0
---

Each stage got the issue's number as its arguments and nothing more: the user's own words travel as text before the stage, never as a skill's arguments, which the skill would read as its own.
