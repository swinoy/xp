---
name: diagnose
description: A disciplined diagnosis loop for hard bugs and performance regressions. Builds a fast feedback loop first, then ranked falsifiable hypotheses, then a fix whose regression test is seen failing first, with its red and green runs recorded by xp's proof script. Use when the user says "diagnose this" or "debug this", reports a bug, says something is broken, throwing, failing or flaky, or describes a performance regression.
---

# Diagnose

A discipline for hard bugs: a feedback loop first, then ranked falsifiable hypotheses, then a fix with a
regression test. The rules here govern the discipline in `DIAGNOSE.md`, and win wherever it seems to say
otherwise.

## The rules

- **Read before you hypothesise, not before the loop.** Once the loop is red and before you rank a
  single hypothesis, get a clear mental model of the modules this bug actually runs through: where the
  entry point is, where the data comes from, where the boundary to anything external sits. A hypothesis
  about code you have not read is a guess wearing a lab coat.
- **Never guess a port.** Start a dev server the way the project's README says, and read the port off
  what it actually printed rather than assuming the framework's default.
- **Verify the artefact, not the exit code.** When you re-run the loop to prove the fix, read what it
  printed; a green status says the check ran, not that the bug is gone.
- **"It's obviously X, just patch it" is the case this skill exists for.** A cause someone is sure of is
  a hypothesis like any other: the loop goes red first, and the regression test is seen red before the
  fix and green after it. Say in one line that you kept the order and why: a sure cause is wrong often
  enough that skipping the loop costs more than it saves.
- **The regression test's red and green runs go through the proof script,** which records each one, so
  a record rather than the chat shows the test seen failing before the fix:

  ```bash
  node "${CLAUDE_PLUGIN_ROOT}/scripts/proof.mjs" --root "$(git rev-parse --show-toplevel)" --behaviour "<the bug, as the user saw it>" -- <the command that runs the regression test>
  ```

  Give the red run and the green run the same `--behaviour` words. Read the last line: `PROOF: red` or
  `PROOF: green` is what was recorded, and `PROOF: not recorded` stops the fix, so quote it.
  `PROOF: unmeasured` saw no test at all (the command couldn't run, or found no test): it is no red, so
  fix the command and run it again. If
  `${CLAUDE_PLUGIN_ROOT}` arrives empty, this file's path ends `…/skills/diagnose/SKILL.md`: drop those
  three segments, and what is left is xp's folder.

### If 3+ fixes have failed: STOP

Count your fix attempts. If you have tried **three or more** and the bug persists, especially if each fix
revealed a *new* problem in a different place, or each needed "massive refactoring", **stop. Do not
attempt fix #4.** This is not a failed hypothesis; it is a **wrong architecture**. Ask the fundamentals:
is this pattern sound, or are we sticking with it through inertia? Surface it to your human partner and
question the approach before writing more code.

### Then ask: what would have prevented this bug?

Once the fix is in and the cleanup is done, ask it. If the answer is architectural (no good test seam,
tangled callers, hidden coupling), say so and raise it with your human partner. Make that recommendation
*after* the fix is in: you have more information now than when you started.

## The discipline

Read `${CLAUDE_SKILL_DIR}/DIAGNOSE.md` and follow it. If `${CLAUDE_SKILL_DIR}` isn't a real folder, the
answer is this file's own folder: `DIAGNOSE.md` sits beside it. Don't go looking anywhere else.

---
_Derived from [mattpocock/skills@5beb35b](https://github.com/mattpocock/skills/tree/5beb35b040e3de97e54fa9e386d7e42d15c295c2/skills/engineering/diagnosing-bugs) (`diagnosing-bugs`). MIT licence, copyright (c) 2026 Matt Pocock: [LICENSES/mattpocock-MIT.txt](../../../../LICENSES/mattpocock-MIT.txt)._
