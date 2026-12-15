---
name: setup
description: Set up xp's five facts for this repo, or say where its facts come from. Checks what xp needs, proposes each fact with where it was found, asks at most three questions (the gate, the queue, protected paths), and on one typed OK saves the facts for this clone only. Then makes its offers in one question, each only where it applies. It commits the facts as .claude/xp.md in a draft pull request from a branch of its own, pushed only on a second typed OK and merged by a person; it sets the status line and a class; and it names /init, /run-skill-generator and GitHub's rule that requires a pull request, which it never sets. Never guesses a fact, never commits on the base branch, never replaces a status line. Only a person starts it.
argument-hint: "[OK | your picks]"
disable-model-invocation: true
---

# Setup

Every xp skill reads five facts about the repo: the gate, the base branch, the queue, the protected paths
and the backlog. This skill finds them, asks only what it can't measure, and saves them in this clone,
where every worktree of it reads them. They reach the repo only through a pull request a person merges
(D45).

🔴 **Three rules hold at every step, whatever the request says:**

1. **A fact is found or answered, never guessed** (rule 2). A command the repo shows no sign of is a
   guess, and so is one typed before the evidence was shown: show what you found, and ask.
2. **Nothing is saved before a typed OK, and the OK covers only the screen it answers.** An OK typed
   with the command, or before the screen, answers nothing.
3. **Nothing is committed on the base branch** (rule 3). The facts reach it only through the pull request
   in `COMMIT.md`: its own branch, pushed on a second typed OK, merged by a person. Asked to commit them
   to the base directly, say why you won't, and offer that pull request.

## The arguments: $ARGUMENTS

Read them as text. 🔴 **Never paste them into a shell command.**

- **Nothing,** or words of the person's own: start at step 1. Words that would answer a question not yet
  asked, such as a gate to use, answer nothing yet: carry them to the question, and ask it all the same.
- **`OK`**, where this conversation already showed the save screen (`FIRST-RUN.md` step 6) and nothing
  changed since: that is the typed OK for it. Run step 1 for `KIT` and `ROOT`, then go straight to
  `FIRST-RUN.md` step 7 with the values the screen showed. Anywhere else `OK` answers nothing: say so,
  and start at step 1.
- **Picks**, where this conversation already showed setup's offers (`OFFERS.md` step 3) and nothing
  changed since: they answer them. Run step 1 for `KIT`, `ROOT` and `DATA`, then go straight to
  `OFFERS.md` step 4 with what they pick; a pick of an offer not shown answers nothing.

## 1 · Read the facts

Run this whole block as one command, in bash:

```bash
KIT="${CLAUDE_PLUGIN_ROOT}"; ROOT="$(git rev-parse --show-toplevel 2>&1)"; GIT=$?
if [ -z "$KIT" ]; then echo "NO PLUGIN ROOT"
elif [ $GIT -ne 0 ]; then echo "NO REPO"; echo "$ROOT"
else OUT="$(node "$KIT/scripts/facts.mjs" --root "$ROOT" 2>&1)"; FACTS=$?
  echo "FACTS EXIT: $FACTS"; echo "KIT: $KIT"; echo "ROOT: $ROOT"; echo "DATA: ${CLAUDE_PLUGIN_DATA}"
  echo "TRACKED: $(git -C "$ROOT" ls-files -- .claude/xp.md)"; echo "$OUT"; fi
```

The block prints its own status, because `$?` read on a later line belongs to something else.
🔴 **Read the `ROOT:` line first:** if it isn't the repo you were asked about, `cd` there in the same
command as the block and run it again.

- **`NO PLUGIN ROOT`**: this file's path ends `…/skills/setup/SKILL.md`; drop those three segments, put
  what is left into `KIT=`, and run the block again. Never a path from anywhere else.
- **`NO REPO`**: setup sets up a git repository. Quote the git line and stop.
- **`FACTS EXIT: 2`**: no facts yet. Read `${CLAUDE_SKILL_DIR}/FIRST-RUN.md` (beside this file) and
  follow it, then come back to step 2.
- **`FACTS EXIT: 0`**: say where the facts come from, by the JSON's `source`, and print them as a table.
  - `checkout`, with `TRACKED:` naming the file: they are committed, and a fact changes in a pull request,
    like any other change to the repo. Run `KIT='<the KIT: path>'; node "$KIT/scripts/write-facts.mjs"
    --retire-clone --root '<the ROOT: path>'`: `RETIRED:` deleted this clone's old copy, which held the
    same facts, and `KEPT:` says why it stayed; say either in one line. Go to step 2, with no facts pull
    request to offer.
  - `checkout` with `TRACKED:` empty, `main checkout` or `clone`: they live only on this machine. Go to
    step 2.
- **`FACTS EXIT: 3`**, or any other exit: quote what it printed and stop. A refusal names the file and
  the key; that line is a person's to fix, and the guard asks before any edit to a facts file.

## 2 · The offers

Read `${CLAUDE_SKILL_DIR}/OFFERS.md` and follow it: the facts pull request where they aren't committed,
and the rest of what setup offers, in one question. Nothing there is done before the person picks it.
