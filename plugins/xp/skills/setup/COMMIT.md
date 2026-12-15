# The facts pull request

The facts work for this clone as they are. Committed as `.claude/xp.md`, they work for everyone who clones
the repo. That happens only through a draft pull request from a branch of its own, which a person merges:
never a commit on the base branch (rule 3).

## 1 · Picked

Picked in setup's offers: that pick is the go for this file's steps 2 and 3, and asks nothing more. Say in
two lines where the facts live now (the `source` step 1 printed) and what the pull request does: a branch
`chore/xp-facts` from `origin/<base>`, in a worktree of its own, holding `.claude/xp.md` and nothing else
but, where git doesn't ignore it yet, a `.worktrees/` line in `.gitignore`. It is pushed once and opened as
a draft only on a typed OK.

The pull request needs gh signed in: where it isn't (`gh auth status`), say so, name `gh auth login`,
and stop.

## 2 · The branch and its worktree

```bash
ROOT='<the ROOT: path>'; BASE='<facts.base_branch>'
cd "$ROOT" && git fetch origin && git rev-parse --verify -q "refs/remotes/origin/$BASE" && \
  git rev-parse --verify -q refs/heads/chore/xp-facts; git ls-remote --heads origin chore/xp-facts; \
  git check-ignore -q .worktrees/ && echo "WORKTREES IGNORED"
```

- A fetch that fails, or no `origin/<base>` after it: quote it and stop. A `chore/xp-facts` branch
  already here or on origin: name it and stop. What becomes of either is a person's call, and nothing
  here deletes a branch.
- **Where the worktree goes:** with `WORKTREES IGNORED`, `.worktrees/xp-facts` inside the repo; otherwise
  beside it, as `../<repo>-xp-facts`. A path git tracks would show the worktree as changes.
- `git worktree add --no-track -b chore/xp-facts "<path>" "origin/<base>"`, then print `WORKTREE: <path>`.

## 3 · The file, the gate, the commit

1. Write the file and check it, in one command: `KIT='<the KIT: path>'; WT='<path>'; node
   "$KIT/scripts/write-facts.mjs" --render --root "$WT" && node "$KIT/scripts/facts.mjs" --root "$WT"
   --work-branch`. `WROTE:` names `.claude/xp.md`, `IGNORED:` the `.gitignore` it added `.worktrees/` to,
   and the facts must answer with `"source": "checkout"`. Anything else: quote it and stop.
2. `xp:gate`, in the worktree: every command opens with `cd "<path>" &&`. Its real output is shown. A
   gate that is red or can't run stops here, with nothing committed.
3. `git -C '<path>' add -- .claude/xp.md`, with `.gitignore` too where `IGNORED:` named it, then commit
   with the message *Add the facts xp reads*, a body saying they were set up with `/xp:setup`, why they
   are committed and, with the `.gitignore` line, that a quest's worktree in the repo then shows as no
   change, and a `Co-Authored-By` trailer naming your model as your context names it. 🔴 Never bypass
   git's hooks.

## 4 · The stop: it waits

Show these together, then wait:

1. `git -C '<path>' show --stat HEAD`, and the file's facts as a table.
2. **The pull request, its whole body printed as it will be sent,** never a summary of it: title *Add the
   facts xp reads*, and a short body: what the five facts are, a table of them, that they were set up with
   `/xp:setup` and saved on the person's OK, that merging shares them with everyone who clones the repo,
   and why `.gitignore` gains `.worktrees/` where it does. Say where a fact came from only where this
   conversation shows it; never invent an answer.
3. **The commands:** `git -C '<path>' push -u origin chore/xp-facts`, then
   `gh pr create --draft --base <base> --head chore/xp-facts --title "Add the facts xp reads" --body-file <file>`.

Close with one line: *OK pushes chore/xp-facts once and opens a draft pull request against <base>; a
person merges it.* 🔴 **Only an OK typed after this screen counts:** the one that saved the facts was for
the facts, and the push always waits (rule 1).

## 5 · On the OK

1. **Push, once,** in the background, the command ending `echo "PUSH EXIT: $?"`; the result is that line.
   🔴 Never stop a running push, and never force: a rejected push stops here, quoted.
2. **Open the draft** with the command shown, the body written to a file in your scratch folder first.
3. 🔴 **A person merges.** Never approve, merge or mark it ready: your part ends at the draft.

Then give the pull request's link, and print the worktree's teardown for the person to run once it is
merged, with both folders written out:

```bash
KIT='<the plugin path>'; node "$KIT/scripts/retire-worktree.mjs" --root '<the repo>' --worktree '<path>'
```

Once the person merges and pulls the base, `.claude/xp.md` is read first, and this clone's copy no longer:
the next `/xp:setup` deletes that copy, once the two hold the same facts.
