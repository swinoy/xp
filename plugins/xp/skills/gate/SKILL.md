---
name: gate
description: Run this project's gate, the one command its xp facts name, and report pass or fail with the command's real output. Changes nothing. Use when asked to run the gate, or the project's checks, on the work in this checkout before it is committed; other xp skills call it too. A repo whose facts say `gate: none` has no gate, so the work is reported as unverified, never as passed.
---

# Gate

Run this project's gate as one command, then report what it printed. This skill only **reports**: no
fixes, no staging, no commits.

## 1 · Run the gate script, and wait for it

🔴 **Where `xp:build` made a worktree for this work in this session, this skill runs there.** It printed
the path as `WORKTREE: <path>`: open every command with `cd "<path>" &&`, the block below included. The
checkout you started in is the same repo, so it can pass every check here while holding none of the work.

The script reads the facts, refuses a gate the guard would stop, runs the gate in the checkout's top folder
with its whole output in a log of its own, and records the run. 🔴 **Run this whole block as one command,
in bash, in the foreground, with the longest timeout the shell tool takes, and read its output when it
returns.** Never in the background: a run left going can't bring you back once your reply ends, so in a
headless session the run stops there, with no report. A gate the timeout cuts off didn't finish: step 2
says what to report.

```bash
KIT="${CLAUDE_PLUGIN_ROOT}"; ROOT="$(git rev-parse --show-toplevel 2>&1)"; GIT=$?
if [ -z "$KIT" ]; then echo "NO PLUGIN ROOT"
elif [ $GIT -ne 0 ]; then echo "NO REPO"; echo "$ROOT"
else node "$KIT/scripts/gate.mjs" --root "$ROOT" --session "${CLAUDE_SESSION_ID}" 2>&1; echo "GATE SCRIPT EXIT: $?"; fi
```

The block prints its own status on purpose: a pipe, a command substitution, even an assignment resets
`$?`, so a status read one line later belongs to something else. In PowerShell the status is
`$LASTEXITCODE`, and `$?` there is a boolean that is not it.

🔴 **Read the `GATE ROOT:` line first.** `git rev-parse` answers about the folder the command ran in, so a
shell in another repo runs that repo's gate, and every answer below then speaks confidently about a
project nobody asked about. If it isn't the project you were asked about, `cd` there in the same command as
the block and run it again.

- **`NO PLUGIN ROOT`**: the plugin's path didn't reach the shell, which is common on a first run and
  doesn't mean xp is missing. You opened this file, so you know the answer: its path ends
  `…/skills/gate/SKILL.md`. Drop those three segments, put what is left into `KIT=`, and run the block
  again. Never take a path from anywhere else.
- **`NO REPO`**: this isn't a git working tree. Quote the git line beneath it and stop.
- **`GATE SCRIPT EXIT: 3`**, a `GATE: not run` line: nothing ran, and the line says why. No facts yet: it
  names `/xp:setup`, and the facts are set up by a person, never here. Facts the reader refused: it names
  the key, and you repair nothing, since a fact you invent here is one every later step inherits. A gate
  the guard would stop: the `gate` fact needs fixing. Quote the line and stop.
- **`GATE SCRIPT EXIT: 4`**: the repo configures no gate. Say *"This repo configures no gate
  (`gate: none`), so nothing ran and the work is unverified."* and stop. It is not an error, and it is
  never a pass.
- **A `GATE EXIT:` line**: the gate ran (the script exits 0 for green, 1 otherwise). Go to step 2.
- **Anything else**: quote it and stop. A wrong `KIT` lands here, since `node` can't find the script.

🔴 **Never run the gate's command yourself, and never a stand-in.** The script is how a run is recorded,
and a test script that looks right for the stack is not the gate: a gate that runs the wrong thing reports
green for work it never checked, which is worse than no gate at all.

## 2 · Report what you read

🔴 **The real output is shown, never a summary of it.** Quote the tail the script printed, in a code
block, under one line naming the command (`GATE:`) and its `GATE EXIT`, and name the `GATE LOG:` file that
holds the rest.

- **Stopped in step 1:** say which answer came back and quote its line. Never describe a gate run that
  didn't happen.
- **No `GATE EXIT:` line:** the gate didn't finish. Say so and quote what its output holds; never call
  that a pass or a failure.
- **`GATE EXIT: 0`:** the gate passed. Say so, with its real output.
- **`GATE EXIT: 126` or `127`:** the gate **can't run** here: its command, or a command in it, wasn't
  found (127) or couldn't be started (126). Say so, with its real output. It is no pass, and no failure
  of the work either: nothing was checked. The `gate` fact needs fixing, which `/xp:setup` asks again;
  inside a quest, the run ends here.
- **Any other `GATE EXIT`:** the gate failed. Say what failed, with its real output, and stop there:
  this skill fixes nothing. Where the gate is a chain, name the step that broke; where it is one
  command, say that rather than invent a step.

🔴 **The result is the `GATE EXIT:` line in this run's own output,** never the status the shell tool
reports: the block ends in `echo`, so that status is 0 for a red gate too. A green status is not
evidence on its own: quote the tool's own lines. If you didn't read the log, say so, rather than report a
result you inferred from a number.
