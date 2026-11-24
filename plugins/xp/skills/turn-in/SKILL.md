---
name: turn-in
description: Turn in a built, reviewed work branch as a draft pull request. Proves it complete (its commits, its diff, the tests seen failing first, the gate on the final tree), then shows the pull request body from xp:scribe, the findings register and the push command together, and waits. One typed OK covers all of it, findings included: the ones marked for an issue are filed, the rest written down and committed, the branch pushed once, and a draft pull request opened that closes the issue. Never merges. Use when asked to turn in, hand off or ship a work branch as a pull request; xp:quest calls it last.
argument-hint: "<issue number>"
---

# Turn in

Prove the branch complete, show everything that will leave this machine, and send it once, on a typed OK.
It is the last stage of a quest, and works typed on its own.

**The contract and the register.** Inside a quest both are in this conversation: the contract `xp:plan`
printed, and the register `xp:build` and `xp:review` left. Typed alone, recover the contract after step 1
as `${CLAUDE_PLUGIN_ROOT}/skills/plan/CONTRACT.md` says, and the register from this conversation's reports.
🔴 **A register you can't recover is missing, not empty:** say so, rather than show nothing as if nothing
were found.

## 1 · Read the facts

🔴 **Where `xp:build` made a worktree for this work in this session, this stage runs there.** It printed the
path as `WORKTREE: <path>`: open every command with `cd "<path>" &&`, the block below included.

```bash
KIT="${CLAUDE_PLUGIN_ROOT}"; ROOT="$(git rev-parse --show-toplevel 2>&1)"; GIT=$?
if [ -z "$KIT" ]; then echo "NO PLUGIN ROOT"
elif [ $GIT -ne 0 ]; then echo "NO REPO"; echo "$ROOT"
else OUT="$(node "$KIT/scripts/facts.mjs" --root "$ROOT" --work-branch 2>&1)"; FACTS=$?
  echo "FACTS EXIT: $FACTS"; echo "KIT: $KIT"; echo "ROOT: $ROOT"
  echo "BRANCH: $(git -C "$ROOT" symbolic-ref --quiet --short HEAD)"; echo "ORIGIN: $(git -C "$ROOT" config --get remote.origin.url || echo none)"; echo "$OUT"; fi
```

The block prints its own status, because `$?` read on a later line belongs to something else.
🔴 **Read `ROOT:` first:** if it isn't the checkout that holds the work, `cd` there in the same command and
run it again.

- **`NO PLUGIN ROOT`**: this file's path ends `…/skills/turn-in/SKILL.md`; drop those three segments, put
  what is left into `KIT=`, and run the block again. Never a path from anywhere else.
- **`NO REPO`**, **`FACTS EXIT: 2`** or **`3`**, or **any other exit but 0**: quote it and stop. Exit 3
  also answers a checkout on the base branch (rule 3): the worktrees it names are where the work may be.
- **`FACTS EXIT: 0`**: you need `facts.base_branch`, `facts.backlog` and `facts.protected_paths`. Never
  open the facts file yourself. `ORIGIN:` must name a GitHub repository, where the push and the pull
  request go (D4); anything else, quote it and stop.

## 2 · Prove the branch complete

🔴 **This is the last moment a gap is free to fix.** Print `git log --oneline origin/<base>..HEAD` and
`git diff --stat origin/<base>...HEAD`, and check them against what should be there:

- **The code, and its tests,** naming the behaviours seen failing first, from the proof script's records
  (`node "$KIT/scripts/proof.mjs" --root "$(git rev-parse --show-toplevel)" --list`, with `KIT` as step 1
  printed it). Where it recorded
  none, say so rather than name a red nobody saw.
- **The review's fix commits, the docs** (each written or ruled out), **and the base merge.**
- **The gate, green on the final tree.** Run `xp:gate` now, unless its last run in this conversation was on
  `HEAD` as it stands: the fix rounds commit after the sync, so an older green covers a stale tree.
- **The diff, not your report of it:** `git diff origin/<base>...HEAD`. A debug leftover, commented-out
  code, an unrelated file or a TODO meant to be resolved is fixed now, or goes on the register.
- **The forbidden zones,** by what the code does as well as by path: `facts.protected_paths`, and on every
  repo database migrations and schema, authentication and authorisation, secrets and environment
  configuration, deploy and CI definitions, and feature flags. A match is flagged for a person in the
  body's reviewer section, never waved through here.
- **The built-in `/security-review`** where the diff touches auth, secrets or input handling; what it
  finds joins the register.

## 3 · The stop: it always waits

Show these together, in this order, then wait:

1. **The pull request body, whole, as it will be sent:** from `xp:scribe pr <n>`, under its title, every
   line of it in your reply, its *Not fixed here* listing the register's rows with where each will go.
   🔴 Never a summary, an outline, a list of its sections or a file to open instead: the OK covers what you
   showed, and a line the user never saw is a line they never approved.
2. **The register,** each row numbered, with what becomes of it by
   `${CLAUDE_PLUGIN_ROOT}/skills/review/LOOP.md` §6, the only copy of that rule (read it now if the review
   didn't run in this conversation): filed as an issue, its draft from `xp:scribe` shown, or written down
   in `facts.backlog`. With `backlog: none`, a row that isn't filed is written down in the body only.
3. **The commands:** `git push -u origin <branch>`, then a draft pull request against `<base>`.

Close with one line on what the OK buys: *OK files <i> issues, writes <w> findings to <backlog>, pushes
<branch> once and opens a draft pull request that closes #<n>.*

- 🔴 **One typed OK covers all of it, as shown.** A row changes by its number (`2: write it down`); a
  changed body is shown again, and the OK that counts is the one typed after it.
- 🔴 **The push waits for a typed OK in every class** (rule 1): nothing in the facts or your preferences
  reaches this wait, and an OK typed before the stop was shown, or for something else, isn't this one.

## 4 · On the OK, in this order

1. **Write down** the rows marked for it, through `propose.mjs` as LOOP.md §6 shows. Where anything was
   written, run `xp:gate` again (a backlog line is a file edit) and commit it on its own, the
   `Co-Authored-By` trailer naming your model as your context names it. A red gate here changes what was
   agreed: show it and wait.
2. **File** the issue rows with `gh issue create`, from the drafts as shown, and note each new number.
3. **Push, once:** `git push -u origin <branch>`, in the background with its output in a file in your
   scratch folder, the command ending `echo "PUSH EXIT: $?"`; the result is that line. 🔴 **Never stop a
   running push:** its pre-push hook would go on without a console. A rejected push stops the run: quote
   it, and never force.
4. **Open the draft:** `gh pr create --draft --base <base> --head <branch> --title "<title>" --body-file
   <the body's file>`. The only changes the OK allows to the body shown are the new issue numbers and the
   register's commit; say which you made. Then set the sidebar from the issue (you as assignee, its labels,
   its milestone) with `gh pr edit`, once it is open, so a field GitHub refuses never stops the pull
   request: name the refusal and go on.
5. 🔴 **A person merges.** Never approve, never merge, never mark it ready for review: your authority ends at
   the draft.

## 5 · The worktree

Ask `git worktree list` first. Where `xp:build` made one for this branch, print its teardown and don't run
it, with the plugin's path and both folders written out, since the user's shell has none of your variables:

```bash
KIT="<the plugin's path, as step 1 printed it>"
node "$KIT/scripts/retire-worktree.mjs" --root "<the main checkout>" --worktree "<the worktree's path>"
```

It removes the worktree without following a link, refuses one with uncommitted work, and says what it
removed. Where there is no worktree, say so in one line.

Close with the pull request's link, the issues filed, the findings written down, and what is still
unverified, such as the page never opened in a browser.
