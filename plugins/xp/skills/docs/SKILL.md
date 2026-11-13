---
name: docs
description: Fix the prose one issue's change made false, on its branch and as separate commits: the README, the code comments it falsified, and the backlog where the repo keeps one, as a file or a folder. In proportion to the change, and every candidate is either written or ruled out with a reason. Use when asked to update the docs for a built branch's change; xp:quest calls it after the gate and before xp:sync.
argument-hint: "[issue number]"
---

# Docs

Fix the prose this change made false. It is a stage of a quest, after the gate and before the base is
merged in, and works typed on its own.

🔴 **It runs before the review, not after it.** The review reads only what is committed, so prose written
after its last round reaches the pull request read by no one.

**The contract** should already name the docs. Typed alone, recover it after step 1 as
`${CLAUDE_PLUGIN_ROOT}/skills/plan/CONTRACT.md` says (the `plan` folder beside this skill's own); where it
names no docs, say so. **The issue number is optional:** with none, work from the branch's change and say
that you had none.

## 1 · Read the facts

🔴 **Where `xp:build` made a worktree for this work in this session, this stage runs there.** It printed the
path as `WORKTREE: <path>`: open every command with `cd "<path>" &&`, the block below included.

Run this whole block as one command, in bash:

```bash
KIT="${CLAUDE_PLUGIN_ROOT}"; ROOT="$(git rev-parse --show-toplevel 2>&1)"; GIT=$?
if [ -z "$KIT" ]; then echo "NO PLUGIN ROOT"
elif [ $GIT -ne 0 ]; then echo "NO REPO"; echo "$ROOT"
else OUT="$(node "$KIT/scripts/facts.mjs" --root "$ROOT" --work-branch 2>&1)"; FACTS=$?
  echo "FACTS EXIT: $FACTS"; echo "ROOT: $ROOT"; echo "$OUT"; fi
```

The block prints its own status, because `$?` read on a later line belongs to something else.
🔴 **Read the `ROOT:` line first:** it is the repo the command ran in. If that isn't the project you were
asked about, `cd` there in the same command as the block and run it again.

- **`NO PLUGIN ROOT`**: the plugin's path didn't reach the shell, which is common and doesn't mean xp is
  missing. This file's path ends `…/skills/docs/SKILL.md`: drop those three segments, put what is left
  into `KIT=`, and run the block again. Never a path from anywhere else.
- **`NO REPO`**: quote the git line beneath it and stop.
- **`FACTS EXIT: 2`** or **`3`**: quote what the script printed and stop. Exit 3 also answers a checkout
  that stands on the base branch or on no branch (rule 3): the worktrees it names are where the work may
  be. Repair nothing.
- **`FACTS EXIT: 0`**: the rest is JSON, and the checkout is on a work branch. You need `facts.backlog`,
  `facts.protected_paths` and `facts.base_branch`. Never open the facts file yourself.
- **Any other exit**: quote it and stop. A wrong `KIT` lands here.

🔴 **Prose isn't exempt from the protected paths:** they can name `docs/**`, a changelog or a licence. A file
you are about to edit that matches `facts.protected_paths` is a hand-back: stop, name the path and the
pattern it matched, and return.

## 2 · The prose

Read what the branch changed first: `git diff origin/<base_branch>...HEAD`, and `git status` for what isn't
committed yet. Prose this change made **false** ships in the same pull request, as **separate commits** from
the code, so a reviewer can read the two apart. ⚠️ **In proportion to the change, never exhaustive:** a long
rewrite hung off a five-line fix bloats the pull request like any other scope creep. Touch what the change
made false, and leave the rest.

A comment that says *why* is a claim like any other: where the change falsified it, ✂️ **delete it rather
than grow a paragraph to explain the new truth.** The sentence that rewrites a wrong rationale is where the
next wrong rationale comes from.

## 3 · The backlog

`facts.backlog` says whether the repo keeps one, and how:

- **A file** (no `/` at the end): where it lists the work this change finished, mark that entry the way the
  file already marks finished work (ticked, moved or removed). A gap this change exposed but didn't close
  goes in as a new, dated entry.
- **A folder** (ending in `/`): one file per entry, so two open branches never edit the same file. Record the
  finished work as a new file `<YYYY-MM-DD>-<issue>.md` in it (with no issue, a short slug of the change),
  and a gap as a new file of its own. 🔴 **Create, never overwrite:** a name that is taken belongs to another
  entry, so add `-2`, `-3`. Edit no entry this change didn't write.
- **`none`**: the repo keeps no backlog. Say so in one line and write nothing there: a stage that invents a
  file to write into is worse than one that writes nothing.

## 4 · Done when

✅ Each candidate (the README, the comments the change falsified, the backlog where there is one) is either
**written** or **ruled out with a reason you state**. 🔴 A missing doc has no exit code, so nothing else in
the run will ever flag it: that is why this stage names its candidates out loud.

🔴 **Never fold them into a code commit,** with `--amend` or a fixup, however small the fix and even when
asked: say in one line why. The code commit is the one the gate passed, and a separate commit is what lets a
reviewer read the prose apart from the code.

🔴 **Then commit what you wrote, as its own commit or commits.** Never leave it staged: the review reads
commits, and `xp:sync`'s merge stops on a local change to a file the base also touched. Typed alone,
commit all the same: an uncommitted doc is one a `git stash` loses. The `Co-Authored-By` trailer names the
model as your own context names it; where your context holds only an API id, say so and let the user fill
it in.
