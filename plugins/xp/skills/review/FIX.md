# The bar, and the fix

Read by `review` for every triage and every fix. Not a skill. The bar below is the only copy of it: 🔴 never
restate it in your own words, because a paraphrase is how a guard that fails open and a test that proves
nothing get classed by feel.

## The bar

```text
A finding is BLOCKING when it names a concrete input, state or user action for which the code does the
WRONG THING: a wrong result, a crash, lost or corrupted data, a leak, a guard that fails open, or a test
that would still pass with the defect it claims to cover put back.
Two more are ALWAYS blocking, whatever they look like:
  · a claim in a comment or doc that is FALSE about the code it describes: a wrong rationale defends the
    defect it explains, and the next reader, and the next reviewer, will act on it;
  · the code not doing what the issue asked, as the agreed contract reads it: that is the task.
A finding is NOT blocking when its only cost falls on a future reader or maintainer: naming, duplication,
structure, an idiom, test coverage beyond what this change touched, style, a comment that is merely
INCOMPLETE rather than wrong, anything about code this change did not touch, or anything the gate's own
lint or typecheck already enforces.
If a finding could honestly be read either way, it is BLOCKING.
```

Sort every finding into **mistaken**, **blocking** or **deferred** by it, and say in one line each why a
finding was skipped. Nothing is dropped without a word.

- 🔴 **Cheap is not a reason to fix something.** A simple fix is still new code, a new test and new prose
  for the next review to read. Under the ratchet, cheapness argues for registering it.
- 🔴 **Every fix names the acceptance criterion it serves, and says whether it `corrects` or `adds`.** A
  fix that serves none is one sentence, one condition or a deletion; anything larger goes on the register.
  An `adds` (a new rule, limit or behaviour the contract didn't ask for) goes on the register by default,
  and is written in this round only with a test of what the original design served, seen red first. A fix
  that bypasses or replaces an existing check quotes that check's reason first, with its `file:line`.

## Received, never re-decided

The loop hands you a `RATCHET:` line, a `CUT:` line and a blame verdict per finding. Obey them; don't
derive or soften them.

- `RATCHET: ON`: fix only correctness findings, plus the carve-out, by deleting.
- Fix only findings marked **INTRODUCED**; **EXPOSED** goes on the register, with no TODO left in the code.
  No blame verdict handed over: ask for one, never invent it.
- `CUT: ON`: only delete or revert what the last fix round added, or hand back; fix nothing else.
- Report back the two integers (fixes outside correctness under the ratchet, fixes blamed before the
  branch), both 0, and `made false by the branch` beside them.

## Before you trust a finding

**Verify it against the code first,** on the finding's own input, not a neighbour's: a reviewer can repeat
a false claim from a stale comment. Where a finding is wrong, say so with the evidence, and fix the thing
that misled it only where that is in scope. 🔴 **Before writing a fix, check that it keeps every acceptance
criterion of the contract** the round report reprints: a fix that breaks one isn't written, and the finding
goes to the user as a conflict with the contract.

🔴 **Match every file a fix would edit, and every staged path before the commit, against
`facts.protected_paths`.** A match is a hand-back: stop, name the path and the pattern it matched.

## Prove the fix

- **Plant the defect and run it both ways:** the fix in place, the test green; the fix taken out, the test
  red. A red alone can't tell "the fix works" from "the test never ran". Prove the plant landed (the
  anchor unique, and which site was mutated), and run each red and green run through the proof script, as
  `xp:test-first` does. Where something can't be covered by a test, say so out loud.
- **Run the full gate** with `xp:gate`, on the fixed tree. A repo with `gate: none` is reported as
  unverified, never as passed.

## Then commit locally, once per round, and push nothing

1. 🔴 **A round that fixes nothing makes no commit** and ends the fix rounds (LOOP.md §4). An empty commit
   buys a review of a byte-identical diff.
2. **Commit** the round's fixes, with a message that explains the reasoning, not just the change: the
   commit is what the next review reads. The `Co-Authored-By` trailer names the model as your own context
   names it; where your context holds only an API id, say so and let the user fill it in.
3. 🔴 **Never push, and never edit an issue or a pull request, from here.** The rounds are batched, and
   `xp:turn-in` pushes once, on a typed OK. A finding out of scope goes on the register, not into a
   `gh issue create`.

## The confidence call, in every round report

Where the findings landed (the core change, or the last round's own additions, which is the signal to
cut) · each fix `corrects` or `adds`, with its criterion · the severity trend, not the count (`11 → 2 → 3`
reads flat; must-fix-in-core falling to minor is the signal) · what is still unverified · the two integers
· the blame verdict per finding · new against repeat, matched by symbol. The decision to stop is the
user's: give measurements, not reassurance.
