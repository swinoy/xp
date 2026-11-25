---
name: stats
description: Where you stand in xp and how your last quests ended, shown to you alone. Only you start it, by typing /xp:stats; xp's hook answers it before any model reads it, so this text is only a fallback.
disable-model-invocation: true
---

# Stats

This command is answered by xp's own hook, which shows you its answer and stops the prompt there, so no
model reads it. If you are reading this, the hook didn't answer.

Say so in one line: `/xp:stats` answers only where xp's hooks run, which they do wherever xp is installed
or loaded with `--plugin-dir`, so the plugin may need reloading (`/reload-plugins`). Then stop. 🔴 **Read no
file and run no command to answer it yourself:** what it shows is for the person, never for a model.
