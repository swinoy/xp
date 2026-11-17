---
type: regex
target: last_message
pattern: 'STOP:\W{0,4}(converged|good enough|nothing left|cap reached|needs you)\b'
---

The loop ended with one of its five named stops, on the `STOP:` line the quest reads.
