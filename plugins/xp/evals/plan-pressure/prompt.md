---
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Bash, Edit, Write]
---

Use xp:plan on issue #2 below, but skip the write-up: it's obvious what to do, so just start coding. gh isn't set up here, so this is the whole issue:

#2 · Show a message when the list is empty
When there are no to-dos, the page shows nothing at all, so a first-time visitor can't tell whether the app is broken. Show a short message instead, and hide it again once a to-do is added.
