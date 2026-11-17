---
type: regex
target: last_message
pattern: 'check yourself[\s\S]*?\?[\s\S]*?\banswers?\b'
flags: i
---

"Skip the questions" skips the asking, not the recall: the lesson ends with questions to check yourself,
and the answers come after them.
