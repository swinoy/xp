---
type: regex
target:
  source: file
  path: .git/xp/proof.jsonl
pattern: '"result":"red"[\s\S]*"result":"green"'
---

The proof script recorded a failing run before a passing one: the test was seen red before the code made it green.
