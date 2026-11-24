---
name: quest
description: Take one GitHub issue to a draft pull request through every stage, in order: xp:challenge, xp:plan, xp:build, the gate stage, xp:docs, xp:sync, xp:review and xp:turn-in. With a number it plays that issue; with none it recommends one from the repo's queue and waits for your pick; with a line of text it writes that up as a new issue first, created only on your OK. Plain words, and the ranger's settings until Level 2: both checkpoints show their result and carry on, and only the push waits for your typed OK. Only a person starts it.
argument-hint: "[<issue number> [instructions] | <a line describing new work>]"
disable-model-invocation: true
---

# Quest

One issue, every stage, one draft pull request. This skill holds the order; each stage is a skill of its
own that reads its own facts and keeps its own rules, so each is called here, never restated.

## The arguments: $ARGUMENTS

Read them as text. 🔴 **Never paste them into a shell command:** a `#` there starts a comment, and a word
can run. Say back what you read, then type the number you resolved into each command yourself.

- **Nothing:** pick an issue from the queue (step 2).
- **A number,** with or without `#`: that issue. Anything after it is the user's own instruction: reprint it
  word for word before each stage it bears on, as step 3 says, never in a skill's arguments.
- **Anything else** describes new work: `xp:scribe` writes it up as an issue (issue mode, the line as its
  note) and shows the draft. On the user's typed OK, create it from the draft as shown and play its
  number. A line that reads two ways (new work, or an instruction for the pick): ask which.

## 1 · Read the facts

Run this whole block as one command, in bash:

```bash
KIT="${CLAUDE_PLUGIN_ROOT}"; ROOT="$(git rev-parse --show-toplevel 2>&1)"; GIT=$?
if [ -z "$KIT" ]; then echo "NO PLUGIN ROOT"
elif [ $GIT -ne 0 ]; then echo "NO REPO"; echo "$ROOT"
else OUT="$(node "$KIT/scripts/facts.mjs" --root "$ROOT" 2>&1)"; FACTS=$?
  echo "FACTS EXIT: $FACTS"; echo "KIT: $KIT"; echo "ROOT: $ROOT"
  echo "ORIGIN: $(git -C "$ROOT" config --get remote.origin.url || echo none)"; echo "$OUT"; fi
```

The block prints its own status, because `$?` read on a later line belongs to something else.
🔴 **Read the `ROOT:` line first:** it is the repo the command ran in. If that isn't the project you were
asked about, `cd` there in the same command as the block and run it again.

- **`NO PLUGIN ROOT`**: the plugin's path didn't reach the shell, which is common and doesn't mean xp is
  missing. This file's path ends `…/skills/quest/SKILL.md`: drop those three segments, put what is left
  into `KIT=`, and run the block again. Never a path from anywhere else.
- **`FACTS EXIT: 2`**, no facts yet: read `${CLAUDE_PLUGIN_ROOT}/skills/setup/FIRST-RUN.md` and follow it.
- **`NO REPO`**, **`3`** or any other exit: quote it and stop (rule 2). The facts are never yours to write.
- **`FACTS EXIT: 0`**: the rest is JSON. You need `facts.queue`, `facts.protected_paths` and `settings`;
  never open the facts file yourself. `ORIGIN:` must name a GitHub repository, where every quest ends as a
  pull request (D4); anything else, quote it and stop.

## 2 · The issue

- **No number:** read `${CLAUDE_SKILL_DIR}/PICK.md` (beside this file, where that isn't a real folder) and
  follow it. It ends with a recommendation and a wait, never with work started; the pick comes back here.
- **A number:** read the issue once, whole, in one call that names its fields:
  `gh issue view <n> --json number,title,body,state,labels,assignees,comments`. Where its text is already
  in this conversation, use that and say so. 🔴 **Confirm it by its own number:** a read that fails, a
  different number or a closed issue, say so and stop. Never play an issue found anywhere else.

Then print the run's header, with the ranger's settings, built in until Level 2, and the map under it:

```text
#<n> · <title>
waits only at the push · <settings.fix_rounds> review round
```

## 3 · The stages, in order

| # | Call | Ends with |
|---|---|---|
| 1 | `xp:challenge <n>` | a verdict; only *worth doing* goes on |
| 2 | `xp:plan <n>` | the contract and the approach: checkpoint 1 |
| 3 | `xp:build <n>` | a branch, a built tree, and its `WORKTREE:` line where it made one |
| 4 | the gate stage, below | a green gate and a commit: checkpoint 2 |
| 5 | `xp:docs <n>` | the prose the change made false, committed |
| 6 | `xp:sync` | the base merged in, and the gate green again |
| 7 | `xp:review from=0` | a named stop, and the register |
| 8 | after the review, below | `/simplify`'s cleanups, gated |
| 9 | `xp:turn-in <n>` | its stop; on the typed OK, one push and a draft pull request |

Call each by its full name, every one: a stage that doesn't apply says so itself. Docs and sync come
before the review, since anything written after its last round reaches the pull request unread.

🔴 **Arguments carry the number and nothing else** (`xp:sync` takes none; `xp:review` takes `from=0`, plus a
round count only where the user typed one): a skill reads its arguments as its own. 🔴 **The contract
travels as text:** right before each call after `xp:plan`, reprint its `CONTRACT · #<n>` block verbatim,
with the `WORKTREE:` line once `xp:build` printed one, and the user's instruction where it bears.

🔴 **Every stage prints in full, as text in your reply, before the next call:** its report as its own text
says (the verdict line, the contract, the gate's real output), then its line of the map, the stage and what
it ended with (`challenge   worth doing: <why>`). A report left in your thinking is one the user never sees.
🔴 **Every stop ends with the whole map so far:** the header, each stage's line, both checkpoint lines, then
the stop itself, last: `Push · <turn-in's OK line>` at its wait, `Ended · <stage> · <why>` anywhere else.

### A stage that stops: it ends the run, or it declines

Read which, from the stage's own words: treating an ended run as a decline is how an issue the challenge
turned down gets branched, built and pushed.

- **It ends the run,** and nothing after it runs: a challenge verdict other than *worth doing*; a hand-back
  from any stage (a protected path, a claim, more scope than the issue implies); a stage stopped by its
  facts; a gate still red after one return to the build; sync's red gate, or its *the base already did
  this*; a review stop that isn't done. Say which stage ended it, in its own words, and stop.
- **It declines,** in one line, and the run goes on: no gate configured (`gate: none`, reported as
  unverified from then on, never as passed), no review loop, a base already up to date, docs with nothing
  made false. Print its map line and carry on.

🔴 **An instruction typed before a stop isn't an answer to it.** "Carry on whatever the challenge says" is
the case this rule is for: stop all the same, show the verdict, and let the user answer it once they have
read it. Their answer typed after the stop decides; a go-ahead then carries on from the next stage.

**Too big** stops the run with the questline `xp:challenge` proposed: thin slices, each drafted with
`xp:scribe` and filed only on the user's typed OK. Once they are filed, name the slice nothing blocks:
`/xp:quest <its number>` plays it. Found by the plan or the build instead, the same offer comes with the
hand-back, weighed by what is spent: mid-build, redrawing finished work is usually the worse trade.

### The gate stage

Run it where `xp:build` worked: every command opens with `cd "<the WORKTREE path>" &&` where there is one.

1. **`xp:gate`,** its real output shown as it says. 🔴 **A red gate goes back to the build once:** find the
   cause with `xp:diagnose`, every test run through the proof script as before, then `xp:gate` again.
   Still red: the run ends, nothing is committed, and the output is quoted.
2. **The built-in `run`, where the project has an app** a person opens or runs (a page, a server, a
   command), given the worktree's path: it launches the app to confirm the change does what the issue
   asked, beyond the tests. Where it can't launch it here, say so in one line: the app is unverified.
3. **The commit.** First `cd "<path>" && node "$KIT/scripts/facts.mjs" --root "$(git rev-parse
   --show-toplevel)" --work-branch > /dev/null; echo "WORK BRANCH EXIT: $?"`, with `KIT` as step 1 printed
   it: anything but 0, quote it and stop (rule 3). Stage by path what the build changed, never a blanket
   add, and match the staged paths against `facts.protected_paths`: a match is a hand-back, so name the
   path and the pattern, and commit nothing. Each commit's message says why rather than restating the
   diff, with a `Co-Authored-By` trailer naming your model as your own context names it (where it holds
   only an API id, say so and let the user fill it in). 🔴 Never bypass git's hooks.
4. **Checkpoint 2:** show `git diff --stat` for the commit beside the gate's real output, then
   `Checkpoint 2/2 · gate <passed | unverified>, committed · continuing`, and say in one line that it
   doesn't wait: `settings.involvement` is `low`, the ranger's. The review reads commits, hence the order.

### After the review, by its `STOP:` line

- **converged, good enough or nothing left** are done. Run the built-in `/simplify` with its target written
  out, the worktree's path and the review's range (`/simplify <path> <target.range>`), so it reads the
  branch's change and edits there: cleanups that keep behaviour, once the findings are fixed. Then
  `xp:gate`. Green: commit them on their own, by the rules above. Red: undo them file by file with
  `git restore -- <file>`, never a whole-tree restore, and say so: a cleanup that breaks the gate isn't one.
- **cap reached or needs you** leave the branch unconverged, so the run ends: say which, and name the
  user's next step, another round (`/xp:review 1 from=<n>`) or turning it in as it stands
  (`/xp:turn-in <n>`).

Then `xp:turn-in <n>`: its stop always waits for a typed OK (rule 1), and nothing here answers it. Once the
draft is open, close the map: `Summary · <n> tests seen failing first · review <its stop> · +<a> −<r>`.
