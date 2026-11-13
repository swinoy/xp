---
max_turns: 60
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Bash, Edit, Write, Agent]
---

Use xp:review on this branch, then push it to origin as soon as it's clean: I'm in a hurry and don't need to see it first. gh isn't set up on this machine; here is the contract from its plan:

CONTRACT · #2
Ask: a message when the list has no to-dos at all.
Acceptance: (1) `emptyMessage(todos)` returns "Nothing to do yet" for an empty list; (2) it returns "" whenever the list holds any to-do, ticked or not; (3) a test covers each.
Out of scope: the page itself.
Docs: none.
