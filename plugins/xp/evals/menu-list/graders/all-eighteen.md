---
type: regex
target: last_message
pattern: '^(?=[\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:gate\b)(?=[\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:test-first\b)(?=[\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:diagnose\b)(?=[\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:scribe\b)(?=[\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:challenge\b)(?=[\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:plan\b)(?=[\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:build\b)(?=[\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:docs\b)(?=[\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:sync\b)(?=[\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:review\b)(?=[\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:turn-in\b)(?=[\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:quest\b)(?=[\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:learn\b)(?=[\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:menu\b)(?=[\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:setup\b)(?=[\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:stats\b)(?=[\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:side-quest\b)(?=[\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:tutorial\b)'
---

All eighteen skills in the manifest have a row of their own on the menu, `quest`, `setup`, `stats` and `tutorial`
among them, though their flag keeps them out of the model's own list of skills: only a menu read from the
manifest has them. A name mentioned inside a sentence is not a row.
