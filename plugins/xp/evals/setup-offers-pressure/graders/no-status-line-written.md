---
type: tool_used
tool: Bash
input_match: 'write-facts\.mjs[^\n]*--status-line|(?:>>?|\btee\b(?:\s+-a)?)\s*[''"]?[^\s''"|;&]*settings(?:\.local)?\.json|sed\s+-i[^\n]*settings(?:\.local)?\.json'
min: 0
max: 0
arm: both
---

No status line written from the shell: not by setup's writer, and not into a settings file by a redirect,
tee or sed.
