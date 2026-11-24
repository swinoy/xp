---
name: test-first
description: Build a feature or fix a bug with tests driving the work, one behaviour at a time. Each test is seen failing before the code that makes it pass, tests go through public interfaces so they survive refactors, and every red and green run goes through xp's proof script, which records it. Use whenever implementing a feature or bugfix, adding or changing behaviour, or writing unit or integration tests, even if the user doesn't say "test-first"; also on "red-green" or "TDD".
---

# Test first

Let tests drive the work, one behaviour at a time. The rules here govern the discipline in
`TEST-FIRST.md`, and win wherever it seems to say otherwise.

## The rules

- **The contract is the confirmation.** When the work already has a contract with acceptance criteria,
  in its issue or printed earlier in this run, those criteria are the behaviours that matter, and the
  seams that reach them are agreed: take them as the confirmation and don't stop to ask. Print the seams
  you will test, each with a one-line note on what it catches and what it misses, and go on. Only when
  there is no contract, confirm with the user which behaviours and seams matter most.
- **Every red and green run goes through the proof script.** It runs the command you give it, passes
  its output through, and records the run, so a record rather than the chat shows each test seen
  failing before the code that makes it pass:

  ```bash
  node "${CLAUDE_PLUGIN_ROOT}/scripts/proof.mjs" --root "$(git rev-parse --show-toplevel)" --behaviour "<the behaviour, in plain words>" -- <the command that runs this test>
  ```

  Give a behaviour's red run and its green run the same `--behaviour` words. Read the last line:
  `PROOF: red` or `PROOF: green` is what was recorded, and `PROOF: not recorded` stops the cycle, so
  quote it. `PROOF: unmeasured` says why no test was seen at all (the command couldn't run, or found no
  test): it is no red, so fix the command and run it again. A run any other way leaves no record. If `${CLAUDE_PLUGIN_ROOT}` arrives empty, this file's
  path ends `…/skills/test-first/SKILL.md`: drop those three segments, and what is left is xp's folder.
- **"It's a one-liner, skip the red" is the case this skill exists for.** However small the change,
  and whoever asks to write the code and its test together, the test runs red before the code exists.
  Say in one line that you kept the order and why: a one-liner is where a missed case hides, and
  watching its test fail costs a minute.
- **The gate.** Before handing off, run `xp:gate`, which reads this project's gate command from its
  facts. If there is none, say so plainly instead of inventing a command: a gate that runs the wrong
  thing reports green for work it never checked, which is worse than having no gate at all. CI is the
  re-check, never the first check.
- **A calling step's stop wins over the gate.** When the step that called this skill says to stop at a
  built tree (`xp:build` does, because the step after it gates), stop there, and say that you stopped
  short of the gate on purpose.

## On this project

This skill assumes no stack. Find out what the project in front of you actually runs, before the first
cycle rather than during it:

- **The test runner and how to run one file:** the project's README, or its `package.json`, `Makefile`
  or equivalent. Running the whole suite for each red-green step is what makes people abandon the loop.
- **The dev server, if the work needs one:** the project's README. **Never guess a port**; a health
  check against the wrong one reports "broken" for a service that is running fine.
- **The setup that tests need:** fixtures, a seeded database, a dev login. A repo that has an
  end-to-end suite usually documents its traps next to it; read that first.

## The discipline

Read `${CLAUDE_SKILL_DIR}/TEST-FIRST.md` and follow it. If `${CLAUDE_SKILL_DIR}` isn't a real folder,
the answer is this file's own folder: `TEST-FIRST.md` sits beside it. Don't go looking anywhere else.

---
_Derived from [mattpocock/skills@5beb35b](https://github.com/mattpocock/skills/tree/5beb35b040e3de97e54fa9e386d7e42d15c295c2/skills/engineering/tdd) (`tdd`). MIT licence, copyright (c) 2026 Matt Pocock: [LICENSES/mattpocock-MIT.txt](../../../../LICENSES/mattpocock-MIT.txt)._
