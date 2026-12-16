---
name: learn
description: Teach someone one technical concept, tool, command or pattern from the code in front of them, as a lesson pitched at what they already know. Asks first (what they know, why now, how deep), teaches from this repo's real files and a command they can type, keeps one running metaphor, and ends with two or three questions that make them recall it, answers last. Prints the lesson, and saves it only to a path they name. Use when someone wants to learn or understand how something works, such as "teach me X", "how does X work", "walk me through X" or "I want to understand X".
argument-hint: "<what to learn>"
---

# Learn

Turn "teach me X" into a lesson that sticks: pitched at what the person already knows, taught from the
code in front of you, held together by one picture, and ending with questions that make them recall it.

**Why this skill exists:** any agent can write an accurate explanation of the repo in one go. This skill
adds what a monologue can't: it **asks before it writes**, it **keeps one picture** that makes the jargon
stop being scary, and it **makes the reader retrieve, not just read**. Skip those and you've written a
manual, not taught anyone.

## 1 · Read the background

Each lesson is pitched at the person's background: one line in their xp preferences, such as "Rails
developer". Run this whole block as one command, in bash:

```bash
KIT="${CLAUDE_PLUGIN_ROOT}"
if [ -z "$KIT" ]; then echo "NO PLUGIN ROOT"
else OUT="$(node "$KIT/scripts/facts.mjs" --preferences 2>&1)"; PREFS=$?; echo "PREFS EXIT: $PREFS"; echo "$OUT"; fi
```

- **`NO PLUGIN ROOT`**: the plugin's path didn't reach the shell. Your path to this file ends
  `…/skills/learn/SKILL.md`: drop those three segments, put the rest into `KIT=`, and run the block again.
- **`PREFS EXIT: 0`**: the rest is JSON. `preferences.background` is a line of text, or `null` when it
  isn't set; `file` is where it is set.
- **`PREFS EXIT: 3`**: the preferences file was refused. Quote the refusal, and teach without a background.
- **Never open the preferences file yourself, and never write it.** The background is the person's to set.

🔴 **With no background set, the reply always shows the line that sets it,** even when the request says
what their background is: filled in with it if they gave one, on a line of its own in a code block, right
under the assumptions line, with the `file` it goes in and a word that you won't write it:

```text
background: <one line about you, such as "Rails developer">
```

## 2 · Ask first, never dive in

Ask these, then stop and wait for the answers before writing anything:

- **What do you already know about it?** So the lesson skips what they've got.
- **Why now?** To grasp it · about to use it · debugging something specific.
- **How deep?** A quick map · working knowledge · under the hood.
- **Your background, in one line?** Only when step 1 found none and they haven't said.

Ask with the AskUserQuestion tool where you have it.

🔴 **Where you have no AskUserQuestion tool, nobody can answer:** a headless run such as `claude -p`, or
an eval. Don't ask and stop there. Do the same when the request already answers the questions, or tells
you to skip them. Teach, and open the lesson with one line saying what you assumed, and an offer to
adjust:

```text
*Assuming: <what they know> · <why now> · <how deep> · <their background, or "no background set">. Say if any of it is off, and I'll adjust.*
```

Open every lesson with that line, filled in from their answers or from what you assumed. Never guess
silently: the level is chosen with the person, not for them. Skipping the questions skips the asking,
never this line, and never the questions the lesson ends with.

## 3 · Ground it in this repo

Grep and Read for where this repo really does the thing, and teach from that: real file paths, real
function names, and a command the person can type here. Never a made-up example when a real one exists.
If the repo doesn't use the concept, say so, and teach from the nearest real thing it has.

🔴 **Read only: a lesson never changes the person's repo,** not even for a moment to show what a command
does: no worktree made and removed, no branch, no stash, no switch, no commit, no file written in it or
beside it. Show such a command for them to type, with what it would write; or, to show its effect, run it
in a scratch clone that `mktemp -d` makes outside the repo, in the same command that removes it. The repo
is theirs, mid-work or not, and a step undone afterwards still ran there.

## 4 · Write it to stick

- **One running metaphor.** Pick one everyday picture for the whole topic, name it near the top in a
  blockquote, and come back to it as the lesson goes. *Keep this picture in your head and most of the
  jargon stops being scary.*
- **Two lenses.** A concept gets whatever everyday picture makes it click. A tool, a framework or a
  command also gets a translation into their background ("in Rails, this is…"), when there is one. Say
  which lens you're using.
- **A cast of characters,** only when three or more things interact: a table with the columns
  `In <topic>` · `In the metaphor` · `In <their background>`, the last only with a background.
- **Warm and plain.** Second person, short sentences, one good line at most.
- **A command they can type,** from this repo, in a code block.
- **Check yourself:** two or three questions that make the reader retrieve, not look up, after the
  mechanics. The **answers come last**, after every question, so it's a real self-test.
- **Depth on demand:** end by offering it shallower, deeper (under the hood), or as a cheat-sheet.

## 5 · Print it; save it only where they say

Print the whole lesson in your reply.

🔴 **Save it only to a path the person names.** There is no default folder. "Save it" or "put it in the
repo" without a path is a question to ask, not a place: offer to save it, and ask where. Never invent a
folder in the code repository. When they name a path, write the lesson there and nowhere else, and
never stage or commit it.

## The lesson's shape (adapt it, don't fill in blanks)

```markdown
# <Topic>, explained

*Assuming: … Say if any of it is off, and I'll adjust.*
<with no background set: the background line in a code block, and the file it goes in>

> **The picture:** <one everyday picture>. Keep it in your head and most of the jargon stops being scary.

## What it is              ← one line: what it is, and why you'd care
## How it works here       ← the real files, and a command you can type
## Gotchas                 ← the traps, this repo's own where it has them
## Check yourself          ← two or three numbered questions
## If you remember only three things
## Answers                 ← after every question, last
Shallower, deeper, or a cheat-sheet?
```

## Common mistakes

| Mistake | Fix |
|---|---|
| Diving in without asking | Ask, or state your assumptions in one line and offer to adjust |
| A flat reference dump | One running picture, warmth, one good line: accurate isn't memorable |
| Forcing the background onto a pure concept | Concepts get an everyday picture; the background is for tools and frameworks |
| A made-up example | Teach from this repo's own files and a command it really runs |
| All reading, no recall | Questions to check yourself, answers last |
| Saving where nobody said | Print it; save only to a path the person names |
