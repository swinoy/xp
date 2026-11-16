# Picking the issue

Read by `quest` when it was given no number. Not a skill: the rules in `SKILL.md` hold here. It ends with
a recommendation and a wait, never with work started.

🔴 **Suggest, never promote.** Never move a card, set a status, add or remove a label, assign anyone, or
start a stage from here: what goes in the queue is the user's call, and so is the pick.

## 1 · Read the queue once, and prove the read

`facts.queue` names the queue. Where the user already gave you its issues in this conversation, use those
and say so. Otherwise read them, naming the same fields every time: `number,title,labels,assignees,body`.

| `queue` | The read |
|---|---|
| `open` | `gh issue list --state open --limit 200 --json <fields>` |
| `label:<name>` | the same, with `--label "<name>"` |
| `milestone` | the open milestone with the nearest due date (`gh api "repos/{owner}/{repo}/milestones?state=open"`), then the same list with `--milestone "<its title>"` |
| `board:<n>/<column>` | `gh project item-list <n> --owner <the repo's owner> --format json --limit 500`, then the items whose `status` is `<column>` |

🔴 **An empty answer can't tell "nothing there" from "never looked",** so prove the read before you trust it:

- **A read that fails:** quote the error and stop. A board also needs the `read:project` scope, which
  `gh auth refresh -s read:project` adds; that is the user's to run.
- **A list as long as its limit** may have been cut short: read it again with a higher one.
- **A board:** the payload's `totalCount` must equal the items listed, both above zero. Otherwise the read
  was cut, so stop and say so, rather than conclude the column is empty.
- **No open milestone with a due date:** say so; that queue has nothing in it.

## 2 · An empty queue

🔴 **Never fall back to other issues and start one.** An empty queue means it needs loading, and that is
the user's job. Propose a shortlist of three to five open issues from outside it, each with one line on why
it ranks there, end with *add the one you want to the queue, or type `/xp:quest <number>`*, and stop.

## 3 · Recommend one, with two alternatives

Only the queue's issues are candidates. Leave out one assigned to someone else, or one an open pull
request already claims, and say which you left out and why.

Rank them by:

1. **What blocks what.** An issue another one waits on comes first; one whose blocker is still open waits.
2. **What it does to a person:** lost data or a wrong answer comes before an awkward word or a slow page.
3. Never by size. Size is the difficulty, shown beside each, not a reason to pick one.

The difficulty is rough: `small`, `medium` or `large`, read from the issue and a quick look at the code it
names, with what it rests on. Nothing is built or run to find it.

Print them in this shape, the recommendation first:

```text
Recommended · #<n> · <title>
  why: <one line> · difficulty: <small | medium | large>, <what it touches>
Also · #<n> · <title> · <why> · difficulty: <…>
Also · #<n> · <title> · <why> · difficulty: <…>
```

With fewer than three in the queue, show what there is. Then ask *Which one? Type its number.*, and wait.
The answer goes back to `SKILL.md`, step 2, as a number.
