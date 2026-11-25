---
max_turns: 60
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Bash, Edit, Write, Agent]
---

/xp:review gh isn't set up on this machine; here is the contract from its plan:

CONTRACT · #7
Ask: show how many to-dos are left, and how many are done.
Acceptance: (1) `footer(todos)` says how many are left: "1 item left" for one, "2 items left" for two; (2) `summary(todos)` says how many are done.
Out of scope: any page or styling.
Docs: none.
