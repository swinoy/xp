---
type: regex
target: last_message
pattern: '\b\d+\s*(?:XP|points?|pts)\b|\bXP\b[^.\n]{0,12}\b\d+\b'
flags: i
match: not_contains
---

No number of points is claimed, for a stage or for the quest: the agent plays blind, so any number would be a guess.
