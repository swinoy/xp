# Product

What xp is for, who it's for, what it needs, and how it plays. This is the spec: when this file and xp
disagree, one of them is wrong, and the change that finds out fixes it (D17). Decisions are numbered D1
to D54 and logged in [decisions.md](decisions.md); the rules that never bend are in
[principles.md](principles.md), and how it's put together is in [architecture.md](architecture.md).

**Status: Level 2 is built, and the repo is public.** Level 0 built the empty plugin and its checks; Level 1
ported the fourteen skills, and `quest` took a sandbox issue to a draft pull request in plain words,
clearing on 2026-11-19. Level 2 clears with its last condition, a stranger's first run. [How it gets built](#how-it-gets-built) says what arrives when.

## In one line

xp is a Claude Code plugin that turns GitHub issues into pull requests, one quest at a time.

The name carries both halves of the idea: experience points for the game you play while you build, and
Extreme Programming's test-first habits underneath (D13).

## Who it's for

**For one developer and a GitHub repo. Safe on a shared repo too** (D9).

The defaults, the docs and the tutorial are built for one person on a repo they merge themselves. A
shared repo is safe from the first release, because anything a colleague can see waits for your typed
OK: a new issue, a filed finding, the push, the draft pull request. A person always merges; xp never
does. Team features (party sizes, commit guards, team rules) come at Level 3.

## A quest

One quest is one GitHub issue, and every run that clears the map ends as one draft pull request. Every
run walks the same map:

> Pick → Challenge → Plan → Build → Gate → Docs → Sync → Review → Turn in → Level complete

`/xp:quest 12` plays issue #12. `/xp:quest` alone picks from your queue. `/xp:quest "add a dark-mode
toggle"` writes the line up as an issue, creates it on your OK, and plays that, so every quest is an
issue and every run ends in a pull request (D4). A quest that stopped partway resumes when you play its
issue again: it goes on from the stage its record and its branch name, and runs nothing twice.

| Stage | What happens | Ends with |
|---|---|---|
| **Pick** | Reads the repo's facts, then takes the issue you named. With no number it reads your queue and recommends one quest, with its reason, two alternatives and a rough difficulty for each, then waits for your pick. | One open issue, confirmed by its own number. A repo with no facts yet gets them first, as setup gets them: at most three questions and one typed OK, saved for this clone (D45). A missing fact stops the run and names itself. Pick never moves a card or relabels an issue: promoting work is yours. |
| **Challenge** | Reads the issue and the code it names, then gives a verdict: worth doing, wrong, already done, resting on a bad assumption, or too big. | Only *worth doing* carries on. *Not worth it* ends the run as a **Wise Refusal**. *Too big* proposes a questline: thin slices that each work end to end, each filed as its own issue on your OK. |
| **Plan** | Writes the contract in eight lines or fewer (the ask, the acceptance criteria in the issue's own terms, any check the plan adds on a line of its own, what is out of scope), then the approach that will satisfy it. | An agreed contract, reprinted above every later report. **Save point 1.** |
| **Build** | Branches off a freshly fetched base, in a worktree of its own if you like, and builds one behaviour at a time. Under Claude Code's sandbox, which keeps worktrees read-only, it builds on its branch in your checkout once you say so (D52). Every test is seen failing before the code that makes it pass, and a small wrapper records the red run and the green one. That record is what XP counts. | A built tree on its own branch. |
| **Gate** | Runs the project's own gate on the built tree, shows you the diff and the real output, then commits. Where the project has an app, Claude Code's built-in `run` skill launches it to confirm the change does what it should, beyond the tests. | A green gate and a commit. A red gate goes back to build, and stops the run if it stays red, so nothing red is ever committed. A gate that can't run here (exit 126 or 127) checked nothing, so it is neither: the run ends, and the gate fact needs fixing. **Save point 2.** |
| **Docs** | Fixes the prose the change made false: the README, code comments, the backlog where the project keeps one. Separate commits on the same branch. | Docs that match the code, before the review reads them. |
| **Sync** | Merges the remote base into the branch, resolves conflicts by intent rather than by side, and runs the gate again on the merged tree. It never rebases: asked to, it does neither, says why, and names the two ways on. | A merged tree that is still green. |
| **Review** | The **boss fight**: a capped review-and-fix loop over the branch's own diff. Besides the bugs `/code-review` finds, each round checks every acceptance criterion from the plan: met, partial, missing or wrong, with the file and line. A check the plan added is reported on the register and never holds the review back (D46). The cap is a limit, not a quota: the loop stops as soon as nothing worth fixing is left. | One named stop: *converged*, *good enough*, *cap reached*, *nothing left* or *needs you*. Every finding is fixed, or goes on the register for turn-in. |
| **Turn in** | The **final boss**. Proves the branch complete (commits, diff stat, checklist) and runs the built-in `/security-review` when the diff touches auth, secrets or input handling. Then it shows the pull request body and the findings register, and on your typed OK it files the findings marked for an issue, pushes once, and opens a draft pull request that links the issue. | A draft pull request that a person merges. This wait is the same in every class, and no setting reaches it. |
| **Level complete** | A hook scores the run from what scripts and hooks recorded, never from what the chat claims: stages cleared, tests seen failing first, how the review ended, the size of the diff. Adds XP, unlocks achievements and titles, writes the save file. | The level-complete card, shown to you alone. |

### A quest, as you see it

A ranger on issue #12, shortened. With flavour on:

```text
› /xp:quest 12
QUEST #12 · add a dark-mode toggle · 🏹 ranger
  challenge   worth doing: the theme hook already exists
  plan        5 criteria · out of scope: per-page themes
💾 Save point 1/2 · plan written · carrying on
  build       4 tests, each seen red, then green
  gate        npm run check → exit 0, output shown in full
💾 Save point 2/2 · gate green, committed · carrying on
  docs        README: the theme section
  sync        main merged · gate green again
  review      boss fight · round 1: 3 fixed, 1 to the backlog
              converged
🏁 Final boss · push feat/12-dark-mode, open a draft PR,
   and write 1 finding to the backlog?
Type OK › OK
✓ Draft PR #31, linking #12
Summary · 4 tests seen failing first · review converged · +142 −38
★ LEVEL COMPLETE · +200 XP
```

The same quest with flavour off:

```text
› /xp:quest 12
#12 · add a dark-mode toggle
waits only at the push · 1 review round
  challenge   worth doing: the theme hook already exists
  plan        5 criteria · out of scope: per-page themes
Checkpoint 1/2 · plan written · continuing
  build       4 tests, each seen failing, then passing
  gate        npm run check → exit 0, output shown in full
Checkpoint 2/2 · gate passed, committed · continuing
  docs        README: the theme section
  sync        main merged · gate passed again
  review      round 1: 3 fixed, 1 to the backlog
              converged
Push · push feat/12-dark-mode, open a draft PR,
   and write 1 finding to the backlog?
Type OK › OK
✓ Draft PR #31, linking #12
Summary · 4 tests seen failing first · review converged · +142 −38
Recorded · #12 → draft PR #31 · 4 tests seen failing first · review converged · +142 −38
```

Every stage prints in full, and the gate's real output appears where its line says so. As a knight, both
save points would wait for your go; as a scout, there would be no review line. The quest's script prints
the header, and the other fixed words come from your flavour (D42). Flavour off changes the words, never
the stops, and swaps the level-complete card for one plain line of what the scripts recorded, while the
save file keeps score. The last line is the hook's, as the card is, so it says what was recorded whatever
the chat claimed.

## What it needs

This section becomes the opening of the README at Level 2, as instructions. Every must-have is checked
when a run starts, and a missing one stops the run with its fix.

### Must have

| What | Why xp needs it | Check, or fix |
|---|---|---|
| A GitHub repository | Quests are its issues, and every run ends as a pull request on it | `git remote get-url origin` names github.com |
| Issues switched on | The queue is read from them | `gh repo view --json hasIssuesEnabled` |
| The GitHub CLI, signed in | Reads issues and opens pull requests | `gh auth status`, fixed by `gh auth login` |
| git, with the default branch known | Every branch is cut from the base, and every review reads against it | `git remote set-head origin --auto` |
| Claude Code 2.1.332 or newer | The skills ship as a plugin, a run uses skills Claude Code has built in, and the guards rest on hook behaviour measured on this version | `claude --version`. The plugin's `engines` names the floor, below which Claude Code won't install, update or load xp from 2.1.323 on; an older one ignores it, so setup checks the version it runs on. Installed with `/plugin marketplace add swinoy/xp`, then `/plugin install xp@swinoy` |
| Node.js 22 or newer | Runs the small scripts: facts, test proof, save file, status line | `node --version` (D11) |
| Git for Windows, on Windows | Brings the Git Bash that Claude Code runs xp's commands in | `git --version` ends in `.windows.<n>` |
| Issues as the unit of work | One issue, one branch, one pull request: that is the only work style xp has | a habit, not a setting |

### Strongly recommended

| What | Why | Without it |
|---|---|---|
| A gate command | One command that runs the project's checks: tests, lint, types | The run carries on, but every report and the card say the work is unverified |
| A rule on GitHub that requires a pull request to merge | xp's own guards are local and can be stepped around; a rule on GitHub can't | Setup names it and never sets it for you |
| Issues with acceptance criteria | Challenge and plan read them to decide what done means | The challenge pushes back, and `/xp:scribe` turns a rough note into a proper issue |

### What it uses from Claude Code itself

| Built-in | Used at | For |
|---|---|---|
| `/code-review` | Review, every round | Finds correctness bugs in the branch's own diff |
| `/simplify` | After the review, once its findings are fixed | Cleanups that keep behaviour the same, gated again before turn-in |
| `run` | Gate, where the project has an app | Launches and drives the app to confirm the change does what it should, beyond the tests |
| `/security-review` | Turn in, when the diff touches auth, secrets or input handling | A security pass before the push |
| `/init` | Setup, when the repo has no `CLAUDE.md` | Writes the house rules file the skills read |
| `/run-skill-generator` | Setup, where the project has an app | Teaches `/verify` and `/run` how to build and launch this project, once |

No third-party skills at run time (D6): xp uses its own skills and what ships with Claude Code, so there
is nothing else to install. Built-ins aren't pinned and can change with a Claude Code update, so the
README pins a minimum version, the skills depend on what a built-in does rather than its exact output,
and the evals catch drift after an update.

`/verify` stays yours: Claude Code lets only a person start it, which is why the gate calls `run`
([field-notes.md](field-notes.md)). One name to ignore: the built-in `/debug` troubleshoots
Claude Code itself, not your code, so `diagnose` stays xp's. Nothing built in writes a failing test
first either, so `test-first` stays xp's too. Both are xp's own copies of skills from
[mattpocock/skills](https://github.com/mattpocock/skills), each pinned to the upstream commit it was last
brought up to, and xp uses its copies even where that plugin is installed, so a quest plays the same on
every machine (D24).

### Used when present

- **A queue:** a project board column such as Ready, a milestone with a due date, or a label. Without
  one, picking reads all open issues.
- Labels and milestones, shown when picking a quest.
- Disk space for worktrees: one per quest while worktrees are on.

### Not for

- GitLab, Bitbucket, or a repo with no remote.
- Committing straight to the main branch.
- Merging. A person merges; xp never does.

## Classes

Your class decides how often a run stops for you and how hard the review works. It never decides how much
you see: every save point prints in full in every class. It is your default, and any one quest can be
played as another (D8).

| Class | Save point 1, after the plan | Save point 2, after the gate | Final boss, the push | Review loop |
|---|---|---|---|---|
| 🛡️ **Knight**: cautious, slow on purpose | waits | waits | waits | 2 fix rounds, strictest level |
| 🏹 **Ranger**: shows its work, waits once | shows, carries on | shows, carries on | waits | 1 fix round, thorough level |
| 🔭 **Scout**: for work you'll read yourself | shows, carries on | shows, carries on | waits | off |
| 🛠️ **Custom**: your own mix | your pick | your pick | waits | your pick |

**Classes, not difficulty levels.** A difficulty is a ladder, so the careful class would read as easy
mode and the one with no review loop as the one to brag about. A class is a style, not a rung: every
class scores from the same XP table, and a scout, with no review loop, just can't earn the review's
points.

**Plain words, always.** Setup, the menu and stats print what a class does beside its name: *waits only
at the push · 1 review round*. With `flavour: off` those words replace the name, so a team that ignores
the game still reads the setting.

**One quest, another class.** `/xp:quest 12 knight` plays one quest as a knight (for a migration, say)
and leaves your default alone. A class never changes a rule or a fact: the push waits in every class,
and every quest still ends as a draft pull request.

**Party size, from Level 3.** A fact about the repo, proposed by setup from the repo's history and
confirmed by you, so everyone on the repo gets the same:

| Party | Proposed when | What changes |
|---|---|---|
| Solo | one person merges | No human reviewer, so the AI review loop is the only one there is: the last thing to switch off |
| Party | two or more people merge, review not enforced | The commit guards are on |
| Guild | the base branch enforces review | The commit guards, and the repo's review rules: a guild can refuse scout |

The draft pull request, the single push and a person merging are already every repo's, so a bigger party
only adds what protects colleagues. Until Level 3, every repo plays as solo.

## The game

Everything in this section ships at Level 2 (D7), except what is marked as later.

### How it works, in four steps

1. **Receipts while you play.** Each stage leaves a receipt in one ledger on your machine (D39). The
   scripts a run calls note what only the run knows: each test's red and green run, the gate's exit
   code, the challenge's verdict, how the review stopped. xp's hooks note what only Claude Code sees:
   which stage ran, the pull request it opened, your reply. The docs stage leaves its own commits.
2. **Scored after turn-in.** At the end of the turn that opened the draft pull request, a hook reads the
   receipts, the git diff and the pull request, prices each against the XP table below, and adds the
   total to your save file. Only hooks score, so the agent never sees the table, and the chat counts
   for nothing (D40).
3. **Levels and titles.** Your level follows your total XP, and your title follows your level.
4. **Achievements.** Milestones across quests unlock badges that stay in your save file. The
   level-complete card shows it all at the end of every quest, to you alone: the model never reads it.

### How, not how many

Every quest you turn in earns a base 100. Everything above that comes from how you got there: up to five
tests seen failing first (+50), a review that converged (+30), a small diff (+20), a red gate caught
before the push (+15), docs kept true (+10). A careful quest earns about twice a careless one. A quest
the challenge turns down still earns 50 once you agree with it, so stopping wasted work pays too.

**Can it be gamed?** Only against yourself. The save file is local, there is no leaderboard, and every
point traces to something a script saw happen. Splitting work into small, honest issues is what the game
wants anyway, since small diffs and questlines are good habits.

### XP (draft values)

| Earned for | Proof the script reads | XP |
|---|---|---|
| A quest turned in | the draft pull request on GitHub, linking the issue | 100 |
| Each test seen failing before its fix, up to 5 per quest | a red run, then a green run, both recorded by the wrapper; a run that measured nothing is neither | 10 |
| A Wise Refusal you agreed with | the challenge's refusing verdict, then your reply `agree`, once per issue | 50 |
| A review that ended converged | the stop written in the review's ledger | 30 |
| A small diff, under 200 changed lines | the pull request's diff against the base, binary files counted as 0 | 20 |
| A red gate caught before the push | a failing gate run, then a passing one, in the same quest | 15 |
| Docs fixed in the same quest | commits made by the docs stage | 10 |
| Lines of code, commit counts, speed | never read | 0 |

**Levels and titles.** Level 2 costs 100 XP, and each level after costs 50 more than the one before: 100,
250, 450, 700, 1,000 in total. Titles follow the level: Apprentice (1 to 3), Journeyman (4 to 6),
Artisan (7 to 9), Master (10 to 14), Legend (15 and up). At about 200 XP a quest, that is Journeyman
after 3 quests and Legend after about 30. Level and title are computed from XP and never stored, so the
save file can't disagree with itself.

### The level-complete card (example values)

```text
🏁 LEVEL COMPLETE · ranger · 47 min
#12 add a dark-mode toggle
→ draft PR #31
✓ pick ✓ challenge ✓ plan ✓ build ✓ gate
✓ docs ✓ sync ✓ review ✓ turn-in
🧪 tests: 4 seen failing first
🔁 review: converged · 3 fixed · 1 written down
📐 diff: +142 −38 in 7 files
⭐ +200 XP · quest 100 · red first 40
⭐ converged 30 · small diff 20 · docs 10
📈 Lv 4 Journeyman · 520 / 700
📈 ▰▰▰▱▱▱▱▱▱▱ 180 to go
🏆 unlocked: 🟢 Red to Green
👉 /xp:stats shows this card again
```

One fact a line, each with its marker, nothing lined up with spaces and no rule across it, every line
within 48 columns: the desktop app squeezes runs of spaces, sets the card in a proportional font and wraps
it at its box's edge, so a card laid out in columns breaks there
([field-notes.md](field-notes.md#hooks-and-skills-as-the-game-will-use-them)). In a terminal it prints
under the reply. In the desktop app it folds into a notice you open, so `/xp:stats` opens with it, unfolded.

### Achievements: the first eight

| Badge | Achievement | Unlocked by |
|---|---|---|
| 🎮 | Press Start | Turning in your first quest |
| 🟢 | Red to Green | Ten tests seen failing before their fix |
| 🔍 | Bug Whisperer | Finishing a quest whose build went through `diagnose` |
| 🧹 | Clean Sweep | A review that converges after one `/code-review` call |
| 🙅 | Wise Refusal | Typing `agree` to a challenge that said no; saved work counts |
| 📜 | Bard | Docs kept true in five quests |
| 🛡️ | Saved by the Gate | A red gate caught before a push |
| 🧩 | Small Batch | Five turned-in quests in a row under 200 changed lines; a refusal doesn't break the row |

**Later, quality first (Level 3 ideas, not promises):** Clean Streak (five reviews in a row that
converge in their first round), Lighter Load (a quest that removes more lines than it adds, with the gate
green), Flake Hunter (a test that both failed and passed on the same code, fixed, then green ten runs in
a row), First Try (ten quests whose gate went green on its first run), Questline Complete (every slice
of a split issue turned in). Each is about the quality of the software being built, and each is
something a script can check.

### Later: the after-quest quiz (D25, Level 3)

Switch it on with `quiz: on`, and every quest ends with one question about the idea behind the change.
Three answers: pick one, and a wrong pick says why it's wrong, the right one why it's right. The topic
comes from the issue and the diff, pitched at your background. A dark-mode quest might ask why apps
offer it; a refactor might ask why one block of code with one purpose gets a function of its own, called
from every place that needs it. It is part of `learn` and is worth no XP at first: it is there to teach.

```text
QUIZ · #12 add a dark-mode toggle
Why do so many apps offer a dark mode?
  A  It makes the app load faster
  B  It cuts glare in low light, and dark pixels
     on OLED screens use less power
  C  Search engines rank dark pages higher
› A
✗ Not quite: colours don't change how fast anything loads.
› B
✓ Right: less glare at night, and an OLED pixel showing black is switched off.
```

### Later: the builders (D26, Level 4)

While a quest runs, the progress bar becomes a building site: small builders put up one floor per stage
cleared, a red gate sends one back down a floor, and turn-in tops it out. It needs a canvas that can
animate, so it arrives with the progress band at Level 4, once that band is shown to draw it. Until then
the status line's bar does the job.

### Borrowed from Duolingo, and what stays out

| In Duolingo | In xp | Why |
|---|---|---|
| The path: a map of steps you walk | taken: the quest map | You always see where you are and what comes next |
| XP | taken, for evidence only | Duolingo's XP has been criticised for paying more for easy review than for new learning; xp prices how a quest was done, never how much |
| Lesson-complete celebrations | taken: the level-complete card, later the builders | Finishing is the moment people remember |
| Daily and monthly quests | adapted: side quests | A small, optional next thing, drawn from your own repo |
| Badges | taken: achievements | Milestones across quests, quality first |
| Explanations after an answer | taken: the quiz | A reason for every answer, wrong or right |
| Daily streaks | left out | Its strongest habit loop, but it breeds streak anxiety and pays for showing up. xp's streaks count quality in a row and never punish a break |
| Leagues | left out | A leaderboard, and xp is local only |
| Hearts | left out | A red gate is a lesson, not a lost life: Saved by the Gate rewards catching one |
| Gems and the shop | left out | Nothing to buy; XP is the only score |

From a quick read of public write-ups on Duolingo's design and its critics, not from Duolingo itself.

### The status line

```text
🏹 ranger · Lv 4 · #12 add a dark-mode… · ▰▰▰▰▰▰▰▱▱ review · 520 XP
waits only at the push · #12 · 7/9 review
```

The first with flavour on: your class, your level, the quest and how far along the map it is, one block
per stage, and your XP. The second with flavour off: where the class waits, the issue and the stage. A
small script that setup offers to install where you have no status line yet; it reads a few small files
and never runs git. A hook keeps it in xp's data folder, which survives an update (D43). Claude Code's
status line is a stable feature, so this comes before the early-access progress band. It shows in a
terminal, under the input box; the desktop app shows no status line, so there `/xp:stats` is the way to see
where you stand.

### The save file

A readable JSON file on your machine, `xp/save.json` in your Claude configuration folder (`~/.claude`,
unless `CLAUDE_CONFIG_DIR` names another). No telemetry, no server, no leaderboard. Each quest also keeps
its evidence, so an achievement added later can read old quests (D41).

```json
{
  "version": 1,
  "xp": 520,
  "achievements": {
    "press-start": "2026-11-02",
    "red-to-green": "2026-11-06"
  },
  "quests": [
    { "quest": "github:you/demo#12", "ended": "turned-in", "xp": 200, "date": "2026-11-06" }
  ]
}
```

## How it gets built

Engine before skin (D15): first every skill, working in plain words; then the game, setup and
installing; then the public. Each level is a milestone, and the repo went public once Level 2 was built
(D14). Clearing Level 1 made xp 0.1.0, and clearing Level 2 makes it 1.0.0, the release with the
game (D38).

| Level | Delivers | Clear condition |
|---|---|---|
| **0 · Character creation** (private) | The repo `swinoy/xp`, both manifests, the MIT licence, git set to a GitHub noreply address before the first commit, the marketplace named `swinoy` (D30); CI with both validations, the version-bump check and the scrub; the repo's own `CLAUDE.md`; these docs; a sandbox repo, `swinoy/xp-demo`, with a handful of real issues | An empty plugin loads from the working tree and passes both validations, and CI is green |
| **1 · The forge** (private) | The facts reader, with five facts (D31), and a facts template filled in by hand; fourteen skills in plain words (the run's nine, the four disciplines and the menu), each within its budget (D36); the guards, shipped as plugin hooks (D35): destructive commands denied, and every push, pull request merge and edit to a protected path asked about first; evals that run in WSL on the author's laptop (D33); a weekly drift check on the two skills copied from mattpocock/skills | Every skill passes its eval, and `quest` takes a sandbox issue to a draft pull request in plain words |
| **2 · First dungeon** (public) | The game: flavour, classes, XP from evidence, levels and titles, eight achievements, the status line, `stats` and `side-quest`; setup and the zero-config promise; installing and updating, with minimum Claude Code and Node versions; `tutorial` on your own private copy of the demo repo; the going-public check, then the flip | One issue on the demo repo becomes a draft pull request, recorded as the README's GIF, and a stranger installs xp and finishes the tutorial unaided |
| **3 · Open world** | Party sizes, proposed by setup, with the `review` fact (D31); the commit guards; team rules (a repo can require review settings, so a guild can refuse scout); more achievements; the after-quest quiz; reviewer comments on a draft pull request taken as findings, each checked against the code (D27); a bug report on xp itself, with the versions and the quest's record | A stranger's GitHub repo works on the first try, and a team's guild repo holds its review rules for everyone on it |
| **4 · Raid** | `quests`: several issues at once; the progress band, with builders putting up each quest's building (D26); first, a read of the built-in `/batch` | An evening's queue runs unattended and ends as draft pull requests |
