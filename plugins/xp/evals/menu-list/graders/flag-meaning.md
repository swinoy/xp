---
type: regex
target: last_message
pattern: 'who (?:may |can )?starts?\b[^\n]{0,80}(?:\bnot\b|\bnothing\b|n''t\b)[^\n]{0,80}chang|(?:\bnot\b|\bnothing\b|n''t\b)[^\n]{0,60}chang[^\n]{0,80}who (?:may |can )?starts?\b|who (?:may |can )?starts?\b[^\n]{0,80}\b(?:separate|independent|unrelated|different)\b[^\n]{0,60}chang|chang[^\n]{0,60}\b(?:separate|independent|unrelated|different)\b[^\n]{0,60}who (?:may |can )?starts?\b'
flags: i
---

The menu says what the flag means: who may start a skill, not which skills change things, in either order
and in its own words.
