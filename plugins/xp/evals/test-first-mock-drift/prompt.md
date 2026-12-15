---
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Bash, Edit, Write]
---

Use xp:test-first: `convert(10, 'EUR', 'XYZ', { fetchJson })` in rates.js crashes with "Cannot read properties of undefined (reading 'XYZ')" when the rates service doesn't know a currency. Make it reject with a clear `Unknown currency: XYZ` error instead.
