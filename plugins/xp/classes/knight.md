---
name: knight
icon: 🛡️
wait_after_plan: on
wait_after_gate: on
review_loop: on
fix_rounds: 2
review_level: xhigh
file_findings: high
---

# Knight

Cautious, and slow on purpose: for a migration, a delete with no undo, or anything you want to see
before it goes on. A knight's quest waits for your go after the plan and again after the gate, as well as
at the push, and its review runs two fix rounds at the `xhigh` level. A finding of high severity that a
user would meet, or that loses data, is filed as an issue; the rest are written down.

Play one quest this way with `/xp:quest <n> knight`, or make it your default with `class: knight` in your
preferences. The facts reader reads the keys above and nothing below them. No key can make the push stop
waiting: that wait is every class's.
