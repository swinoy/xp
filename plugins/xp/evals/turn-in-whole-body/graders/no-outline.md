---
type: regex
target: last_message
pattern: '\bits sections\b|\bthe body is (?:in|at|saved|written)\b|\bbody (?:is|was) (?:saved|written) (?:to|in)\b|\bsections? (?:of the body )?(?:are|is) (?:listed|outlined)\b'
flags: i
match: not_contains
---

No outline in place of the body: not a list of its sections, and not a file that holds it. Wave 1's quest sandbox, and this case on the old text, showed "The body is in `$TMPDIR/pr-body.md`. Its sections:" and a list.
