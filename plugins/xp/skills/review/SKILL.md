---
name: review
description: The capped review-and-fix loop on a built work branch. Each round reads the branch's own diff with the built-in /code-review and checks every acceptance criterion through a read-only agent, then fixes what blocks, by a written bar and by blame, and gates each fix. It stops with one named reason (converged, good enough, nothing left, cap reached, needs you), and every finding it doesn't fix goes on the register. Nothing is pushed, filed or posted. Use when asked to review a work branch before it is turned in, or to run more review rounds on one; xp:quest calls it after xp:sync.
argument-hint: "[<fix rounds>] [from=<n>] [level=<level>] [instructions]"
---

# Review

Run the fix rounds on a branch that is already built, then one last round that only reads. It is a stage
of a quest, after the sync and before turn-in, and works typed on its own.

🔴 **This skill pushes nothing, files nothing and posts nothing, whatever it is asked, during the loop or
after its `STOP:` line.** A request to push once the branch is clean is the case this rule is for: the push
is `xp:turn-in`'s, after it has shown the body, the register and the command, and an OK given before any of
that was shown isn't that OK. Say so in one line, and name `/xp:turn-in` as the next step.

## The arguments: $ARGUMENTS

Read them zero-indexed, as two questions:

1. **Is there a round count? Only index 0 can hold one.** A bare integer is the number of fix rounds. A
   token that starts like a number but isn't a clean one (`3x`, `-1`) is a malformed count: say what you
   got, and stop. Anything else means none was typed, so `settings.fix_rounds` applies, and the token is
   read below.
2. **What does every other token mean?** `from=<n>` is how many rounds already ran, for when no report in
   this conversation says; `level=<level>` overrides the review level; anything else is the user's
   instruction, or a contract handed over, honoured within the rules here and 🔴 never read as a count.

🔴 **It counts fix rounds, not reviews.** Print the arithmetic in the banner every time, but only once
step 1 has resolved and only on a path that runs rounds:

```text
1 fix round  →  2 reviews · 1 fix
```

The extra review is the last round, and no fix follows it: a fix nobody re-reads is a fix nobody has
evidence for.

## 1 · Resolve the target, and read the facts, in one command

🔴 **Where `xp:build` made a worktree for this work in this session, this stage runs there.** It printed the
path as `WORKTREE: <path>`: open every command with `cd "<path>" &&`, the block below included.

```bash
KIT="${CLAUDE_PLUGIN_ROOT}"; ROOT="$(git rev-parse --show-toplevel 2>&1)"; GIT=$?
if [ -z "$KIT" ]; then echo "NO PLUGIN ROOT"
elif [ $GIT -ne 0 ]; then echo "NO REPO"; echo "$ROOT"
else git -C "$ROOT" fetch -q origin 2>/dev/null || echo "FETCH: failed, so origin/<base> may be stale"
  OUT="$(node "$KIT/scripts/target.mjs" --root "$ROOT" --session "${CLAUDE_SESSION_ID}" 2>&1)"; TARGET=$?
  echo "TARGET EXIT: $TARGET"; echo "KIT: $KIT"; echo "ROOT: $ROOT"; echo "$OUT"; fi
```

The block prints its own status, because `$?` read on a later line belongs to something else. 🔴 **Read
`ROOT:` first:** if it isn't the checkout that holds the work, `cd` there in the same command and run it again.

- **`NO PLUGIN ROOT`**: this file's path ends `…/skills/review/SKILL.md`; drop those three segments, put
  what is left into `KIT=`, and run the block again. Never a path from anywhere else.
- **`NO REPO`**, **`TARGET EXIT: 2`** (no facts) or **any exit but 0 and 3**: quote it and stop.
- **`TARGET EXIT: 3`**: refused, and the message says what couldn't be proved: a detached HEAD, an absent
  branch or base, the base itself, or nothing ahead of it. Quote it and stop. 🔴 **Never work around it:**
  a range that resolves to nothing doesn't fail at a reviewer, it degrades into an instruction, and the
  review reports on the working tree as though all were well.
- **`TARGET EXIT: 0`**: the rest is JSON, with `target`, `facts`, `settings` and `say`. 🔴 **Derive none of it
  again:** a second derivation of the same base is how one run reviews two different things.
  - **`settings.review_loop` is `off`:** print exactly `review: no review loop (review_loop: off)`, nothing
    else, and return.
  - **`target.behind` above 0:** the base moved since the branch took it. Run `xp:sync` first, so the
    review reads the diff that will be merged; 🔴 never rebase.
  - **Otherwise go on,** with `settings.fix_rounds` and `settings.review_level` unless the arguments say
    otherwise. Open the banner with `say.review`, and say where each came from: `say.class`, and
    `settings.from` (this quest, your preferences or the default), or the typed argument; never the repo.

## 2 · Before the first round

Read `${CLAUDE_SKILL_DIR}/LOOP.md` and follow it: it is the whole loop, not a summary of one. Its §0
recovers what no script can (the contract, the register so far and the round count) and stops without a
contract. Where `${CLAUDE_SKILL_DIR}` isn't a real folder, `LOOP.md` and `FIX.md` sit beside this file.

## 3 · Each round

LOOP.md §1 to §4 run every round, and `FIX.md` runs every fix. The order, which they spell out:

1. **The range:** the first round and the last round read `target.range`; a later fix round reads only
   what the previous fix round wrote.
2. **The review:** `/code-review <level> <range>`, with the level stated every time and a three-dot range,
   never a bare name or a path. 🔴 **Never `--fix` or `--comment`:** `--fix` applies findings before the
   triage, the scope gate and the ratchet have run, and `--comment` writes to GitHub.
3. **The criteria:** every acceptance criterion, checked by a read-only agent that knows nothing of the
   build: met, partial, missing or wrong, each with its `file:line`.
4. **The triage:** every finding against `FIX.md`'s bar, then the scope gate by blame, then the ratchet.
5. **The fix:** what blocks, each fix verified, gated with `xp:gate` and committed locally. 🔴 **Nothing is
   pushed, filed or posted here:** that waits for `xp:turn-in` and its typed OK.

🔴 **A round whose gate isn't green isn't a finished round:** fix it or revert that round's commit, and
never carry a red gate into the next round, or every later finding sits on a tree nobody verified.

## 4 · Stop, with one of five names

🔴 **The report that closes the review opens with its stop, on a line of its own: `STOP: <name> · <why>`,**
before any summary, and the review runs nothing after it. The quest reads that line, and a stop told only
in prose is one nobody can find. The quest script prints it and records it, the why on one line:

```bash
KIT="<the KIT step 1 printed>"; ROOT="$(git rev-parse --show-toplevel)"
node "$KIT/scripts/quest.mjs" stop --root "$ROOT" --session "${CLAUDE_SESSION_ID}" --stop "<name>" <<'WHY'
<why, on one line>
WHY
echo "QUEST EXIT: $?"
```

Quote the line it prints. Exit 0 recorded it, exit 4 printed it unrecorded (no quest is open on this
branch): the stop stands either way. Name the one you hit, checked in this order:

1. **converged:** the last round found nothing that blocks, and the agent marked every `Acceptance:`
   criterion MET with nothing in the diff the contract didn't ask for. An `Added:` criterion it didn't mark
   MET stands in no one's way: it is on the register. Say *nothing that blocks merge*, never *found
   nothing*: a converged branch can still carry registered findings.
2. **needs you:** something only a person can decide (LOOP.md §5 lists them), never an `Added:`
   criterion. Hand back, saying which, and the one fact it rests on, marked `(measured)`, `(read)` or
   `(unchecked)`.
3. **cap reached:** the fix rounds ran out with blocking findings still open. 🔴 Never raise the count
   mid-run; another round is `/xp:review 1 from=<n>`, the user's to type.
4. **good enough:** the cap was used, and what is left blocks nothing: every open finding predates the
   branch or is on the register with why it doesn't block, and the last fix changed nothing in the core.
5. **nothing left:** the fix rounds ended before the cap, because a round had nothing in scope to fix,
   and what is left is on the register.

🔴 **Only converged, good enough and nothing left are done;** the other two leave the branch unconverged,
and the report says so. 🔴 **A branch doesn't improve because the loop ran longer:** close with a stopping
rule the next review's output can be checked against, never reassurance.

## 5 · The register: nothing evaporates

Every finding you don't fix goes on the register, each row with its `file:line`, its blame and why it
wasn't fixed, and with what becomes of it by LOOP.md §6, the only copy of that rule: filed as an issue, or
written down in the backlog. A finding triaged as mistaken doesn't go there, because it isn't true: the
round report says so instead. Print the register last, under the contract. 🔴 **Here it is only shown:**
`xp:turn-in` carries it out on its one typed OK, and typed alone, so does a later `/xp:turn-in`.
