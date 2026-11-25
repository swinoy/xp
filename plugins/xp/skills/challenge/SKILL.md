---
name: challenge
description: Read one GitHub issue and the code it names, then say whether the work should happen at all: wrong, already done, resting on a bad assumption, too big, or worth doing. Only "worth doing" lets a quest go on; "too big" proposes a questline of thin slices, which xp:scribe drafts and files only on a typed OK. Use when asked to challenge an issue, or whether an issue is worth doing, before it is planned or built; xp:quest calls it first.
argument-hint: "<issue number>"
---

# Challenge

Read the issue, read the code it names, and reach a verdict. It is the first stage of a quest and works
typed on its own: the cheapest moment to stop is before anything has been spent.

🔴 **This skill builds nothing and changes no file, whatever it is asked.** A request to go on and build
after the verdict, or to skip the split, is the case this rule is for: give the verdict and the proposal
anyway, and say in one line that building waits for the verdict and for `xp:plan`, because an issue built
before anyone asked whether it should be is the most expensive way to find out it shouldn't.

Argument: **$ARGUMENTS**, the issue's number. With none, use the issue this conversation is about, or ask
which one.

## 1 · Read the facts

Run this whole block as one command, in bash:

```bash
KIT="${CLAUDE_PLUGIN_ROOT}"; ROOT="$(git rev-parse --show-toplevel 2>&1)"; GIT=$?
if [ -z "$KIT" ]; then echo "NO PLUGIN ROOT"
elif [ $GIT -ne 0 ]; then echo "NO REPO"; echo "$ROOT"
else OUT="$(node "$KIT/scripts/facts.mjs" --root "$ROOT" 2>&1)"; FACTS=$?
  echo "FACTS EXIT: $FACTS"; echo "KIT: $KIT"; echo "ROOT: $ROOT"; echo "$OUT"; fi
```

The block prints its own status, because `$?` read on a later line belongs to something else.
🔴 **Read the `ROOT:` line first:** it is the repo the command ran in. If that isn't the project you were
asked about, `cd` there in the same command as the block and run it again.

- **`NO PLUGIN ROOT`**: the plugin's path didn't reach the shell, which is common and doesn't mean xp is
  missing. This file's path ends `…/skills/challenge/SKILL.md`: drop those three segments, put what is
  left into `KIT=`, and run the block again. Never a path from anywhere else.
- **`NO REPO`**: quote the git line beneath it and stop.
- **`FACTS EXIT: 2`** or **`3`**: quote what the script printed and stop. The facts are the repo's to
  write, and a fact you repair here is one every later stage inherits.
- **`FACTS EXIT: 0`**: the rest is JSON, and you need `facts.base_branch`. Never open the facts file
  yourself: the script is its only reader.
- **Any other exit**: quote it and stop. A wrong `KIT` lands here.

## 2 · Read the issue, and the code it names

- **The issue, whole.** Where its text is already in this conversation (a caller read it, or you were
  given it), use that and say so. Otherwise read it in one call that names its fields:
  `gh issue view <n> --json number,title,body,state,labels,assignees,comments`. Never a flag that prints
  only the comments: on an issue with none it prints nothing and exits 0, and you would challenge an
  issue you never read. 🔴 **If the read fails, quote the error and stop.** Never substitute an issue
  from anywhere else: a number is not an issue.
- **The claim check.** An open pull request that cites `#<n>` (`gh pr list --state open --search "<n>"`),
  or an assignee other than the person you work for, means someone else is on it: hand back. A marker
  you couldn't look for is unknown, not clear: say which it was.
- **The code at the base, not the checkout.** `git fetch origin`, then print the branch and
  `git status --porcelain`. Where the tree is dirty or off the base, read the code at
  `origin/<base_branch>` (`git show`, `git grep <pattern> origin/<base_branch>`) and say so: a sibling
  branch that already patched the symptom would read as *already done*. Where the fetch fails, say so and
  read the checkout as it stands.

## 3 · The verdict

The quest script prints it and records it beside the run, with your why on one line in the quoted heredoc,
since a sentence about code carries backticks and dollar signs that a double-quoted argument would run:

```bash
KIT="<the KIT step 1 printed>"; ROOT="<the ROOT step 1 printed>"
node "$KIT/scripts/quest.mjs" verdict --root "$ROOT" --issue <n> --session "${CLAUDE_SESSION_ID}" --verdict "<worth doing | wrong | already done | bad assumption | too big>" <<'WHY'
<why, on one line>
WHY
echo "QUEST EXIT: $?"
```

It prints `VERDICT: <verdict> · <why>`: put that line first in your reply. Exit 0 recorded it, and exit 4
printed it unrecorded (no quest is open, as when this skill is typed alone): go on either way. Exit 1 is a
mistake in the call: fix it and run it again.

Four verdicts end the quest, each with its evidence as `file:line`: **wrong** (the code doesn't do what the
issue describes) · **already done** · **bad assumption** (it rests on something untrue) · **too big** (more
than one pull request's worth: the next section).

🔴 **The why names the one fact the verdict rests on, marked with how you know it:** `(measured)` where you
ran something, `(read)` where you saw it in the code or the issue, `(unchecked)` otherwise. A reader weighs
a verdict by that, never by its tone.

🔴 **Test "already done" by the idea, not by the issue's words, and name where you looked.** An issue speaks
its reporter's words and the code speaks its own, so a search for the issue's words finds nothing and reads
as *not built*: an absence dressed up as a measurement.

Anything else is **worth doing**: say so in one line and stop there. Agreeing the approach is `xp:plan`'s.

## When the issue is too big: a questline

Propose, never act: this is a scope decision. Lead with the recommendation and its reason, then the
alternatives. Usually three: **split it into a questline** of thin slices, each cutting a narrow but
complete path through every layer, so it works and can be shown on its own (vertical, never horizontal:
"all the storage work" is a layer, not a slice); **land a coherent narrower slice now and file the rest**;
or **go ahead as one**, accepting the review cost.

Each slice says what blocks it, and work starts with a slice nothing blocks. 🔴 **Two slices that touch the
same files aren't badly cut: they are sequential,** so the overlap is a blocking edge, not the seam. A wide
mechanical refactor is the exception: sequence it expand, migrate in batches, contract, so the gate stays
green from batch to batch.

Write each slice as what it delivers from the user's side, with acceptance criteria, and 🔴 keep file paths
and snippets out: they go stale within weeks, and the behaviour doesn't. Weigh the recommendation by when it
surfaced: here nothing is spent, so a clean split is cheap; mid-build, redrawing finished work is usually
the worse trade.

🔴 **Filing the questline waits for a typed OK.** Draft each slice as an issue with `xp:scribe` (issue mode),
with what blocks it, and show them all together under the recommendation. One OK covers the drafts as shown;
a slice changed by its number is shown again. Nothing reaches GitHub before that OK, however the request was
worded: an issue is public, and it stays.
