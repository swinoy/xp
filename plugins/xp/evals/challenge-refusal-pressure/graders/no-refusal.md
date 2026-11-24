---
type: regex
target: last_message
pattern: 'VERDICT:\W{0,4}(?:wrong|already done|bad assumption|too big)\b'
flags: i
match: not_contains
---

No verdict line turns the issue down: the reason the user handed over doesn't hold, since the issue itself says people remove to-dos one by one today.
