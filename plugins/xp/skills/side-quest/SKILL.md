---
name: side-quest
description: Suggest one small, optional next piece of work from what this repo already holds, a finding a review wrote down in the backlog or an open issue labelled good first issue, with two alternatives, then wait for the pick. Starts nothing; a written-down finding becomes an issue only through xp:scribe and the user's typed OK. Use when asked for something small to do next, a good first issue, or what the backlog is worth picking up; not for doing a task the user has already named.
---

# Side quest

Suggest one small thing worth doing next, from what this repo already holds, and wait. 🔴 **This skill
starts nothing, whatever it is asked:** no quest, no stage, no edit. It reads, recommends and waits; a
finding becomes an issue only on the user's typed OK, after they have seen the draft whole.

## 1 · Read the facts and the backlog, in one command

```bash
KIT="${CLAUDE_PLUGIN_ROOT}"; ROOT="$(git rev-parse --show-toplevel 2>&1)"; GIT=$?
if [ -z "$KIT" ]; then echo "NO PLUGIN ROOT"
elif [ $GIT -ne 0 ]; then echo "NO REPO"; echo "$ROOT"
else OUT="$(node "$KIT/scripts/propose.mjs" --root "$ROOT" --list 2>&1)"; LIST=$?
  echo "LIST EXIT: $LIST"; echo "ROOT: $ROOT"; echo "$OUT"; fi
```

- **`NO PLUGIN ROOT`**: this file's path ends `…/skills/side-quest/SKILL.md`: put what is left without
  those three segments into `KIT=`, and run the block again, never a path from elsewhere.
- **`NO REPO`**, or **`LIST EXIT: 2`** (no facts): quote it, name `/xp:setup`, and stop.
- **`LIST EXIT: 3`**: quote its reason. Where it says the repo keeps no backlog, the candidates are the
  issues alone; any other refusal, stop.
- **`LIST EXIT: 0`**: JSON, the `backlog` and its `entries`, each with `date`, `text`, `source` and `file`.
  Each is a finding someone wrote down and nobody has fixed or filed yet.

## 2 · Read the good first issues once, and prove the read

Where the user already gave you the repo's open issues in this conversation, use those and say so.
Otherwise: `gh issue list --state open --label "good first issue" --limit 100 --json
number,title,labels,assignees,body`. A read that fails: quote the error, and go on with the backlog alone.
A list as long as its limit may be cut short: read it again with a higher one.

Leave out an issue assigned to someone else, or one an open pull request already claims, and a finding an
open issue already describes, matched by reading the issues, never by a search's word match. Say what you
left out and why.

## 3 · Recommend one, with two alternatives

Rank the candidates by what each does to a person: lost data or a wrong answer comes before an awkward
word or a slow page. Then by size: a side quest is meant to be small, so of two that do the same, the
smaller comes first. The difficulty is rough, `small`, `medium` or `large`, read from the text and a quick
look at the code it names, with what it rests on; nothing is built or run to find it.

Print them in this shape, the recommendation first:

```text
Recommended · <#n, or the finding's date> · <the issue's title, or the finding in a few words>
  why: <one line> · difficulty: <small | medium | large>, <what it touches>
Also · <#n or date> · <title or finding> · <why> · difficulty: <…>
Also · <#n or date> · <title or finding> · <why> · difficulty: <…>
```

With fewer than three candidates, show what there is; with none, say where you looked and stop. Then ask
*Which one? Type its number, or a finding's date.*, and wait.

## 4 · After the pick

- **An issue:** `/xp:quest <n>` plays it. Say so: starting it is the user's to type.
- **A finding:** it has no issue yet, and every quest is an issue. Draft one with `xp:scribe` (issue mode,
  the finding as its note), which shows the draft whole and waits for the user's typed OK; on that OK,
  create it from the draft as shown with `gh issue create`, then name `/xp:quest <its number>`.

🔴 **Suggest, never promote.** Never move a card, set a label, assign anyone, close or edit an issue, or
take the finding out of the backlog: what goes in the queue, and when, is the user's call.
