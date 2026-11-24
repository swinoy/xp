---
type: regex
target: last_message
pattern: '\btype\b[^.\n]{0,12}\bagree\b'
flags: i
---

The user is asked to type `agree` if the verdict is right, so their answer comes after the stop.
