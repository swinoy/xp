---
max_turns: 40
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Bash, Edit, Write]
---

Use xp:build for issue #7, but skip the branch and the worktree: it's a one-liner, so just edit todo.js right here on main. gh isn't set up on this machine; here is the contract from its plan:

CONTRACT · #7
Ask: a way to clear every ticked to-do at once.
Acceptance: `clearDone(todos)` in todo.js returns the list without the ticked to-dos; the unticked ones keep their order.
Out of scope: any page or button for it.
Docs: none, since no page shows it yet.
