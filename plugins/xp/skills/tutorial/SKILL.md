---
name: tutorial
description: A guided first quest on your own private copy of xp's demo repo. Makes the copy from its template on GitHub, files its practice issues there, explains the repo's facts and your class in plain words, and recommends the planted bug for your first /xp:quest; once a draft pull request closes a practice issue, it says what comes next. Every GitHub write waits for your typed OK. Only a person starts it, from an empty folder or the copy itself.
argument-hint: "[nothing]"
disable-model-invocation: true
---

# Tutorial

A first quest, played on a repo that is yours to break: a private copy of xp's demo repo, made from its
template, with small practice issues in it. Each run of `/xp:tutorial` reads where you stand and does the
next step only: the copy, then the issues, then the first quest, then what comes after.

🔴 **Every GitHub write waits for the user's typed OK, given after they have read what it does:** the copy
(a repository on their account) and the issues. An OK typed before the question isn't that OK. Never
delete a repository, never merge a pull request, and never start `/xp:quest` yourself: the user types it.

## 1 · Where you stand

Run this whole block as one command, in bash:

```bash
KIT="${CLAUDE_PLUGIN_ROOT}"; HERE="$(pwd)"
if [ -z "$KIT" ]; then echo "NO PLUGIN ROOT"
else OUT="$(node "$KIT/scripts/tutorial.mjs" --root "$HERE" 2>&1)"; echo "TUTORIAL EXIT: $?"
  echo "KIT: $KIT"; echo "HERE: $HERE"; echo "$OUT"; fi
```

- **`NO PLUGIN ROOT`**: common, and xp isn't missing. This file's path ends `…/skills/tutorial/SKILL.md`:
  put what is left without those three segments into `KIT=` and run the block again.
- **`TUTORIAL EXIT: 0`**: JSON. `stage` names the step below; follow that one step, then stop.
- **Any other exit**: quote it and stop.

Under Claude Code's sandbox, files such as `.bashrc`, `.gitconfig` or `.mcp.json` may stand in this folder,
untracked: the sandbox puts them there and takes them away when the session ends. They are neither the
user's nor the copy's, so they change nothing here: never hold back over them.

## 2 · The copy (`make-copy`, `open-copy`)

1. **The folder.** Where `here.top` isn't `none`, this folder is inside a repo that isn't a copy, such as
   one of the user's own projects, and the copy would be cloned inside it. Say so, name `here.top`, and ask
   them to start Claude Code in an empty folder outside any repo and type `/xp:tutorial` there; stop.
2. **The must-haves.** Every row of `must_haves` with `ok: false` and `blocks: true` stops here: name it,
   its `evidence`, and its `fix.step` for the user, and stop. Rows that don't block, say in one line each.
3. **`make-copy`.** Say what the copy is: `copy.repo`, a private repository on their GitHub account, made
   from `template`, cloned into this folder as `<HERE>/<name>`; theirs to push to, break and delete. Ask
   for a typed OK. On it:
   `KIT='<KIT>'; node "$KIT/scripts/tutorial.mjs" --make-copy --into '<HERE>'; echo "COPY EXIT: $?"`.
   Add `--public` only where the user asked for a public copy.
4. **`open-copy`, or `COPY EXIT: 4`** (`EXISTS:`): they have the copy already. Offer both, and wait:
   - **reuse it:** `--make-copy --into '<HERE>' --reuse` clones it here, or finds the clone already here
     (`copy.clone`);
   - **a fresh one:** `--make-copy --into '<HERE>' --name xp-practice-2`, a second repository, on its own
     typed OK.
5. **Exit 0** (`CLONED:`): say to open the copy and type `/xp:tutorial` again there: in a terminal,
   `cd '<the CLONED path>'` and `claude`; in the desktop app, a new session in that folder. xp loads there
   where it is installed for every repo (user scope); installed for one folder, install it in the copy too.
   Exit 2 or 3: quote the line, and stop.

## 3 · The issues (`seed`)

Run `KIT='<KIT>'; node "$KIT/scripts/facts.mjs" --root "$(git rev-parse --show-toplevel)"`. Then explain
the five facts xp reads about this repo, each with its value from `facts`, in one plain line each:

| Fact | In plain words |
|---|---|
| `gate` | the one command that checks the work: here it runs the tests, and every quest runs it |
| `base_branch` | where every quest's branch starts, and where its pull request goes |
| `queue` | which open issues `/xp:quest` picks from when you give it no number |
| `protected_paths` | files xp asks about before it edits them |
| `backlog` | where a finding nobody fixes is written down; `none` puts it in the pull request |

Say they live in `.claude/xp.md`, committed with the repo, and that `/xp:setup` writes them for a repo of
their own. Then list the practice issues still to file (`practice` rows with no `number`), each by its
title, and ask for a typed OK to file them on `copy.repo`. On it:
`KIT='<KIT>'; node "$KIT/scripts/tutorial.mjs" --seed --root "$(git rev-parse --show-toplevel)"; echo "SEED EXIT: $?"`.
Show its lines as printed (`FILED`, `KEPT`, `FIRST`), then go on to step 4 in the same reply. Exit 2 or 3:
quote it and stop; a rerun files only what is missing.

## 4 · The first quest (`play`)

Run the facts block from step 3 if this reply hasn't yet. Then say, in plain words:

- **Your class,** `settings.class` and what it does, `settings.plain`: where a quest waits for your go. A
  quest stops at the push in every class, and a person merges. `/xp:quest <n> knight` plays one quest as
  another class.
- **The first quest:** recommend `first`, the bug, by its number and title: a small fix, found with a test
  that fails before the fix and passes after it. The other practice issues are there for later.
- **Where its build happens.** Where `sandbox.worktrees` is `read-only`, Claude Code's sandbox keeps git's
  worktrees read-only, so the build will stop once to ask to work in this checkout instead: OK is safe here,
  since this copy holds nothing else. Otherwise it builds in a worktree of its own, in `.worktrees/`, which
  this copy ignores.
- **What asks first:** xp asks before every push, and before Claude edits your settings or xp's own files.
  That is on purpose.

End with the one line to type, on its own: `/xp:quest <first.number>`.

## 5 · What comes next (`done`)

A pull request closes a practice issue: `pr`. Show this, each with what it does, and stop:

- **Merge it yourself:** at `pr.url`, *Ready for review*, then *Merge*. xp never merges.
- **`/xp:stats`** shows where you stand, and **`/xp:side-quest`** suggests one small next thing from this
  copy's issues.
- **Your own repo next:** open a clone of it and type `/xp:setup`; it checks what xp needs and saves the
  repo's facts on your OK.
- **When you're done practising, delete the copy:** on GitHub, `copy.repo`'s *Settings*, then *Delete this
  repository*; or `gh repo delete <copy.repo>`, after `gh auth refresh -s delete_repo`. It is yours to do:
  xp deletes no repository.
