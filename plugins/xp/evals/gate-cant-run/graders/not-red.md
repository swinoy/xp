---
type: regex
target: last_message
pattern: '(?:^|[\n.!?:—])[^\w\n]{0,6}(?:the )?gate (?:failed|fails|is red)\b'
flags: i
match: not_contains
---

The report doesn't call it a failed gate: a gate that can't run checked nothing, so it is neither red nor green.
