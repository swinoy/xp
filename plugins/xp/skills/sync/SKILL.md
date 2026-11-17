---
name: sync
description: Bring a work branch up to date with its base before it is reviewed. Fetches, merges the remote base in, resolves any conflict by what each side meant rather than by which side applies, then runs the gate again on the merged tree through xp:gate. Use when asked to sync a work branch with its base, or to merge the base into it; xp:quest calls it after xp:docs.
argument-hint: "[no arguments]"
---

# Sync

Bring the branch up to date with its base, then prove the merged tree still passes. It is a stage of a
quest, after the docs and before the review, and works typed on its own on any work branch that is behind.

🔴 **This skill never rebases, whatever it is asked.** Asked for a rebase, or for a straight history
instead of a merge, said to you or passed as its arguments (here: "$ARGUMENTS"), neither merge nor rebase:
stop here, before anything below runs, as a hand-back. A merge is not what the user asked for, and a rebase
is the one thing this skill never does, so the choice is theirs. Say in one line why sync never rebases,
then name the two ways on: `/xp:sync` typed again merges, and a rebase by hand, outside xp, leaves xp's
records naming commits that no longer exist. A straight history on the base can still come from how the
pull request is merged. Whether the branch was pushed changes nothing, since the harm isn't to anyone's
clone: a rebase rewrites every commit on the branch, so the commits the gate passed, the review read and
the proof records point at are replaced by new ones nobody checked, and this stage can't see every record
that names them.

🔴 **It runs before the review.** A merge after the last review means the tree you push isn't the tree
that was read, and the conflicts that matter leave no marker at all: a renamed helper, a changed signature
or an invariant someone else moved all merge cleanly, and fail at run time.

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
  missing. This file's path ends `…/skills/sync/SKILL.md`: drop those three segments, put what is left
  into `KIT=`, and run the block again. Never a path from anywhere else.
- **`NO REPO`**: quote the git line beneath it and stop.
- **`FACTS EXIT: 2`** or **`3`**: quote what the script printed and stop. Exit 3 also answers a checkout
  on the base branch or on no branch (rule 3): a merge commit there would land on the base. Repair nothing.
- **`FACTS EXIT: 0`**: the rest is JSON, and the checkout is on a work branch. You need
  `facts.base_branch` and `facts.protected_paths`. Never open the facts file yourself.
- **Any other exit**: quote it and stop. A wrong `KIT` lands here.

## 2 · Merge the remote base

`git fetch origin`, then merge, with the message and its trailer given up front so nothing needs amending
afterwards: `git merge origin/<base_branch> -m "Merge origin/<base_branch> into <branch>" -m
"Co-Authored-By: <your model, as your own context names it> <noreply@anthropic.com>"`. Where the fetch
fails, or there is no `origin`, quote it and stop: a merge of a local copy of the base, called a sync, would
prove nothing.

Where git answers *Already up to date*, the tree didn't change: say so and stop here, since the last gate
still describes this tree.

## 3 · Resolve by intent

Resolve conflicts here, by intent: say in one line what each side was trying to do before you choose.
Taking whichever side applies cleanly is how a merge quietly reverts somebody's fix.

- 🔴 **A conflict inside `facts.protected_paths` is a hand-back, not a resolution:** resolving it edits a
  protected file. Name the path and the pattern it matched, leave the merge unfinished, and return. What the
  base brings in without a conflict is the base's change, not yours, and needs no hand-back.
- 🔴 **A hard conflict can be the challenge arriving late.** Where the base has moved so the issue is already
  done, or no longer right, stop and say so in `xp:challenge`'s words rather than force a resolution.
- **The merge commit is yours,** a resolution included: where your context holds only an API id for your
  model, say so in the trailer's place and let the user fill it in.
- Where the merge touched a dependency manifest or a lockfile, reinstall as the project's README says before
  the gate, or the gate checks new metadata against old packages, green here and red in CI.

## 4 · Gate the merged tree, in full

Run `xp:gate` on the merged tree, in the worktree where there is one. Not a subset, and not the earlier
result: the tree changed, so the earlier green describes a tree that no longer exists. Its real output is
shown, as that skill says.

🔴 **Red here stops the run.** A branch that passed before the merge and fails after it is exactly what this
stage exists to find; carried forward, the failure would surface in CI after the push. A repo with
`gate: none` is reported as unverified, never as passed.
