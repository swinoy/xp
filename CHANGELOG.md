# Changelog

What changed in each version of xp, in plain words, newest first. Every change under `plugins/xp/` bumps
the version, because an installed copy updates only when the version changes. Entries start at 0.1.7;
before it, each version's commit message says what it brought.

## 0.1.8

- **A quest leaves receipts** (D39), in one ledger per clone, `xp/receipts.jsonl` in its git folder, never
  committed and holding no prose. `quest.mjs` starts a quest, or resumes the open one for the same issue,
  and prints and records the challenge's verdict and the review's stop, so the line and the receipt can't
  disagree. `gate.mjs` runs the gate the facts name, refuses one the guard would stop, prints the last 40
  lines, the log and the exit code, and records the run; the gate skill now runs it instead of the command.
  `propose.mjs` records each finding it writes down, without its text.
- **A test run that measured nothing is unmeasured, never red:** a command that couldn't run, or a runner
  that rejected its call or found no test. Each proof record carries the working tree's fingerprint, so a
  red run and a green run on uncommitted work can be told apart.
- **The quest's rarer paths** (new work, too big, a quest resumed) moved to `quest/STOPS.md`, so the skill
  keeps its 150 lines.

## 0.1.7

- **A check the plan adds no longer stops a quest that met its issue** (#48, D46). `plan` writes the
  acceptance criteria in the issue's own terms, and any check of its own on an `Added:` line. The review
  holds the branch to the issue's criteria: an added check that isn't met goes on the register, gets no
  fix round, and never stops the review at *needs you*.
- **The review's scope gate is a script,** `scripts/scope.mjs`, in place of the shell function the
  review's loop carried, so the review's folder keeps room under its budget (D36).
