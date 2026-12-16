# Setup's offers

Read by `/xp:setup` once the facts are read. Every offer that applies goes to the person in one question,
and nothing here is done before they pick it. The facts work for this clone whatever the answer.

## 1 · Look

Run this whole block as one command, in bash:

```bash
KIT='<the KIT: path>'; ROOT='<the ROOT: path>'
OUT="$(node "$KIT/scripts/probe.mjs" --root "$ROOT" 2>&1)"; echo "PROBE EXIT: $?"; echo "$OUT"
OUT="$(node "$KIT/scripts/facts.mjs" --preferences 2>&1)"; echo "PREFS EXIT: $?"; echo "$OUT"
```

Each answers JSON on exit 0. One that exits otherwise: quote it, and leave out the offers it decides.

## 2 · What applies

🔴 **An offer is made only where its row says it applies, and one that doesn't is left out without a
word:** no line saying it was skipped, or why. A repo that needs none of them is set up, not short of
anything.

| Offer | Applies where | What it does, said in one line |
|---|---|---|
| The facts pull request | setup's step 1 found the facts not committed | Commits them as `.claude/xp.md` in a draft pull request, so everyone who clones the repo reads them |
| The status line | `status_line` is `none` | The open quest and its stage, under the input box in a terminal. The desktop app shows no status line: `/xp:stats` shows where you stand there. To undo it, delete `statusLine` from `settings.json` in your Claude configuration folder: uninstalling xp leaves it there |
| Worktrees off | `sandbox.worktrees` is `read-only` and the preferences' `worktrees` is `on` | Claude Code's sandbox keeps git's worktrees read-only here, so a quest's build would stop each time to ask; off, it builds on its branch in this checkout instead. Every repo, from now on |
| A class | the preferences' `set` doesn't name `class` | Where a quest waits for your go, and how hard its review works |
| `/init` | `claude_md` is `none` | Claude Code's own command: writes the `CLAUDE.md` every session in this repo reads first |
| `/run-skill-generator` | `app` isn't `none` | Claude Code's own command: teaches `run` to build and launch this project's app, which `app` names |
| GitHub's rule that requires a pull request | `merges.rule` isn't `true` | GitHub then refuses any change to the base that skips a pull request. xp's guard is local and can be stepped around; the rule can't |

The classes, for their question: **ranger**, the default, waits for your OK only at the push, with one
review fix round; **knight** also waits after the plan and after the gate, with two; **scout** waits only
at the push and runs no review loop, so the diff is yours to read. With `flavour: off` in the preferences,
an option is named by what it does, and the class's name is only the value written.

## 3 · One question

Ask every offer that applies in one call of the AskUserQuestion tool, as up to three questions, each left
out where none of its offers applies:

1. **Set up now** (several allowed): the facts pull request, the status line, worktrees off, and *Not now*.
2. **Your class:** ranger, knight and scout, each with what it waits for.
3. **Worth doing yourself** (several allowed): `/init`, `/run-skill-generator` and GitHub's rule, and
   *None*. Setup never does these; a pick prints how.

Where nothing applies, say in one line that setup has nothing more to offer, and stop.

🔴 **Where you have no AskUserQuestion tool, nobody can answer here** (a headless run, an eval): print the
questions, each option with what it does, and stop. The picks come in the person's next message, or
typed after `/xp:setup`.

## 4 · The picks, in this order

Each command below opens with `KIT='<the KIT: path>';` and ends `; echo "WRITE EXIT: $?"`.

1. **A class:** `node "$KIT/scripts/write-facts.mjs" --preference 'class=<name>'`. `WROTE:` names the
   preferences file: every quest plays that class from now on, and `/xp:quest <n> <class>` plays one quest
   as another.
2. **The status line:** `node "$KIT/scripts/write-facts.mjs" --status-line --data '<the DATA: path>'`.
   `WROTE:` names your settings and `STATUS LINE:` the command now in them. Say how to undo it: delete
   `statusLine` from that file, which uninstalling xp doesn't do.
   **Worktrees off:** `node "$KIT/scripts/write-facts.mjs" --preference 'worktrees=off'`; `worktrees=on`
   brings them back.
3. **Worth doing yourself:** print each one picked as a step, for the person to take:
   - `/init`: type it next.
   - `/run-skill-generator`: type it next, once; name what `app` found.
   - GitHub's rule: at `https://github.com/{owner}/{repo}/settings/rules`, *New ruleset*, then *New branch
     ruleset*, targeting `<base>`, with *Require a pull request before merging* ticked. Where `merges.you`
     isn't `admin`, only an admin of the repo can, so name that. Where `merges.rule` is `unavailable`,
     GitHub offers it for a private repo only on a paid plan, or once the repo is public.
4. **The facts pull request,** last: read `COMMIT.md`, beside this file, and follow it. The pick is the go
   for its branch, its file and its commit; the push still waits for a typed OK of its own.

`WRITE EXIT: 3`: quote the line; nothing was written. Then go on with the next pick.

🔴 **Setup never sets GitHub's rule and never replaces a status line, whatever the request:** no `gh api`
call that writes a rule, a ruleset or a branch protection, and no edit to a `statusLine` already set.
Asked for either, say you won't and why: the rule is a setting of the repo on GitHub, a person's to
change, and a status line already set is the person's own. Then say where they change it: the rule's steps
above, or the settings file `status_line` names (`user`, `project`, or `local` for
`.claude/settings.local.json`).
