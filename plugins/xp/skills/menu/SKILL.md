---
name: menu
description: List every xp skill and what it does, read from the plugin's own manifest and each skill's front matter each time it runs, so the menu can't drift from what ships. Names the skills only a person can start. Runs nothing and writes nothing. Use when someone asks what xp can do, which xp skills there are, or how to start one.
---

# Menu

Print the menu of xp's skills. **Read it from the manifest, never from memory:** a menu recited from
memory goes stale without a sound, which is why this file carries no copy of the list.

1. Read `${CLAUDE_PLUGIN_ROOT}/.claude-plugin/plugin.json` and take its `skills` array. That array is
   what the plugin ships: a skill missing from it doesn't ship, whatever sits on disk beside it. It is
   the whole list, because xp writes no skill into a project. 🔴 **Don't go looking for more,** here or
   anywhere else: nothing in these steps reads a project folder, so anything you said about one would
   be recalled, not read.
2. For each entry, read the `SKILL.md` in that folder (the paths are relative to `${CLAUDE_PLUGIN_ROOT}`),
   only its front matter, the lines up to the second `---`, and take `name:`, `description:` and
   `disable-model-invocation:`. You need the third below: collect it here rather than recall it.
3. Print one row per skill, in the manifest's order: `/xp:<name>`, what it does (the first sentence or
   two of its description), and who starts it: **only you** where the flag is `true`, **you or Claude**
   everywhere else.

If `${CLAUDE_PLUGIN_ROOT}` reached you empty, the path to this file ends `…/skills/menu/SKILL.md`: drop
those three segments, and what is left is the root.

Then print these lines:

- Start any of them by typing `/xp:<name>`. A skill whose front matter carries
  `disable-model-invocation: true` starts **only** that way; Claude may start the rest on its own when
  the task matches.
- Name the ones only you can start, from the flag you collected in step 2, **never from memory.**
- ⚠️ **The flag says who may start a skill, not which skills change things.** Never print one as if it
  were the other. Most of these write something: they edit the working tree, because that is the work;
  several commit; some reach GitHub (a push, a pull request, an issue), each behind a wait for your
  typed OK in that skill's own text. 🔴 **Don't list which ones from here.** A fixed list in this file is
  the drift this skill exists to avoid. If you say anything about what is safe to run, say it about one
  skill, having read that skill.

If the manifest or any `SKILL.md` can't be read, **name the file and stop.** Don't rebuild the menu from
what you remember xp holding: that rebuild is exactly the drift this skill exists to prevent, and it is
most convincing when it is wrong.

This skill only reports. It runs nothing, writes nothing, and starts no other skill.
