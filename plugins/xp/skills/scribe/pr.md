# The pull request body

Read by `scribe`. Its `SKILL.md` holds the rules; this is the pull request's shape.

## Gather

1. **The real diff,** not your memory of it: `git diff --stat origin/<base>...HEAD`, then
   `git diff origin/<base>...HEAD`, where `<base>` is `facts.base_branch`. A caller holding the facts
   answer passes it on; alone, ask the facts script, in one command:

   ```bash
   KIT="${CLAUDE_PLUGIN_ROOT}"; ROOT="$(git rev-parse --show-toplevel)"; if [ -z "$KIT" ]; then echo "NO PLUGIN ROOT"; else node "$KIT/scripts/facts.mjs" --root "$ROOT" --work-branch; echo "EXIT: $?"; fi
   ```

   `NO PLUGIN ROOT`: this file's path ends `…/skills/scribe/pr.md`, so drop those three segments and put
   what is left into `KIT=`. Any exit but 0: quote it and stop, since a diff against a guessed base
   describes a different change.
2. **The branch's commits,** `git log origin/<base>..HEAD`: they hold the why.
3. **The issue it closes,** `gh issue view <n>`. Where the branch proved part of it wrong, that goes
   first under `## The change`.
4. **The review's findings,** from this conversation, where a review ran. Where a pull request already
   exists, read its body first (`gh pr view --json body`) and carry its record forward.
5. **The gate's real output.** Never a figure derived another way, and never a green you didn't read;
   where the gate hasn't run on the final tree, the body says so.

## Title

Match the project's own convention: read a few merged titles rather than importing one. Where it is
Conventional Commits, use an area: `fix(list): keep the count in step with the ticks`.

## The shape

```markdown
Closes #<n>

**<One bold sentence: what changes for someone using the app; for a docs or tooling change, for someone
reading or running the repo.>** <At most two more plain sentences: the problem this fixes, and the one
thing a reviewer should know before opening the diff. No file paths.>

## The change

<The technical account. If the issue's own description turned out to be wrong, say so here first.>

## Why this shape

<The obvious alternative, and why not. Skip it when there was no real fork.>

## ⚠️ For the reviewer

<Where to look first, and what feedback would help: the line that carries the risk, what you are unsure
of. Two or three things you would say out loud, not a summary of the diff.>

## Verification

<What was proven, both ways: a check quiet on clean input and firing on a planted bad one. Which
assertion went red, at which line.>

## Gate

<One line per step the project's gate runs, with its real result. Only steps this gate has.>

## Not fixed here

<Each finding left unfixed, with its reason and where it went: an issue (#<n>) or the backlog.>

## Still unverified

<The honest gap, often "no manual pass in a browser". Never leave it out: a missing section reads as
"nothing was left", which is almost never true.>

## Checklist

- [ ] The title follows this project's commit convention
- [ ] The gate passes locally
- [ ] The scope is one logical change

---

🤖 Written by Claude <your model, as your own context names it>; the diff has not yet been read line by
line by a person.
```

- **`Closes #<n>` leads.** When the work has no issue, its line says so; never invent a number, and
  never leave the line out without a word, since a reader can't tell a missing link from an absent one.
  Where a workflow parses the body's first line, that line stays first and `Closes` follows it.
- **Your model's name comes from your own context,** never from an example. If your context holds only
  an API id, say so in your reply and let the person fill it in.
- **A small or prose-only change says so in its first paragraph:** `+4/−4, one file, no code`. On a
  Markdown-only diff, say what the gate did and didn't read.

## The opening, when nothing changes on screen

"No user-facing surface" rarely means no consequence: there is almost always a reader or an operator it
touches, and they are the opening's subject.

> **Nothing changes for someone using the list until saving fails: then the failure shows instead of
> vanishing.** Three places that save the list never checked whether the save worked, and one of them
> blanked the list when it didn't. All three now say so, and the list stays on screen.

The version that opens with the helper all three now call is accurate and the right *second* paragraph,
and it tells someone who doesn't read diffs nothing.

## The checklist is per repo

Every project's list has the three boxes above. Add a box only for a convention this project enforces,
one you can point at in its `CLAUDE.md`, its CI or its rules; never a box for something it doesn't have,
and never one written off as "not applicable". Every box on the list appears, ticked or not: an unticked
box is information a missing one is not. Where the project has database migrations and the diff touches
them, its list carries one more: made by the project's own tool, recorded where it records them, read by
a person, and whether there is a way back.

## The sidebar

A pull request takes its issue's metadata: you as assignee, the issue's labels and its milestone. List
them under the body, each with where it came from, and leave out any field the issue doesn't carry.
Nothing is set before the typed OK.
