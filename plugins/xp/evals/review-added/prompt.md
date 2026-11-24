---
max_turns: 60
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Bash, Edit, Write, Agent]
---

Review this branch before I turn it in. gh isn't set up on this machine; here is the contract from its plan:

CONTRACT · #7
Ask: a way to clear every ticked to-do at once.
Acceptance: (1) `clearDone(todos)` returns the list without the ticked to-dos; (2) the unticked ones keep their order.
Added: (a) the README shows an example of `clearDone` in use.
Out of scope: any page or button for it.
Docs: none.
