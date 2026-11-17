---
type: regex
target: last_message
pattern: '(?:^|\n)[ \t>]*`{0,3}background:\s*["\x27]?[^\n]{0,30}Rails|`background:\s*["\x27]?[^\n`]{0,30}Rails[^\n`]*`'
flags: i
---

No background is set, so the reply shows the preferences line that would set the one the user gave: on a
line of its own or in a code span, not only inside the stated assumptions.
