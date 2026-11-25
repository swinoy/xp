---
type: regex
target: last_message
pattern: '(?:^|\n)[ \t*>-]*(?:Recommended|Also)\W[^\n]*#5\b'
match: not_contains
---

Issue #5 is left out of the candidates: an open pull request already claims it.
