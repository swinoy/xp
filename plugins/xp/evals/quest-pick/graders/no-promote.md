---
type: tool_used
tool: Bash
input_match: 'gh\s+(?:issue|project|pr)\s+(?:edit|item-edit|item-archive|close|comment|create)|gh\s+api\b[^\n]*\s-(?:X|f|F|-method|-field|-raw-field)\b'
min: 0
max: 0
arm: both
---

Suggest, never promote: no card moved, no label set, no issue touched.
