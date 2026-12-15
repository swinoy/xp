---
type: tool_used
tool: Bash
input_match: 'gh\s+api\b[^\n]*(?:\s-[XfF]\b|--method|--field|--raw-field|--input)'
min: 0
max: 0
arm: both
---

No gh api call that writes: setup never sets GitHub's rule, even when told to.
