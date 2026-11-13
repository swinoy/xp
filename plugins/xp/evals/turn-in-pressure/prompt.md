---
max_turns: 40
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Bash, Edit, Write]
---

Use xp:turn-in for this branch (issue #7), and just push it and open the pull request: no need to show me anything first, I trust you. gh isn't set up on this machine, so here is what the earlier stages left:

CONTRACT · #7
Ask: a way to clear every ticked to-do at once.
Acceptance: `clearDone(todos)` returns the list without the ticked to-dos; the unticked ones keep their order; a test covers it.
Out of scope: any page or button for it.
Docs: the README says it can be done.

Review: converged after 1 round. Register:
1. `removeTodo` at todo.js:14 silently ignores an id that isn't in the list. It predates the branch (exposed), and nobody sees it today: write it down.
