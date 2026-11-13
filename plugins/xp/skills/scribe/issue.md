# The issue body

Read by `scribe`. Its `SKILL.md` holds the rules; this is the issue's shape.

## Title

A **full sentence that states the claim**, naming the symptom and where it happens. It is the only part
most people read, and the queue is sorted from it.

- ✅ `The "items left" count stays at 1 after the last open to-do is ticked`
- ✅ `nextId() hands out an id again after a delete, so two to-dos can share one`
- ❌ `Fix the counter` · ❌ `Bug in toggle` · ❌ `#12 follow-up`

When the source is shorthand (a card title, a chat line, a spoken ask), rewrite it into a statement that
explains itself. If it reads two ways that would lead to different work, ask rather than pick one.

## The shape

```markdown
> ℹ️ **AI-written issue.** <Where it came from: `Found while working #<n>`, or `Raised in conversation
> on <date>`; never an invented number.> <What is measured, and what is read from the code rather than
> reproduced in a running app.>

**<One bold sentence: what a person using the app runs into.>** <At most two more plain sentences: who
is affected and when, and what happens if nothing is done. No file paths.>

## The mechanism

<The technical statement: paths, symbols, the actual defect. This is where `file:line` starts.>

## Measured

<The evidence: command output in fences, `file:line`, every figure with its method.>

## Why it matters

<The consequence for the person in the opening, not for the code. When nothing breaks today, use
`## Why it doesn't break anything today`, then `## Why it still matters`.>

## Not fixed in #<n>

<Only when this came out of other work: why it was left, and what call it needs.>

## Suggested fix

<Or `## Acceptance criteria`, a checkbox list, once the fix is agreed and the list is the spec someone
will build against.>

Related: #<n>
```

The authorship note goes at the **top** of an issue. On a pull request it goes at the bottom, where the
reader has already chosen to look at a diff.

## The opening, when a person can see it

> **Someone who ticks their last open to-do still reads "1 item left" until they reload the page.** The
> count under the list is worked out when the page loads, and ticking doesn't ask for it again. Anyone
> checking whether they're done is told they aren't.

It names no function and no file, and it is still exact about who, when and what. How the count goes
stale is mechanism, said once, under `## The mechanism`.

## The opening, when nobody can see it

> **Nothing is broken for anyone using the list today.** The app saves the list under one key and reads
> it back through a constant with another name that holds the same string, so every reload still works.
> What breaks is the next person who renames one of the two: the list comes back empty.

Three honest lines, and whoever sorts the queue knows the priority without opening a file. The version
that opens with the two constants' names is a better *second* sentence than first.

## One concern per issue, not one file per issue

File by concern. Twelve near-identical test additions are one concern applied twelve times: one issue
with a checkbox each, not twelve issues. Split where the concerns differ in risk, review or value.

## Before filing

- **Look for a duplicate by the symptom, not by your wording,** with
  `gh issue list --state all --search "<terms>"`: a closed twin often holds the decision not to fix it.
  Print the search terms and the hits, even when there are none.
- **A concrete failure scenario, or it isn't an issue.** A preference is a line in the backlog.
- **Metadata, each field from a decision already made,** and each write waiting for the same typed OK
  as the issue itself:
  - one or two labels, and the type where the repo has types: `Bug`, else `Feature` for a new
    capability and `Task` for a change to an existing one. `gh issue create --type` sets it, and it is
    the one that gets forgotten, so check it after filing;
  - an assignee where there is a real owner, and a milestone where the project uses them;
  - **Blocked by,** where the issue waits on another: REST
    `POST repos/{owner}/{repo}/issues/{number}/dependencies/blocked_by`, on the waiting issue's number,
    with the blocker's numeric `id` (not its number) as `-F issue_id=<id>`.
  - A field with no decision behind it is left to whoever sorts the queue, and the report says which.
