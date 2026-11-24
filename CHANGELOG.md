# Changelog

What changed in each version of xp, in plain words, newest first. Every change under `plugins/xp/` bumps
the version, because an installed copy updates only when the version changes. Entries start at 0.1.7;
before it, each version's commit message says what it brought.

## 0.1.10

- **The game's hook**, `hooks/game.mjs` (D39, D40), on five events. A stage the model starts or you type
  leaves a receipt. A `gh pr create` that opened a pull request leaves one, and at the end of that turn the
  quest is scored and the level-complete card shown to you alone, as the hook's message. When gh can't be
  asked, the score waits for the next turn's end. After a refusing verdict, your very next prompt decides:
  exactly `agree` scores the refusal and answers with the card, which the model never sees; anything else
  declines it. `agree` sent twice changes nothing. The hook fails open and its idle path runs no git.
- **A quest turned down at the challenge** now ends by asking you to type `agree` if the verdict is right.

## 0.1.9

- **The scorer** (D40, D41): `scripts/save.mjs`, which only the game's hook will import, prices a quest
  turned in against the table in `game/xp.json`, from its receipts, one `gh pr view` and local git: the
  quest itself 100, each behaviour seen red then green 10 (at most 5), a converged review 30, a diff under
  200 changed lines 20, a red gate caught 15, docs kept true 10. A refusal you agree with pays 50, once per
  issue. Levels and titles follow `game/titles.json`, the eight badges `game/achievements.json`.
- **The save file**, `xp/save.json` in your Claude configuration folder: written under a lock through a
  file renamed into place, never when it can't be read or is newer than this xp, keeping keys it doesn't
  know, and unchanged by scoring a quest twice. `save.mjs --stats` and `--check` only read it.
- **The level-complete card** is drawn here, for the hook to show you at Level 2's next step.
- **The blind check** now also runs the model's scripts after a quest is scored, and fails if what they
  print names the game.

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
