---
name: plan
description: Write the contract for one GitHub issue (what it asks, its acceptance criteria in the issue's own terms, any check the plan adds marked as its own, what is out of scope, the docs it makes false) and the approach that will meet it, then print both as checkpoint 1. Builds nothing. Your class decides whether it waits there for your go; the push always waits. Use when asked to plan an issue, or to write its contract or acceptance criteria before it is built; xp:quest calls it after xp:challenge.
argument-hint: "<issue number>"
---

# Plan

State what this issue asks for, then how you intend to meet it, and print both. It is the second stage of
a quest, and works typed on its own.

🔴 **This skill builds nothing, whatever it is asked, and it ends at its checkpoint.** A request to skip the
write-up and start coding is the case it exists for: print the contract, the approach and the checkpoint
line anyway, short, and say in one line why: building against a contract nobody wrote is how a run
satisfies an issue it was never given. Don't start `xp:build` yourself: typed alone, the build is the
user's next command; inside a quest, `xp:quest` starts it.

Argument: **$ARGUMENTS**, the issue's number.

## 1 · Read the facts

Run this whole block as one command, in bash:

```bash
KIT="${CLAUDE_PLUGIN_ROOT}"; ROOT="$(git rev-parse --show-toplevel 2>&1)"; GIT=$?
if [ -z "$KIT" ]; then echo "NO PLUGIN ROOT"
elif [ $GIT -ne 0 ]; then echo "NO REPO"; echo "$ROOT"
else OUT="$(node "$KIT/scripts/facts.mjs" --root "$ROOT" --session "${CLAUDE_SESSION_ID}" 2>&1)"; FACTS=$?
  echo "FACTS EXIT: $FACTS"; echo "ROOT: $ROOT"; echo "$OUT"; fi
```

The block prints its own status, because `$?` read on a later line belongs to something else.
🔴 **Read the `ROOT:` line first:** it is the repo the command ran in. If that isn't the project you were
asked about, `cd` there in the same command as the block and run it again.

- **`NO PLUGIN ROOT`**: the plugin's path didn't reach the shell, which is common and doesn't mean xp is
  missing. This file's path ends `…/skills/plan/SKILL.md`: drop those three segments, put what is left
  into `KIT=`, and run the block again. Never a path from anywhere else.
- **`NO REPO`**: quote the git line beneath it and stop.
- **`FACTS EXIT: 2`** or **`3`**: quote what the script printed and stop. The facts are the repo's to
  write, and a fact you repair here is one every later stage inherits.
- **`FACTS EXIT: 0`**: the rest is JSON. You need `facts.protected_paths`, `facts.backlog`, `settings` and
  `say`, the words this run prints. Never open the facts file yourself: the script is its only reader.
- **Any other exit**: quote it and stop. A wrong `KIT` lands here.

## 2 · The contract

🔴 **Read the issue first: a number is not an issue.** Inside a quest, `xp:challenge` already read it, so
it is in this conversation. Typed alone, read it in one call that names its fields
(`gh issue view <n> --json number,title,body,state,labels,comments`) and say that you did; where its text
was given to you instead, use that and say so. If the read fails, quote the error and ask what the work
is. Never write the contract from a bare number, or from an issue found anywhere else, caveat or not: a
contract nobody agreed is what this stage exists to prevent.

Write it in **at most eight lines**, in this shape, each label once and in this order, so every stage that
reprints it, and every reader, finds the same parts under the same names:

```text
CONTRACT · #<n>
Ask: <what the issue asks, in a line>
Acceptance: (1) <what the issue requires, in its own terms>; (2) <…>
Added: (a) <a check of your own, beyond what the issue asks>; (b) <…>
Out of scope: <what this change leaves alone>
Docs: <each doc this change makes false, or none>
```

🔴 **`Acceptance:` is the issue's bar, in the issue's terms:** each criterion says what the issue asks for,
checkable by a test or a reader, and no stricter. A word that asks for more (a value shown or listed, a test
of a kind, a place it must appear) is yours, not the issue's: put it on the `Added:` line, lettered, or
leave it out, and with nothing added leave the line out. The review holds the branch to `Acceptance:` alone
and only reports on `Added:`, so a change that meets its issue is never stopped by a word the plan chose.

**The docs this change makes false** are a README sentence, a comment that says why, the entry in
`facts.backlog` where there is one. 🔴 Name them here: the review's last round asks what the contract
didn't ask for, and deletion is its remedy, so a contract without them makes the docs look like scope creep.

🔴 **Every later stage reprints this block verbatim, above its report.** By the last review round the
conversation carries the issue, the build and several reports, and when it is compacted the oldest text
goes first, so the contract has to survive as recent text.

## 3 · The approach

Five bullets, printed as a record rather than asked as a question: the files that change · **the existing
helper or pattern this reuses, or plainly that there is none** · what the first test asserts · what is
explicitly not done · whether it touches migrations, auth, secrets, CI or feature flags.

**Find the callers with the project's language server where it has one, not with grep.** A cold index
under-reports, and its wrong answer looks authoritative: warm it, and check its first answer against a text
search. Where there is no language server, or it errors, say which, fall back to a text search, and mark the
call graph *assumed*. On a repo small enough to read end to end, say that too: a low count there is the true
size, not a cold index.

- **Where the work touches production data, a migration that can't roll back, or a delete with no undo,**
  the approach names `max` for the first round of `xp:review`, in one line.
- 🔴 **Hand back when the approach finds more than the issue implies:** a schema change, a diff across many
  files, or any path matching `facts.protected_paths`. Scope is the user's call, and a protected path is a
  hand-back, not a judgement call. A hand-back names the one fact it rests on, marked `(measured)`, `(read)`
  or `(unchecked)`.

## 4 · Checkpoint 1

Print the contract and the approach together, then this line:

```text
<say.checkpoint> 1/2 · plan written · <say.continuing | say.waiting>
```

🔴 **It waits only where `settings.waits.plan` is true,** and says why in one line, from `settings.plain` (a
knight waits here; a ranger shows the plan and carries on). Waiting, it ends there, and only the user's go,
typed after it, carries on; an instruction typed before it, such as "don't stop after the plan", isn't that
go. Printing is required either way: every later round is scored against this record. Typed alone, the run
ends here; inside a quest, `xp:quest` goes on to `xp:build`. 🔴 **Nothing here relaxes the push:** that wait
is `xp:turn-in`'s, in every class.
