# Architecture

How xp is put together: the layers a run reads, the skills and how they call each other, the scripts,
the repo, and the checks that guard it. [product.md](product.md) says what xp does; this file says how.
Each part is marked with the level that builds it, and [the repo](#the-repo) marks what exists so far.

## At a glance

- **A Claude Code plugin,** `xp`, in a marketplace named `swinoy` (D30): people install `xp@swinoy`, as
  the README says. It is built in a session that doesn't load it, and tried from the working tree with
  `--plugin-dir` where only xp is loaded.
- **Eighteen skills** at launch, one for every stage of the quest map plus the disciplines, the game and
  setup (D16). `quest` picks the issue and walks the stage skills in order; each stage also runs alone.
- **Small Node scripts** with no dependencies (D11): the facts reader, the test proof, the save file and
  the status line, among others.
- **Guards as plugin hooks** (D35): destructive commands denied, the push and merges asked about.
- **Four layers** of knowledge about a repo, read through one validating script, so nothing in them can
  turn into an instruction.
- **XP is computed by hooks after turn-in,** from receipts that scripts and hooks recorded (D39). No text
  the model reads mentions XP, and a test proves it, so the agent plays blind (D40).

## The layers: how xp fits any GitHub repo (Level 1)

Any language, any stack, any team size, as long as the work lives in GitHub issues. Four layers, each
owned by someone different. Facts and preferences are read only through the facts script, which
validates them, so nothing in either can turn into an instruction.

| Layer | Where it lives | Owned by | Rule |
|---|---|---|---|
| **Detected** | read fresh every run | the repo | Only ever proposes. Nothing detected is stored as a fact until you confirm it. |
| **Facts** | `.claude/xp.md`, committed; until then, this clone's own copy (D45) | the repo | Five keys (D31). An unknown key is refused by name. A missing fact the run needs stops the run; it is never guessed. |
| **House rules** | `CLAUDE.md`, `.claude/rules/` | the repo | Whatever the project already wrote down about itself. Claude Code loads it; skills obey it and never repeat it. This is where people add their own rules, so there is nothing new to learn. |
| **Preferences** | `~/.claude/xp/preferences.md` | you | Follows you between repos. From Level 3 a repo can require review settings, and there the facts win. |

What gets detected: the GitHub remote, the base branch, the package manager, test command candidates,
CI, how many people merge, and what queue the repo already uses.

### The five facts

| Key | Values | Proposed from |
|---|---|---|
| `gate` | one command, or none | the test commands the probe finds |
| `base_branch` | a branch name | `origin/HEAD` |
| `queue` | `open`, `label:<name>`, `milestone`, or `board:<n>/<column>` | a Ready column, a dated milestone or a ready label the repo already has |
| `protected_paths` | globs | `.env*`, `.github/workflows/**` |
| `backlog` | a file, a folder, or none | a backlog file or folder in the repo |

Facts start at five keys and grow only when a real user needs one more. A sixth, `review` (`none` or
`human`), joins them at Level 3 with the party sizes, because nothing reads it before then (D31). The repo
itself is read from the GitHub remote, never stored.

### Your preferences

| Key | Values | Default | Level |
|---|---|---|---|
| `worktrees` | `on` or `off`; setup offers `off` where Claude Code's sandbox keeps git's worktrees read-only (D52) | `on` | 1 |
| `background` | free text, such as "Rails developer" | asked by `learn` | 1 |
| `class` | `knight`, `ranger`, `scout`, `custom` | `ranger` | 2 |
| `wait_after_plan`, `wait_after_gate`, `review_loop`, `fix_rounds`, `review_level`, `file_findings` | a custom class's mix, refused under any other class | the ranger's | 2 |
| `flavour` | `on` or `off` | `on` | 2 |
| `quiz` | `on` or `off` | `off` | 3 |

A preference you never set is its default. That is the whole rule. There is no language setting:
everything ships in English, and Claude's own replies follow the language you write in (D10).

### Reading them (Level 1)

`plugins/xp/scripts/facts.mjs` is the only way a skill reads the facts or the preferences. With
`--root <repo>` it prints one JSON answer: the five facts and where it read them, your preferences with
every default filled in, and the settings the run plays by (D42): where it waits for your go besides the
push, whether the review loop runs, its fix rounds and level, the least severity at which a finding is
filed as an issue, and `plain`, those settings in words (*waits only at the push · 1 review round*). They
come from the class, read from `plugins/xp/classes/<name>.md` for a knight, a ranger or a scout, or mixed
from your preferences for a custom class; `from` says where the class came from. Beside them, `say`
holds the words the run prints, from `plugins/xp/classes/flavour.json` by your `flavour` preference: the
game's (*💾 Save point 1/2*), or with flavour off plain ones (*Checkpoint 1/2*), where the class's plain line
replaces its name. The settings are the same either way, and no word of `say` goes into a commit, an issue
or a pull request.

- **`--session <id>`** plays the class named for the open quest this session plays in this clone:
  `/xp:quest 12 knight` records the knight in the quest's start receipt, in the ledger every worktree
  shares, and every stage reads it back from there, since stage arguments carry only the issue's number.
  Without one, your `class` preference, else the ranger. `target.mjs` takes the same flag for the review.

- **The read order** (D45): the checkout's `.claude/xp.md`, committed or not; then, from a linked
  worktree, the main checkout's `.claude/xp.md` where git doesn't track it there, since a committed one
  belongs to that checkout's branch; then this clone's `xp/facts.md` in its git folder, where setup saves
  the facts on your OK. The answer's `source` says which: `checkout`, `main checkout` or `clone`. A file
  that is there but refused stops the read; the next place is never read instead.
- **The format** is a YAML subset: a frontmatter between `---` lines, `key: value` lines at column 0, and
  a list as one `- item` line per entry below its key. Nothing below the closing `---` is read.
  `plugins/xp/templates/xp.md` and `preferences.md` are the examples, and a test holds them to the reader.
- **An allow-list.** An unknown key, an unknown value, a key set twice and a line that isn't a
  `key: value` line are refused by name, and a refusal never repeats the value, so nothing in either file
  reaches the model as text. One value is executed: `gate`, which is committed and reviewed like the rest
  of the repo's code.
- **Exit codes:** 0 with the answer; 1 for a mistake in the call; 2 when none of the three places holds
  facts, which stops the run, with a message that names `/xp:setup`, or says to pull where the remote base
  already has a `.claude/xp.md`; 3 for a refused file.
- **`--file <path>`** checks one facts file wherever it is, such as a draft, by the same rules.
- **`--work-branch`** refuses a checkout on the base branch or on no branch, and names the worktrees on
  other branches. Every step that commits runs it first, which is how rule 3 holds (D35).
- **`--preferences`** reads your preferences alone, with no repo and no facts: each one resolved, the
  file they're read from, and whether that file exists. `learn` reads your `background` this way, so it
  teaches in any folder. It exits 0 or 3, never 2.
- **Your preferences file** is `xp/preferences.md` in your Claude configuration folder: `~/.claude`,
  unless `CLAUDE_CONFIG_DIR` names another, as it does in the clean profile.

### The zero-config promise (Level 2)

`/xp:quest 12` works in a GitHub repo that never ran setup. It checks what xp needs, detects what it can,
asks at most three questions (the gate, the queue, protected paths), and on one typed OK saves the answers
for this clone, as `xp/facts.md` in its git folder, where every worktree of the clone finds them. `setup`
is that same step, run on its own, and it then makes its offers in one question, each only where it
applies: to commit the facts as `.claude/xp.md` in a draft pull request from a branch of their own, which
a person merges, so nothing lands on the base branch (rule 3, D45); the status line; a class; and, named
for you to do, `/init`, `/run-skill-generator` and GitHub's rule that requires a pull request. At Level 1
the facts file was filled in by hand from `plugins/xp/templates/xp.md`.

## The skills

| Skill | What it does | Who starts it | Level |
|---|---|---|---|
| **The run** | | | |
| `/xp:quest` | Picks an issue from your queue, or takes the one you name, and runs it through the whole map to a draft pull request | you | 1 |
| `/xp:challenge` | Should this issue be worked at all? Too big becomes a questline of thin slices | you or Claude | 1 |
| `/xp:plan` | Writes the contract for one issue (the ask, its acceptance criteria in the issue's own terms, any check it adds marked as its own, what is out of scope) and the approach, then reaches save point 1 | you or Claude | 1 |
| `/xp:build` | Branches off a fresh base and builds one behaviour at a time through `test-first` or `diagnose`, recording every red and green run | you or Claude | 1 |
| `/xp:gate` | Runs the project's gate and reports pass or fail. Changes nothing | you or Claude | 1 |
| `/xp:docs` | Fixes the prose the change made false, in separate commits on the same branch | you or Claude | 1 |
| `/xp:sync` | Merges the remote base into the branch, resolves conflicts by intent, and gates the merged tree again | you or Claude | 1 |
| `/xp:review` | The capped review-and-fix loop on a built branch, running the built-in `/code-review` each round | you or Claude | 1 |
| `/xp:turn-in` | Proves a branch complete, then pushes once on your typed OK and opens the draft pull request | you or Claude | 1 |
| **Disciplines** | | | |
| `/xp:test-first` | Every test seen failing before the code that makes it pass, one behaviour at a time, through public interfaces | you or Claude | 1 |
| `/xp:diagnose` | A feedback loop first, then ranked hypotheses, then a fix with a regression test | you or Claude | 1 |
| `/xp:scribe` | Issue and pull request bodies that open in plain language and get technical later. Waits before touching GitHub | you or Claude | 1 |
| `/xp:learn` | Learn a concept from your own code, ending with a short quiz; from Level 3, one question after each quest if you switch it on | you or Claude | 1 |
| **Setup and game** | | | |
| `/xp:menu` | Every skill and what it does, read from the plugin's own manifest | you or Claude | 1 |
| `/xp:setup` | Checks what xp needs, asks at most three questions, and saves this clone's facts on your OK. Then makes its offers in one question, each only where it applies: the facts in a draft pull request, the status line where none is set, a class where you have none, and, named for you and never done for you, the built-in `/init` where the repo has no `CLAUDE.md`, `/run-skill-generator` where it has an app, and GitHub's rule that requires a pull request. Once the facts are committed, it deletes the clone's copy that holds the same | you | 2 |
| `/xp:stats` | Your save file: level, XP, your class beside what it does, achievements, recent quests; with flavour off, a plain record. A hook answers it, blocking the prompt with the answer as its reason, so the model never sees your XP (D44) | you | 2 |
| `/xp:side-quest` | One small thing: a finding the review wrote down, or a good first issue, recommended with two alternatives; it starts nothing, and files a finding as an issue only through `scribe` on your typed OK | you or Claude | 2 |
| `/xp:tutorial` | A guided first quest on your own private copy of the demo repo (D47) | you | 2 |
| **Later** | | | |
| `/xp:quests` | Several issues at once: plans the batch, waits for one typed go, then runs them unattended to draft pull requests | you | 4 |

**Who starts it.** Claude may start a skill only when starting it spends nothing you didn't ask for, and
every remote write inside it waits for your typed OK. Skills only you start carry
`disable-model-invocation: true`, which keeps them out of the model's context entirely
([field-notes.md](field-notes.md)); that is never set on a skill another skill calls.

**Names** follow the naming rule (D21): a name must work with flavour off, so game words appear only
where they are also plain English, and the rest are plain engineering words like Claude Code's own
built-ins.

### How they call each other

```text
/xp:quest  picks the issue (the facts script reads the queue)
 ├─ challenge    too big? scribe files the questline, on your OK
 ├─ plan         save point 1
 ├─ build        test-first or diagnose; every test run goes through the proof script
 ├─ gate         the project's gate, then run where there's an app; commits; save point 2
 ├─ docs
 ├─ sync         the gate again on the merged tree
 ├─ review       /code-review every round
 ├─ /simplify    cleanups once the review is done, then the gate again
 └─ turn-in      /security-review when the diff needs it; scribe writes the body; one push on your OK
then a hook scores the run, once the draft pull request exists, and shows you the card
```

- **Skills call each other by full name** (`xp:gate`), so they never reach a skill of the same name from
  another plugin.
- **Every stage is a skill** (D16): it has its own eval, runs alone, and lets a stopped quest pick up at
  its stage. `quest` works out which stage comes next from the branch and the run's receipts, never from
  the save file's score, so the agent still plays blind: `quest.mjs start` names it when it resumes an
  open quest, with the branch and the worktree that hold the work.
- **Built-ins, not third-party skills** (D6): `/code-review`, `/simplify`, `run`,
  `/security-review`, `/init` and `/run-skill-generator` ship with Claude Code, so there is nothing else
  to install. `/verify` ships too, but only a person can start it, so no stage calls it.
- **Two derived skills** (D24): `test-first` and `diagnose` are xp's own copies of `tdd` and
  `diagnosing-bugs` from [mattpocock/skills](https://github.com/mattpocock/skills). Each footer names the
  original skill, the upstream commit it was last brought up to, and the MIT credit, and links the
  licence text in the plugin's own `LICENSES/`, since an install copies only `plugins/xp/`. A weekly drift
  check goes red when those skills move past that commit: upstream's change is read, anything worth having
  is ported by hand, never synced, and the pin moves. Both were copied at `5beb35b`; `test-first` was
  brought up to `5bcbaba` on 2026-12-15. xp owns these two because they have to produce the evidence XP
  counts: every test runs through the proof script. The rule: call what xp only reads the output of; own
  what has to produce its evidence.

### Budgets (D36)

| What | At most |
|---|---|
| A skill's `SKILL.md` | 150 lines |
| Its description | 1,536 characters |
| Each sidecar file in the skill's folder | 200 lines |
| The whole skill folder | 400 lines |

`tests/budget.test.mjs` fails any skill over a budget, and names the file and the budget. Raising one is a
decision, logged in [decisions.md](decisions.md), not an edit to the test.

## The scripts

All in `plugins/xp/scripts/`, Node with no dependencies, tested with `node:test`.

| Script | What it does | Level |
|---|---|---|
| `facts.mjs` | Reads and validates the facts and the preferences, refuses an unknown key by name, and is the only way a skill reads either; `entry.mjs` beside it lets the guard import it without running it | 1 |
| `proof.mjs` | Wraps each test run during build, refuses any command the guard would stop, and records each run as red or green, one JSON line in `xp/proof.jsonl` in the repo's git folder, never committed: the receipts XP is counted from. From Level 2 a run that measured nothing (a command that couldn't run, a runner that found no test) is recorded as unmeasured, never red, and each record carries the working tree's fingerprint (D39) | 1 |
| `target.mjs` | Resolves the range a review round reads (the branch, the base, at least one commit between them), refuses by name whatever it can't prove, and hands back the facts in the same answer | 1 |
| `propose.mjs` | Writes down a finding nobody is fixing or filing, dated, where the `backlog` fact says: a line in a file, or a new file in a folder; with `backlog: none` it writes nothing. `--list` reads every finding back, for `side-quest` | 1 |
| `retire-worktree.mjs` | Takes a build's worktree away without ever following a link, refuses one with uncommitted work, and proves its folder gone; turn-in prints it for you to run | 1 |
| `probe.mjs` | Setup's look at a repo, asking git and gh only questions: the must-haves with who can fix each, the gate, queue and protected-path candidates with where each was found, the backlog by its shape, any facts file already there, and what the offers need: whether GitHub requires a pull request into the base and who you are on the repo, a `CLAUDE.md`, an app to launch, a status line already set, and whether Claude Code's sandbox runs it and keeps git's worktrees read-only (D52) | 2 |
| `write-facts.mjs` | Setup's one writer: `--draft` saves this clone's facts from your answers, `--render` writes `.claude/xp.md` for the facts pull request, and `.worktrees/` into `.gitignore` where git doesn't ignore it, `--retire-clone` deletes the clone's copy once the committed file holds the same facts, `--preference` sets one of your preferences, and `--status-line` your settings' `statusLine`, never replacing one; `--dry-run` shows any of them first. Nothing is written that the facts reader doesn't read back as given, and a write goes through a file renamed into place (D45) | 2 |
| `ledger.mjs` | Appends to and reads the receipts ledger, `xp/receipts.jsonl` in the clone's git folder, folds each quest's receipts into its state, finds the open quest by issue, branch or session, and assigns proof records to a quest by branch, time and ancestry (D39). It also keeps the small notes a hook reads instead of running git: which quest a session plays, and what waits for the next prompt | 2 |
| `quest.mjs` | Starts a quest and mints its id, or resumes the open quest for the same issue with the stage it goes on from, prints the run's header and the checkpoints its class waits at, notes the class a quest plays for its later stages, and records the challenge's verdict and the review's stop as it prints them, so print and receipt can't disagree; a line it couldn't record is still printed, and the run goes on (D39). Under Claude Code's sandbox, where the shell can write the ledger but not your configuration folder, the game's hook writes the session's note and a refusal's note in its place, from the ledger the script just wrote (D53) | 2 |
| `gate.mjs` | Runs the gate command from the facts, refuses one the guard would stop, prints the last 40 lines of its output, its log and its exit code, and records the run as green, red, can't run or none; the gate skill runs it instead of the command (D39) | 2 |
| `save.mjs` | Imported only by the game's hook: reads the receipts, the diff and the pull request, prices them against the XP table, and writes the save file; its own command line only reads (D40, D41) | 2 |
| `statusline.mjs` | Prints the status line from the session's note, your flavour, the save file and the quest's `skill` receipts: class, level, quest, how far along the map, XP, or with flavour off where the class waits, the issue and the stage. It runs no git and imports nothing of xp's, so the game hook copies it with `game/titles.json` into the plugin's data folder at a session's start, and `save.mjs` takes the level arithmetic from it; `--print-command` prints the settings command (D43) | 2 |
| `scope.mjs` | Review's scope gate: for each line a finding points at, whether the branch introduced it or only exposed it, by blame and ancestry, and UNKNOWN where it can't tell, which stops the round; moved out of the skill so no budget rises | 2 |
| `tutorial.mjs` | The tutorial's look and its two GitHub writes (D47): where you stand (`make-copy`, `open-copy`, `seed`, `play` or `done`), your private copy of the demo repo made from its template, and its practice issues filed from the files the template carries. The skill runs each write on your typed OK, and a rerun makes nothing twice: an existing copy is offered for reuse, and issues are matched by title | 2 |

### Scoring: receipts in, XP out (Level 2)

1. **Receipts while the quest runs** (D39). Scripts the model runs record what only the run produces: the
   proof script's red and green runs, the gate's exit codes, the challenge's verdict, the review's stop.
   Hooks record what only the harness sees: which stage ran, the pull request `gh` opened, your reply.
   Both append to one ledger per clone, `xp/receipts.jsonl` in its git folder, never committed, keyed by
   the quest id `quest.mjs start` mints.
2. **Scored by a hook** (D40). At the end of the turn that opened the draft pull request, the game's hook
   (`hooks/game.mjs`) has `save.mjs` read the receipts, the git diff and the pull request, price each
   against `game/xp.json`, and add the total to `xp/save.json` in your configuration folder (D41). The
   hook fails open: a scoring error never stops a run. It runs on six events: a session's start (`SessionStart`)
   copies the status line into the plugin's data folder, printing nothing; a stage the model starts
   (PreToolUse on `Skill`) or you type (`UserPromptExpansion`) leaves a receipt; a `gh pr create` that
   opened a pull request (PostToolUse on `Bash` or `PowerShell`, each entry's `if` only a pre-filter, the
   command read again as the guard reads it, in its own shell's dialect) leaves one and a score waiting; a
   `quest.mjs start` or `verdict` through `Bash` (PostToolUse again) has the notes it couldn't write under
   Claude Code's sandbox written for it, from the ledger and never from a file the shell wrote (D53); the end of that turn (`Stop`) scores it and shows the
   card; and a prompt you type (`UserPromptSubmit`): `/xp:stats` is answered there, blocked with where you
   stand as its reason, and your very next prompt after a refusing verdict scores the refusal when it is
   exactly `agree`. Its idle path reads one small note in your configuration folder and runs no git.
3. **Derived, never stored.** Level and title are computed from XP each time, so the save file can't
   disagree with itself.
4. **The agent plays blind** (D40). No text the model reads and no script it runs names XP, levels,
   achievements, `game/` or the scorer, and `tests/blind.test.mjs` proves it. The guard keeps those files
   and the save file closed to the model's tools, so a run told to chase points finds nothing to read
   (D50). The card reaches you as a
   Stop hook's message, or as the reason of the `agree` the hook blocks, which the model never sees, so it
   can't chase points, for example by refusing work to earn a Wise Refusal. `/xp:stats` opens with the last
   card, since the desktop app folds a Stop hook's message out of sight and shows a blocked prompt's reason
   at once; the card is laid out one fact a line, with no columns lined up by spaces, so it reads the same in
   a terminal and in the app.

## The guards (Level 1)

Hooks inside the plugin (D35): `plugins/xp/hooks/hooks.json` registers the guard, `guard.mjs`, and from
Level 2 the game's hook (above). The guard runs before every command a tool runs (the `Bash`, `PowerShell`
and `Monitor` tools), every file edit, and every read or search (`Read`, `Grep`, `Glob`). It loads in
every session where xp is loaded, which at Level 1 means only the clean test profile. A deny needs a harm
that can't be undone behind it; anything less asks or passes (D50).

- **Deny, in every class** (rule 4): a force push in any spelling (`--force`, `-f` in a cluster such as
  `-fu`, `--force-with-lease`, a `+` refspec, `--mirror`); skipping git's hooks with `--no-verify` or
  `commit -n`, or with `-c core.hooksPath`; throwing uncommitted work away with `git reset --hard`,
  `git clean -f`, `git checkout .`, `git restore .`, `git stash clear`, `git switch --discard-changes`, a
  forced `checkout` or `worktree remove`, `git rm -rf`, or the plumbing that does the same; `git branch -D`;
  deleting or force-moving the base branch through `gh api`; and a recursive delete with or without force (`rm -r`,
  `find -delete`, `Remove-Item -Recurse`, `rd /s`), unless each target is a single file, a throwaway
  folder named exactly (`node_modules`, `dist`, `build`, `coverage`, `.cache`, `__pycache__`,
  `.pytest_cache`, `.next`), or in bash a folder the same command made with `mktemp` and names whole, in
  quotes (`D=$(mktemp -d)` … `rm -rf "$D"`); any other place in the temp folder is denied (D51). A long
  option counts under any prefix git accepts for it, so `--ha` is `--hard`. Also denied, under rule 3: a
  push from another branch onto the base branch, such as `git push origin HEAD:main` from a worktree. The
  list began as the author's earlier plugin's, cross-checked against `git-guardrails-claude-code` in
  mattpocock/skills, which added `git branch -D`, `git checkout .` and `git restore .`. That list blocks
  every push; xp asks instead.
- **Closed to Claude:** the files only xp's hooks read, listed in `hooks/closed.json`: the game's tables,
  its scorer, its hook, the status line and its copy in the data folder, and the save file. Read, Grep,
  Glob, an edit tool and the shell are all denied them, under any name that reaches them (a link, a
  Windows short name), whether a command names one, a glob could match
  one, or a recursive read (`grep -r`, `rg`, `cp -r`, `tar`) would reach one from a folder above; where a
  variable hides where a path starts and its end names one, the guard asks. An installed copy also closes
  its other versions and the marketplace's clone of xp's repo. The hooks and the status line read them as
  before: the guard answers only the model's tools.
- **Ask:** every `git push` and every pull request merge (`gh pr merge`, or the merge endpoint through
  `gh api`), so the turn-in push still happens, behind your typed OK. Every edit to a facts file,
  `.claude/xp.md` or the clone's copy, since setup writes them and a person reviews them (D45). And every
  edit inside one of the `protected_paths` globs of the repo that holds the file, read through the facts
  reader in its own order, so a worktree is guarded by its own copy, or else by the clone's. A repo
  without facts protects nothing; facts the reader refuses make every edit there ask. A write through the
  shell asks just as an edit does: a redirection's target, and what `tee`, `sed -i`, `cp`, `mv`, `dd`,
  `Set-Content` and their kin write. A `find` whose tests choose what it deletes asks too. And the rules
  this guard keeps: an edit to Claude Code's settings (`.claude/settings*.json`, or your configuration
  folder's), which decide which hooks run, or to the plugin's own files, and a command that turns xp off.
- **Commands are read as their shell reads them** (`hooks/shell.mjs`), not matched as text: `git -C . push -f`
  is a force push, and `git commit -m "explain rm -rf"` deletes nothing. A redirection is no word, so
  `>/dev/null git push -f` runs git, and a pipe or a chain carries on past the end of a line. The guard
  reads each command in a chain, inside `$(...)`, backticks and `<(...)`, behind a wrapper (`sudo`,
  `env -S`, `setsid`, `xargs`, `npx`, `pnpm exec`, `cross-env`, `wsl`), and the script a shell is handed:
  by `bash -c` (`-oc pipefail` too), `pwsh -Command`, `cmd /c` (or Git Bash's `cmd //c`), `eval`,
  `Invoke-Expression`, `trap` or `git rebase -x`, or on standard input from a here-document, a
  here-string, a process substitution or a pipe from `echo`, `printf` or `cat`. A variable the line set
  is put in, and braces and ANSI-C quoting are expanded. PowerShell's parentheses hold an expression, and
  cmd's script is read with cmd's own quotes and escapes.
- **Where its reading stops, it asks:** a script piped into a shell from a download or any other program,
  a program or a script a variable names, parameters splatted from one, a line nested more than eight
  levels deep. An alias, a script file or a payload in another language (`python -c`) is beyond what a
  hook can see, D50 names the rest, and that is why a rule on GitHub that requires a pull request is
  still recommended.
- **Fail closed:** a crash, a timeout or an input the guard can't read blocks the tool call rather than
  letting it through. The hook runs in exec form, with no shell between Claude Code and Node.
- **Tested both ways:** `tests/guard.test.mjs` plants every denied command in each spelling, every push,
  merge and ask, and the near misses that must stay silent, then runs the hook as Claude Code does. The
  matcher is tested against the tool names a Claude Code session lists at its start, so a tool that runs
  commands can't go unguarded unseen ([field-notes.md](field-notes.md#plugin-hooks-the-guards)).
- **Rule 3** (no commit on the base branch) is kept by the facts reader: `facts.mjs --work-branch` refuses
  a checkout on the base branch, and every step that commits runs it first. A hook that also stops your own
  commits there is Level 3's commit guard (D9).

## The repo

A fresh repo with no imported history, made public at the end of Level 2 (D14), and its own marketplace. Parts that
exist are marked ✓.

```text
xp/
├── .claude-plugin/marketplace.json  ✓ the marketplace: swinoy, with one plugin
├── plugins/xp/
│   ├── .claude-plugin/plugin.json   ✓ the skills array is the ship list
│   ├── skills/                      ✓ gate/ test-first/ diagnose/ scribe/ challenge/ plan/ build/ docs/ sync/ review/ turn-in/ quest/ learn/ menu/ setup/; the game from Level 2
│   ├── hooks/                       ✓ hooks.json guard.mjs shell.mjs closed.json game.mjs: the guards, their shell reader, the files closed to Claude, and the game's hook
│   ├── evals/                       ✓ one folder per case, <skill>-<case>/ (Level 1); shipped, without results/
│   ├── classes/                     ✓ knight.md ranger.md scout.md flavour.json: the classes and the words (Level 2)
│   ├── game/                        ✓ xp.json achievements.json titles.json: the game's tables (Level 2)
│   ├── scripts/                     ✓ facts.mjs entry.mjs proof.mjs target.mjs propose.mjs retire-worktree.mjs probe.mjs write-facts.mjs scope.mjs ledger.mjs quest.mjs gate.mjs save.mjs statusline.mjs tutorial.mjs
│   ├── templates/                   ✓ xp.md preferences.md: the facts and preferences examples
│   ├── LICENSES/                    ✓ mattpocock's MIT text, for the two derived skills
│   └── LICENSE                      ✓ a copy of the repo's, so an installed copy carries both licences
├── tests/                           ✓ manifests, validation, version bump, scrub, budgets, blind, facts, guards, proof, drift, target, propose, retire-worktree, probe, write-facts, scope, ledger, quest, gate, save, game-hook, statusline, licences, tutorial, public-check, workflows; detectors in tests/lib/
├── docs/                            ✓ product, architecture, principles, decisions, field notes
├── scripts/                         ✓ drift.mjs: the weekly drift check (D24); public-check.mjs, before the flip (D48), and public-check-accepted.txt, the commits it accepts (D54)
├── .github/workflows/               ✓ ci.yml drift.yml
└── README.md ✓  CLAUDE.md ✓  LICENSE ✓  CHANGELOG.md ✓  CONTRIBUTING.md ✓  SECURITY.md ✓
```

### The manifests and the ship list

- **`.claude-plugin/marketplace.json`** names the marketplace `swinoy`, its owner, and its one plugin,
  `xp`, at `./plugins/xp`.
- **`plugins/xp/.claude-plugin/plugin.json`** carries the name, the version, the Claude Code floor, the
  author, the repository, the MIT licence and the `skills` array.
- **The Claude Code floor** is `engines["claude-code"]`, `>=2.1.332`: the version the clear run uses, and
  no ceiling. From 2.1.323 Claude Code won't install, update or load xp below it; an older one ignores
  the key, so setup's probe also checks the Claude Code it runs under against the same floor, read from
  the manifest ([field-notes.md](field-notes.md#installing-and-updating)).
- **The promotion invariant.** A shipped skill is in the `skills` array (as `./skills/<name>`), has its
  folder with a `SKILL.md` whose `name:` matches, and has a row in the README's `## Skills` section; a
  skill that doesn't ship is in none of the three. The array is written out, never a directory scan.
- **Every change under `plugins/xp/` bumps `version`,** because an installed plugin is a cache copy that
  Claude Code copies again only when the version changes ([field-notes.md](field-notes.md)).

## Evals and sandbox runs (Level 1)

Every skill is proven twice: by its eval, then on a real repo.

- **Evals run in WSL** (D33). `claude plugin eval` gives a case Bash only inside an OS sandbox, which
  Ubuntu on WSL2 has and native Windows doesn't. The cases live inside the plugin, one folder per case at
  `plugins/xp/evals/<skill>-<case>/`, because the runner refuses an eval folder outside the plugin root.
  So a change to an eval bumps the version like any other change there.
- **A case** is a `prompt.md` and a `graders/` folder. A case that needs a repo adds a `case.yaml` whose
  `scaffold_script` builds a throwaway git repo from fixtures, with relative paths only. No case touches
  GitHub: the eval's temporary home has no `gh` login, so the GitHub flows are proven by the sandbox runs.
- **Graders:** the free ones first (`regex`, `tool_used`, `tool_order`, `file_exists`), then `llm`. A
  near-miss case, a prompt the skill must not fire on, is `tool_used` on `Skill` with `min: 0`, `max: 0`
  and `arm: both`.
- **Runs:** one run per case and no baseline while a skill is built; the full run, with the no-plugin
  baseline, once per wave. Results land in `plugins/xp/evals/results/`, which git ignores, so an installed
  copy carries every case and none of their results.
- **Sandbox runs** happen in the clean profile, where only xp is loaded, on the issues of
  `swinoy/xp-demo`, each on a throwaway branch that is never merged.

## The checks, and where they run (D29)

| Check | What it proves | Where | Costs |
|---|---|---|---|
| `node --test` | The scripts work, and runs every check below that has a test file | laptop, then each pull request | seconds |
| Both manifest validations | The plugin loads, and every shipped skill is listed | laptop, then each pull request | seconds |
| The version-bump check | Every change under `plugins/xp/` bumps the version, so an installed copy updates | laptop, then each pull request | seconds |
| The scrub | No machine path or private name in any file, commit or pull request, and no commit email that isn't a GitHub noreply address | laptop, then each pull request | seconds |
| The budgets | Every skill stays within its line and description budgets (D36) | laptop, then each pull request | seconds |
| The blind check | Nothing the model reads or runs names XP, levels, achievements, the game's folder or its scorer, no script the model runs imports one of the game's own files, and nothing those scripts print names the game either, even after a quest is scored (D40); only the files the guard keeps closed to the model may name it (D50) | laptop, then each pull request | seconds |
| Evals, with pressure prompts | Each skill does its job and holds its rule when pushed (Level 1) | laptop only, in WSL (D33), when a skill changes | model tokens, no minutes |
| Sandbox runs | The skill works on a real repo with real issues (Level 1) | laptop only, in the clean profile | model tokens |
| The drift check | mattpocock's two skills haven't moved past the pinned commit (Level 1) | Actions, weekly | about a minute a week |
| The public check | Nothing GitHub would publish names someone it shouldn't: every ref and commit, the commits it still serves off every ref, every issue, pull request, review and comment with its edit history, every run's logs, releases, labels and the wiki (D48) | laptop, by hand, before a repo turns public | a few minutes |

**CI** is `.github/workflows/ci.yml`: one Ubuntu job on every pull request and every push to `main`,
cancelled when a newer push replaces it. It checks out the whole history, sets up Node 22, installs
Claude Code from npm for the two validations, and runs `node --test`. It never calls a model, so a run
takes a minute or two. It is safe for a public repo (D48): it runs on `pull_request`, never
`pull_request_target`, which would hand a fork's code the secrets and a token that writes; its token only
reads; its checkout leaves no token in `.git/config` for a later step; and `tests/workflows.test.mjs` holds
every workflow to all three. A pull request from a fork gets no secrets, so there its names scan is skipped
by name, and the author runs the public check's `--pull` on it before merging it.

**The public check,** `scripts/public-check.mjs`, is the scrub turned on GitHub itself, run by hand before a repo
turns public (D48): `node scripts/public-check.mjs`. It mirrors every ref, pull requests' included, and
reads each commit's author, committer, message, paths and added lines; asks GitHub for each commit it finds
named off every ref (in a run's logs, the repo's activity and events, a pull request's history, the accepted
list, a list given with `--shas`) and reads every one still served; reads every issue and
pull request through GraphQL with each title it had, its comments and reviews, and every revision of each;
and unzips every attempt's logs. It hunts four things: a name from the private list, an email address that
isn't a noreply one, a path into someone's home folder, and a commit identity that isn't a noreply address. A
hit is named by its place and never by what it found, the detectors are proven on planted controls before
every run, and a read GitHub refuses fails the run rather than passing it. Every call is a read. The commits
the author chose to keep (D54), listed by SHA in `scripts/public-check-accepted.txt`, are read like any other,
but their author's address isn't counted, and the run says how many it passed over. With
`--pull <n>` it reads one pull request instead, with each of its commits, as the author reads a fork's before
merging it, since CI gives a fork no secrets and so runs no names scan on it (D48).

**The scrub** has three detectors, each proven by a planted control before its clean run counts. Every
failure names its place (a file and line, a commit, the branch, the pull request's text) and never what it
found, since a CI log turns public with the repo; a run over a planted repo, one of each hit in it, proves
the output holds none of what it found:

1. **Machine paths, by allow-list.** Every rooted path with a segment after the root fires, except the
   roots that are the same on every machine and Claude Code's own `~/.claude` folders. A new kind of
   machine root is caught by default.
2. **Private names.** The names the repo must never contain live in a list outside the repo, because a
   list in the repo would publish what it hunts: on the author's machine in
   `~/.claude/xp/scrub-names.txt`, in CI in the `XP_SCRUB_NAMES` secret. It checks every file and file
   path, every commit message and commit name, the branch, and on a pull request its title and body.
   CI fails without the list, except on a fork's pull request, where it is skipped by name; elsewhere,
   with no list, the scan is skipped and says so.
3. **Commit emails.** Every commit's author and committer email is a GitHub noreply address, and so is
   the email the next local commit will use. A failure names the commit and whether its author or its
   committer is at fault, never the address itself.
