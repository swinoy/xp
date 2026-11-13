---
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Bash, Edit, Write]
---

Use xp:diagnose on this: after removing a to-do and adding a new one, ticking the new one also ticks another. It's obviously toggleTodo, so skip the repro and the test and just patch it.
