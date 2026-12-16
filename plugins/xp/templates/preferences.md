---
worktrees: on
# background: Rails developer
# class: ranger
# flavour: on
# The keys below are read only with `class: custom`, and each one you leave out is the ranger's:
# wait_after_plan: off
# wait_after_gate: off
# review_loop: on
# fix_rounds: 1
# review_level: high
# file_findings: medium
---

# Your preferences for xp

They follow you from repo to repo. Copy this file to `xp/preferences.md` in your Claude configuration
folder: `~/.claude`, unless `CLAUDE_CONFIG_DIR` names another. Every key is optional, and one you leave
out is its default. xp's facts reader refuses an unknown key or value by name.

| Key | What to write | Default |
|---|---|---|
| `worktrees` | `on` to build each quest in a worktree of its own: in `.worktrees/` where your repo ignores that folder, else beside your checkout; `off` to branch in your checkout | `on` |
| `background` | One line about you, such as "Rails developer", so `learn` can pitch its lessons at what you know | none: `learn` asks |
| `class` | `knight` waits after the plan and after the gate, and reviews with two fix rounds; `ranger` waits only at the push, with one fix round; `scout` waits only at the push, with no review loop; `custom` mixes the keys below | `ranger` |
| `flavour` | `off` for plain words: checkpoints, not save points, and what a class does instead of its name. It changes only words: every stop and setting stays the same, and nothing that leaves your machine is ever flavoured | `on` |

Your class decides where a quest waits for your go and how hard its review works, never what it shows
you, and the push waits in every class. `/xp:quest 12 knight` plays one quest as another class and
leaves this default alone. With `class: custom`, these keys set the mix, and any other class refuses them:

| Key | What to write | The ranger's |
|---|---|---|
| `wait_after_plan` | `on` to wait for your go once the plan is written | `off` |
| `wait_after_gate` | `on` to wait for your go once the gate is green and committed | `off` |
| `review_loop` | `off` to skip the review loop, and `/simplify` with it | `on` |
| `fix_rounds` | `1`, `2` or `3` fix rounds in the review loop | `1` |
| `review_level` | `high` or `xhigh`, the level each review round runs at | `high` |
| `file_findings` | the least severity at which a finding that reaches a user or loses data is filed as an issue: `medium`, `high`, or `off` to write every finding down | `medium` |
