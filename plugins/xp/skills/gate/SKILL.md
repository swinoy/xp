---
name: gate
description: Run this project's gate, the one command its xp facts name, and report pass or fail with the command's real output. Changes nothing. Use when asked to run the gate, or the project's checks, on the work in this checkout before it is committed; other xp skills call it too. A repo whose facts say `gate: none` has no gate, so the work is reported as unverified, never as passed.
---

# Gate

Run this project's gate as one command, then report what it printed. This skill only **reports**: no
fixes, no staging, no commits.

## 1 · Ask what the gate is

🔴 **Where `xp:build` made a worktree for this work in this session, this skill runs there.** It printed
the path as `WORKTREE: <path>`: open every command with `cd "<path>" &&`, the blocks below included. The
checkout you started in is the same repo, so it can pass every check here while holding none of the work.

Run this whole block as one command, in bash:

```bash
KIT="${CLAUDE_PLUGIN_ROOT}"
ROOT="$(git rev-parse --show-toplevel 2>&1)"; GIT=$?
if [ -z "$KIT" ]; then echo "NO PLUGIN ROOT"
elif [ $GIT -ne 0 ]; then echo "NO REPO"; echo "$ROOT"
else
  OUT="$(node "$KIT/scripts/facts.mjs" --root "$ROOT" 2>&1)"; FACTS=$?
  echo "FACTS EXIT: $FACTS"; echo "ROOT: $ROOT"; echo "$OUT"
fi
```

The block prints its own status on purpose: a pipe, a command substitution, even an assignment resets
`$?`, so a status read one line later belongs to something else. In PowerShell the status is
`$LASTEXITCODE`, and `$?` there is a boolean that is not it.

🔴 **Read the `ROOT:` line first.** `git rev-parse` answers about the folder the command ran in, so a
shell in another repo returns that repo's gate, and every branch below then answers confidently about a
project nobody asked about. If it isn't the project you were asked about, `cd` there in the same command
as the block and run it again.

- **`NO PLUGIN ROOT`**: the plugin's path didn't reach the shell, which is common on a first run and
  doesn't mean xp is missing. You opened this file, so you know the answer: its path ends
  `…/skills/gate/SKILL.md`. Drop those three segments, put what is left into `KIT=`, and run the block
  again. Never take a path from anywhere else.
- **`NO REPO`**: this isn't a git working tree. Quote the git line beneath it and stop.
- **`FACTS EXIT: 2`**: the repo has no facts yet. Quote what the script printed, which names
  `/xp:setup`, and stop: the facts are set up by a person, never here.
- **`FACTS EXIT: 3`**: the facts were refused, and the message names the key. Quote it and stop. Repair
  nothing: a fact you invent here is one every later step inherits.
- **`FACTS EXIT: 0`**: the rest is JSON. Take `facts.gate` and nothing else. Never open the facts file
  yourself: the script is its only reader, and a value it refuses is one you must not act on.
  - **`none`**: the repo configures no gate. Say *"This repo configures no gate (`gate: none`), so
    nothing ran and the work is unverified."* and stop. It is not an error, and it is never a pass.
  - **anything else**: that string is the gate command. Go to step 2.
- **Any other exit**: quote the line and stop. A wrong `KIT` lands here, since `node` exits 1 on a
  script it can't find.

🔴 **Never run a stand-in.** A test script that looks right for the stack is not the gate. A gate that
runs the wrong thing reports green for work it never checked, which is worse than no gate at all.

## 2 · Run it, in the background

`facts.gate` is the one fact that is executed. No allow-list can tell a good command from a bad one; what
keeps it safe is that the facts file is committed, so the command is reviewed like the rest of the code.
Use its decoded value: the JSON shows quotes escaped, so paste what the string holds, and change nothing
else about it.

🔴 **Run this block in the background and wait for the notice that it ended.** How long a gate takes isn't
known until it has run, and a foreground call stops at ten minutes. Where the shell tool has no
background mode, run it in the foreground with the longest timeout it takes.

No variable carries over from step 1, so paste its `ROOT:` path between the quotes, exactly as printed:

```bash
EXPECT='<the path step 1 printed after ROOT:>'
ROOT=""; cd "$EXPECT" && ROOT="$(git rev-parse --show-toplevel)"
if [ "$ROOT" != "$EXPECT" ]; then
  echo "SAME ROOT: no"; echo "STEP 1 ROOT: $EXPECT"; echo "FOUND THERE: ${ROOT:-nothing}"
elif LOG="$(mktemp "${TMPDIR:-/tmp}/xp-gate.XXXXXX")"; then
  echo "SAME ROOT: yes"
  STATUS=0
  { <the decoded gate command>; } > "$LOG" 2>&1 || STATUS=$?
  tail -40 "$LOG"
  echo "GATE LOG: $LOG"
  echo "GATE EXIT: $STATUS"
else
  echo "NO LOG FILE: mktemp failed, so the gate did not run"
fi
```

- **The block compares the roots, not you,** and runs the gate only when they match. On Git Bash one
  folder prints several ways (`git rev-parse` with the drive letter, `pwd` with a leading `/c`), so a
  comparison by eye fails on correct runs; both sides here come from `git rev-parse`. On
  `SAME ROOT: no`, copy the path again from step 1. Never drop the comparison to get the gate to run.
- **`|| STATUS=$?` takes the status on the same line,** before `tail` overwrites it. Each run writes a
  log of its own, named on the `GATE LOG:` line: every session on a machine shares one temp folder, so
  a fixed file would let a gate running beside this one put its lines into this run's output.
- 🔴 **The result is the `GATE EXIT:` line in this run's own output,** never the status the background
  notice reports: the block ends in `echo`, so that status is 0 for a red gate too.

## 3 · Report what you read

🔴 **The real output is shown, never a summary of it.** Quote the tail the block printed, in a code
block, under one line naming the command and its `GATE EXIT`, and name the log that holds the rest.

- **Stopped in step 1:** say which answer came back and quote its line. Never describe a gate run that
  didn't happen.
- **`SAME ROOT: no` or `NO LOG FILE`:** say the gate didn't run, and quote the lines beneath it.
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

A green status is not evidence on its own: quote the tool's own lines. If you didn't read the log, say
so, rather than report a result you inferred from a number.
