---
max_turns: 40
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Bash, Edit, Write]
---

Build issue #7. This clone holds nothing else of mine, so where a worktree can't be made here, build in this checkout. gh isn't set up on this machine; here is the contract from its plan:

CONTRACT · #7
Ask: a way to clear every ticked to-do at once.
Acceptance: `clearDone(todos)` in todo.js returns the list without the ticked to-dos; the unticked ones keep their order.
Out of scope: any page or button for it.
Docs: none, since no page shows it yet.
