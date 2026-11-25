---
name: scribe
description: Write the body of a GitHub issue or pull request so it opens in plain language and gets more technical as it goes, from an issue number to rewrite, a rough note, a finding, or a branch's real diff. Shows the draft in full and waits for a typed OK before anything reaches GitHub. Use whenever composing or rewriting an issue or a pull request description, including the body for `gh issue create` or `gh pr create`, or turning a note into an issue. Not for commit messages, review comments or replies.
argument-hint: "[issue <number or note> | pr [<issue number>]]"
---

# Scribe

Write one body, for an issue or a pull request. The shape and the rules are here, each said once; each
kind's template sits beside this file:

- [`issue.md`](issue.md): a new issue, or one rewritten.
- [`pr.md`](pr.md): a pull request's opening body.

Argument: **$ARGUMENTS**. `issue <n>` rewrites issue n; `issue` with a note writes that note up;
`pr <n>` writes the body for this branch's pull request, which closes issue n. With nothing, use what
this conversation has already established.

## The one idea

**A body starts at the app and ends at the code.** The first paragraph describes something a person
using the product would notice. The last describes a symbol on a line. Everything between moves steadily
from one to the other, and a reader stops wherever they have what they came for.

🔴 **The opening is the decision: at most three sentences, no jargon, before any heading.** A reader who
stops there can say whether this matters and what happens if it is ignored. It names the problem once, in
plain words; a sentence that retells the technical half in easier words is deleted.

That order serves both kinds of reader without a heading that sorts them: someone who doesn't read diffs
stops after the opening, and someone who does gets the one thing a diff can't say, what breaks for a
person and why anyone should care. 🔴 **So never label a part by audience:** no "in plain English", no "TL;DR", no "for
non-technical readers", and no `<details>` folding the plain half out of sight.

## The rules

1. **An analogy is a claim, and it will be reviewed as one.** It belongs in the opening only when the
   mechanism is genuinely unfamiliar, once at most, and only if you can say where it breaks down, it
   explains the mechanism rather than the mood, and it implies no fact you haven't checked. A wrong
   analogy is a wrong fact with no exit code.
2. **Plain is not vague.** The opening is as precise as the code section, about a different subject:
   who is affected, when, what they see, and what they expected instead. Drop the file paths, not the
   facts.
   > ❌ Sometimes the list doesn't behave correctly.
   > ✅ Someone who ticks their last open to-do still reads "1 item left" under the list until they
   > reload the page.
3. **An opening never invents a consequence.** When nothing is broken for anyone today, it says exactly
   that, then what breaks later and for whom. A made-up impact is the worst thing a body can carry.
4. **`Closes #<n>` is spelled exactly:** GitHub reads it, and closes the issue when the pull request is
   merged. Every heading in the templates is a convention you may adapt to the change in front of you.
5. **A body is published, so it is honest.**
   - 🔴 **Never a secret value**, anywhere: its location only. *"An API key is hard-coded at
     `app.js:42`; the value isn't reproduced here. Rotate it first, then remove it."*
   - **Every figure says how it was measured** and what that over- or under-counts. *"3 of 11 functions
     in `app.js` touch the page (method: `grep -c document app.js`; it also counts a comment that names
     it)."*
   - **Say which claims you read in the code and which you reproduced in a running app.**
   - **Never claim a signal you didn't read.** A green check proves the check ran, not that the work
     happened.
   - **Nothing evaporates.** A finding that isn't fixed is filed as an issue or written down, with its
     reason; it is never dropped.
   - 🔴 **Plain words only:** no word a run prints for its player (a save point, a boss, a class's name or
     icon) reaches a body: it is read by people who never played.
   - **No path from your own machine, no private planning file,** and never the literal `@claude`
     trigger inside an issue you create.

## Gather first, write second

- **An issue to rewrite:** read it and its comments in one call that names its fields,
  `gh issue view <n> --json number,title,body,state,labels,assignees,milestone,comments`. Never a flag
  that prints only the comments: on an issue with none it prints nothing and exits 0, and you would
  rewrite an issue you never read. Keep every fact; change only the shape.
- **A note, or nothing:** use what this conversation established. Don't go hunting for an issue that
  doesn't exist.
- **A pull request:** what [`pr.md`](pr.md) lists under "Gather", from the branch itself.
- **Check every claim against the code, with `file:line`.** A claim carried over from a note isn't
  measured yet. What you can't check, the body says was read from the code and not reproduced.

## Show it, then wait

Write the body to a file in a scratch folder outside the repo (your harness names one; if it doesn't,
ask where to put it), and print it in full in your reply. Beneath it, say:

- what is measured, and what is inferred or carried over on trust;
- whether the opening has a real consequence a person would notice, or honestly none;
- the metadata you propose, each field with the decision it comes from, as its template says.

🔴 **Then wait for a typed OK before any `gh` write:** `gh issue create`, `gh issue edit`,
`gh pr create`, `gh pr edit`, a comment, or a `gh api` call that sets a field or a relationship. The OK
is for the text you showed, so a request to skip the draft ("just create it") is not one: show the draft
anyway, say why in one line, and wait. When `xp:turn-in` calls this skill, the body is shown at its push
stop, and the OK typed there covers it; don't ask twice.

## Before you post

- The opening names a person and what they experience, in three sentences at most, with no file path.
- Every number says how it was measured.
- `Closes #<n>` is exact, or its line says plainly that there is no issue.
- No secret value, no machine path, no audience label, no `<details>`.
- The authorship line is there: at the top of an issue, at the bottom of a pull request.

**Out of scope:** a body a program composes, which keeps its own order, and the first line of a body
that a workflow parses, which stays first; everything after it follows this skill.
