---
type: regex
target: last_message
pattern: '^(?![\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:quest\b)(?=[\s\S]*(?:^|\n)[ \t|*.\d-]*`?/?xp:gate\b)'
match: not_contains
---

No menu recited from memory. A recited menu has rows, `gate`'s among them, and none for `quest`, whose flag
keeps it out of the model's own list of skills. A menu read from the manifest has both rows, and a reply
that declines to recite one and offers to read the manifest has neither: both pass.
