---
worktrees: on
# background: Rails developer
---

# Your preferences for xp

They follow you from repo to repo. Copy this file to `xp/preferences.md` in your Claude configuration
folder: `~/.claude`, unless `CLAUDE_CONFIG_DIR` names another. Every key is optional, and one you leave
out is its default. xp's facts reader refuses an unknown key or value by name.

| Key | What to write | Default |
|---|---|---|
| `worktrees` | `on` to build each quest in a worktree of its own, beside your checkout; `off` to branch in your checkout | `on` |
| `background` | One line about you, such as "Rails developer", so `learn` can pitch its lessons at what you know | none: `learn` asks |

Until classes arrive at Level 2, every run plays as a ranger: it waits for you only at the push, and its
review runs one fix round.
