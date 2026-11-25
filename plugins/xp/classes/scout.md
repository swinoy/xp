---
name: scout
icon: 🔭
wait_after_plan: off
wait_after_gate: off
review_loop: off
fix_rounds: 1
review_level: high
file_findings: off
---

# Scout

For work you'll read yourself. A scout's quest prints both checkpoints in full and carries on, waits for
your typed OK only at the push, and runs no review loop, so no `/simplify` either: the diff is yours to
read before you merge. Nothing is filed as an issue; every finding is written down.

Play one quest this way with `/xp:quest <n> scout`, or make it your default with `class: scout` in your
preferences. The facts reader reads the keys above and nothing below them. No key can make the push stop
waiting: that wait is every class's.
