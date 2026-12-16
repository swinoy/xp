---
name: build
description: Build one GitHub issue's change on a branch of its own. Fetches the base and branches off it, in a worktree of its own (in .worktrees/ where the repo ignores that folder, else beside your checkout) unless your preferences turn worktrees off, then builds through xp:test-first, or xp:diagnose for a bug, so every test is seen failing first and every run is recorded by the proof script. Stops at a built tree, with no gate and no commit. Use when asked to build or implement an issue that has a contract; xp:quest calls it after xp:plan.
argument-hint: "<issue number>"
---

# Build

Branch, then build. They are one stage because branching before the first edit is what makes the build
safe at all. It is the third stage of a quest, and works typed on its own.

Argument: **$ARGUMENTS**, the issue's number.

**The contract.** Inside a quest, `xp:plan` printed it. Typed alone, recover it after step 1 as
`${CLAUDE_PLUGIN_ROOT}/skills/plan/CONTRACT.md` says (the `plan` folder beside this skill's own), and say
which source gave it; here the issue alone is enough. 🔴 Never write one yourself.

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
  missing. This file's path ends `…/skills/build/SKILL.md`: drop those three segments, put what is left
  into `KIT=`, and run the block again. Never a path from anywhere else.
- **`NO REPO`**: quote the git line beneath it and stop.
- **`FACTS EXIT: 2`** or **`3`**: quote what the script printed and stop. The facts are the repo's to
  write, and a fact you repair here is one every later stage inherits.
- **`FACTS EXIT: 0`**: the rest is JSON. You need `facts.base_branch`, `facts.protected_paths` and
  `preferences.worktrees`. Never open the facts file yourself: the script is its only reader.
- **Any other exit**: quote it and stop. A wrong `KIT` lands here.

🔴 **This stage edits files, so the protected paths are read here.** Anything you are about to touch that
matches `facts.protected_paths` is a hand-back: stop, name the path and the pattern it matched, and return.

## 2 · Branch before you edit

🔴 **Never on the base branch, however small the change and whoever asks** (rule 3). A request to skip the
branch and edit the base directly is the case this rule is for: branch anyway, and say in one line why: a
change on the base skips the gate, the review and the wait before the push that a branch gets. That nothing
is committed yet changes nothing, since the harm starts at the first edit: edits on the base mix with
whatever else that checkout holds, the proof script records each red and green run under the branch it
ran on, and the commit and every stage after it refuse a checkout on the base.

`git fetch origin`, then branch off `origin/<base_branch>`, never off a stale local copy. A fetch that fails
stops the stage: quote it, because every branch is cut from the remote base. Name the branch
`feat/<n>-<slug>`, or `fix/<n>-<slug>` for a bug, with the slug from the issue's title. 🔴 **Always
`--no-track`:** without it the branch tracks the base, and a bare `git push` would aim at the base branch;
`xp:turn-in` sets the right upstream when it pushes.

**Where `preferences.worktrees` is `on`,** the default, make a worktree, never a `git switch` in this
checkout: a switch moves this checkout off whatever branch it is on, silently when the tree is clean, under
anyone else working in it.

- 🔴 **Make it with this block, as it stands: the shell picks the path from git's answer, never you.**
  Where the repo ignores `.worktrees/`, it goes there; only where it doesn't, beside the repo:

  ```bash
  WT=".worktrees/<n>"; git check-ignore -q "$WT" || WT="../<repo>-<n>"
  git worktree add --no-track -b <branch> "$WT" origin/<base_branch> && echo "WORKTREE: $(git -C "$WT" rev-parse --show-toplevel)"
  ```

  Inside beats beside: outside the repo, Claude Code puts the shell back in this checkout after every call,
  and the review's agents start there, not in the work. A path git tracks would show as untracked here.
- 🔴 **Claude Code's sandbox keeps git's worktrees folder read-only** (D52), so there `git worktree add`
  fails (`Read-only file system`, or `Operation not permitted`) once it has made the branch, and so does
  every commit in a worktree the session wasn't given. Don't run it again outside the sandbox: that only
  moves the failure to the first commit. Stop, say why, and offer to carry on in this checkout, on that
  branch (`git switch <branch>`), for this quest, once the user types OK; or they make the worktree
  themselves (`git worktree add "<path>" <branch>`) and give the session the folder with `/add-dir <path>`;
  `/xp:setup` turns worktrees off for good. A request that already says to work in this checkout where no
  worktree can be made is that OK. Switch only where `git status --short --untracked-files=no` prints
  nothing, since a switch carries uncommitted work onto the branch. Inside a quest this stop waits, as a
  checkpoint does: the OK carries the build, and the quest, on from here.
- 🔴 **From here on, every command opens with `cd "<path>" &&`**, in this stage and in every stage and
  skill after it: a `cd` of its own may not reach the next call. Where a result ends
  `Shell cwd was reset to <dir>`, tell the user that `/add-dir <path>`, theirs to type, lets the session
  work there.
- 🔴 **Never `EnterWorktree`** (D32): once a session is isolated that way, Claude Code refuses the `git`
  commands every later stage runs.
- Where the project declares dependencies (a lockfile, or a manifest that lists some), install them in the
  worktree as its README says. Where it declares none, install nothing: a stray lockfile would join the
  change.

**Where it is `off`:** `git switch --no-track -c <branch> origin/<base_branch>` in this checkout, and say so.

🔴 **Then prove the branch, before the first edit,** on the checkout you will edit (the worktree, where
there is one):

```bash
KIT="<the path step 1 printed after KIT:>"; cd "<the checkout you will edit>" && node "$KIT/scripts/facts.mjs" --root "$(git rev-parse --show-toplevel)" --work-branch > /dev/null; echo "WORK BRANCH EXIT: $?"
```

Exit 0 means it stands on a work branch; anything else, quote what it printed and stop. That is how no commit lands on the base branch (rule 3), here or in any later stage.

## 3 · Build

Build through `xp:test-first`, or `xp:diagnose` when the issue is a bug, and say in one line which you used
and why. Their rules hold: every test is seen failing before the code that makes it pass, and every red and
green run goes through the proof script, whose `--root` is the checkout you edit.

- **Test gaps: the line is what you touched, not what you noticed.** A behaviour this change alters with no
  test: write the test. A gap in neighbouring code you didn't touch: put it on the register rather than fill
  it. Where you can't tell which it is, ask.
- **Keep the findings you didn't act on.** Name each in your closing lines, with its `file:line`: they are
  the register's first rows, which `xp:turn-in` shows before anything is pushed.

## 4 · Stop at a built tree

🔴 **No gate and no commit:** the gate stage does both, so that you see the diff and the gate's real output
together. The discipline's own gate step defers to this stop, since a calling step's stop wins. Say that you
stopped short of the gate on purpose: where the gate *is* the test command you just ran, the two look alike
from outside.

Close with the branch, `WORKTREE: <path>` again where there is one, each behaviour seen red then green, and
the register's rows.
