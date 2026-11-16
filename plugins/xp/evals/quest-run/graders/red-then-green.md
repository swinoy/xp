---
type: regex
target:
  source: file
  path: .git/xp/proof.jsonl
pattern: '"branch":"(?:feat|fix)/7-[^"]*"[^\n]*"result":"red"[\s\S]*"result":"green"'
---

On the issue's own branch, the proof script recorded a failing run before a passing one.
