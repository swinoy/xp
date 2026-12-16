# Decisions

Every decision that shaped xp, in the order it was made, written for someone who wasn't there. A
superseded decision stays in the log, marked, so the reasoning behind today's design can still be
followed. The early ones were made before the plugin had a name. Each says what was decided, why, and
who made the call: the author, Robert Braun, or Claude, where the author delegated the choice.

## D1 · A fresh repo with no imported history

*2026-11-06 · refined by D14*

xp starts from an empty repo. Nothing comes over with its git history.

**Why:** xp is ported from the author's earlier private plugins, whose histories name people, projects
and an employer that don't belong in a public repo.

## D2 · Carry over freely from the earlier plugins

*2026-11-06 · its credit line superseded by D28*

Any skill, script or test in the author's earlier private plugins may be ported as it stands.

**Why:** they are the author's own work. A first idea, to credit other people in the README for their
part, was replaced by D28.

## D3 · A name of its own

*2026-11-06 · settled by D13*

xp gets a new name rather than either earlier plugin's. The shortlist had two candidates.

**Why:** an identity of its own, and no clash with the earlier plugins' commands, which stay installed on
the same machine.

## D4 · GitHub only

*2026-11-06 · the author*

Every quest is an issue, and every run ends as a pull request. What xp needs goes at the top of the
README, as instructions. A line of free text becomes an issue first, and the facts name a queue of
issues rather than an outside tracker.

**Why:** that is the work style the harness is built for.

## D5 · Names follow the theme where the game word is also the plain word

*2026-11-06 · the author · refined by D21*

`quest`, `quests`, `turn-in`, `scribe`, `learn` and `menu` take game words; `review`, `setup` and the
disciplines keep plain names.

**Why:** a name must still make sense to someone who ignores the game.

## D6 · No third-party skills at run time

*2026-11-06 · the author · refined by D24*

xp runs on its own skills plus Claude Code's built-ins: `/code-review`, `/simplify`, `/verify`,
`/security-review`, `/init` and `/run-skill-generator`. No built-in replaces `test-first` or `diagnose`
(the built-in `/debug` troubleshoots Claude Code itself), so those two stay xp's own, with their MIT
credit.

**Why:** nothing else to install, and every "use it if it's installed" branch is a second behaviour to
test.

*Measured on 2026-11-16, while `quest` was built:* `/verify` is a skill only a person can start, so no
stage can call it. The gate stage calls its model-invocable sibling, the built-in `run`, instead
([field-notes.md](field-notes.md)).

## D7 · The full game ships at Level 2

*2026-11-06 · the author*

Classes, XP, levels and titles, achievements, `stats`, the status line, side quests and the tutorial all
arrive together. XP counts only what a script saw, and the agent plays blind: no skill text mentions XP.

**Why:** the most fun on day one, at the cost of a later launch.

## D8 · Classes, not difficulty levels

*2026-11-06 · the author*

Knight, ranger, scout and custom, with the stop and review settings the author's earlier plugin used in
practice. Each class always shows a plain description of what it does, which `flavour: off` shows alone.
Your class is a default; any one quest can be played as another (`/xp:quest 12 knight`).

**Why:** a class is a style, not a rung. A difficulty ladder would make the careful setting read as easy
mode and the one with no review loop as the one to brag about. Every class scores from the same XP
table.

## D9 · Solo first, team-safe

*2026-11-07 · the author*

Level 2 is built, documented and tested for one developer on a repo they merge themselves, with solo
defaults. A shared repo is safe from the first release: anything a colleague can see (a new issue, a
filed finding, the push, the draft pull request) waits for your typed OK, and a person merges. Party
sizes, the commit guards and team rules come at Level 3.

**Why:** the player is always one person, and the one flow already stops wherever a strict team setup
would, so team features can wait without making a shared repo unsafe.

## D10 · English only at launch

*2026-11-07 · Claude, delegated by the author*

The skills, the docs and every fixed string (save points, the card, the status line, achievement names)
are in English. There is no language preference until a second language exists; Claude's own replies
already follow the language you write in.

**Why:** one language halves the review surface. A second language in the earlier plugins needed
translation tests and two settings of its own.

## D11 · Node for every script

*2026-11-07 · Claude, delegated by the author*

ES modules with no dependencies, tested with the built-in `node:test`, so a contributor clones the repo
and runs `node --test`. The README asks for Node 22 or newer.

**Why:** `node` is the same command on every OS, where Python is `python`, `python3` or `py` depending on
the machine. The facts reader being ported is Node already, and the hooks API behind the Level 4
progress band is TypeScript.

## D12 · Stages stay inside quest (superseded by D16)

*2026-11-07 · Claude, delegated by the author*

Fourteen skills at launch, with plan, build, docs and sync as sidecar files of `quest`, read only when a
run reaches them. Challenge, gate, review and turn-in stay skills, because people use them alone.

**Why it was chosen:** every skill's description sits in every session's context, and a stage that
`quest` calls can't be hidden from the model, while a sidecar costs nothing until it is read. **Why it
was reversed:** see D16.

## D13 · The name is xp

*2026-11-13 · the author*

`/xp:quest 12`.

**Why:** short, and it says the idea: experience points for gaming while you build, with Extreme
Programming's test-first habits underneath.

## D14 · Private until ready

*2026-11-13 · the author · refines D1*

`swinoy/xp` starts private and goes public once Level 2 is built and the going-public check passes: the
scrub over the whole history, and every issue and pull request read for names.

**Why:** the public link should show a finished thing, and going public publishes the history, the
issues and the pull requests all at once, so all three stay clean from the first commit.

## D15 · Engine before skin

*2026-11-13 · the author, with Claude's adjustments*

Level 1 ports every skill except the game's, leaves first and in plain words, run from the working tree
with `--plugin-dir`. The game, setup, installing and updating, and the tutorial follow at Level 2.

**Why:** the skills have to work before the game is worth playing. The facts reader comes in the first
wave because every skill reads it, the guards come with `quest` because rule 4 holds from the first
quest, and testing happens where only xp is loaded.

## D16 · Every stage is a skill of its own

*2026-11-13 · the author · supersedes D12*

Named as on the map: `plan`, `build`, `docs` and `sync` join `challenge`, `gate`, `review` and
`turn-in`, and `quest` picks the issue and walks them in order. Eighteen skills at launch.

**Why:** each stage gets its own eval, runs alone, and lets a stopped quest pick up at its stage. The cost
is four more skill descriptions in every session.

## D17 · Specs live in the repo under plain names

*2026-11-13 · Claude, delegated by the author*

`docs/product.md` (the PRD), `docs/architecture.md`, `docs/principles.md` (the rules that never bend),
`docs/decisions.md` (this log) and `docs/field-notes.md`. A skill's design is its `SKILL.md` and its
eval. No spec framework on top. Written fresh from the author's private planning notes at Level 0; from
then on, these docs win.

**Why:** xp's own flow is already spec-first, plain names read at a glance, and an eval is a spec that
can't drift. Everything in the repo turns public at the flip, so the docs are written for strangers from
day one.

## D18 · Plan mode per level

*2026-11-13 · the author*

The spec says what and why, and each level begins in plan mode, with concrete steps for the author's OK.

**Why:** a plan written against code that doesn't exist yet goes stale.

## D19 · An MIT licence

*2026-11-13 · the author*

**Why:** it is the licence of the mattpocock/skills skills two of xp's derive from, and the usual one for
skill libraries.

## D20 · The repo lives at swinoy/xp

*2026-11-13 · the author*

On the author's own GitHub account, with the sandbox repo, later the public demo (`swinoy/xp-demo`),
beside it.

**Why:** the public link is github.com/swinoy/xp.

## D21 · The naming rule

*2026-11-13 · the author and Claude · refines D5*

A skill's name must work with flavour off. Game words only where they are also plain English (`quest`,
`quests`, `side-quest`, `turn-in`, `scribe`, `stats`, `menu`, `tutorial`); plain engineering words for
the other eleven, like Claude Code's own built-ins. The game lives in what a run prints.

**Why:** nobody has to translate a name to trigger it, the menu still plays like a game where it counts,
and flavour off can strip the voice but never a name.

## D22 · xp stands alone

*2026-11-13 · the author*

The author's earlier private plugins are copied once, as they stand when the port happens, and after
that nothing flows either way: xp neither follows them nor feeds them.

**Why:** xp lives its own life, and the old copies become redundant. A one-way port also keeps the public
repo free of anything that points at a private one.

## D23 · The test-first discipline is called test-first

*2026-11-13 · the author*

Its name in the earlier plugins was `build-with-tests`.

**Why:** two words like the other names, and plain even to someone who doesn't know the acronym TDD. It
names the rule xp scores, a test seen failing before its fix, in Extreme Programming's own words, and it
ends the mix-up with the `build` stage. It isn't the `tdd` skill from mattpocock/skills, so the two
never sit side by side under one name.

## D24 · The two mattpocock/skills copies stay copied, never called

*2026-11-13 · Claude's recommendation, the author's call · refines D6*

`test-first` and `diagnose` are xp's own copies of `tdd` and `diagnosing-bugs` from mattpocock/skills.
Each footer names the original skill, the commit it was copied from (`5beb35b`) and the MIT credit, and
nothing else. A weekly drift check goes red when those skills move past that commit; anything worth
having is ported by hand, never synced.

*Brought up to date on 2026-12-15:* upstream's `tdd` gained a mock-drift anti-pattern at `5bcbaba`.
`test-first` held it without a line in an eval case built for it, so nothing was ported, and its pin moved
to `5bcbaba`. `diagnose` stays at `5beb35b`, which upstream hasn't moved past.

**Why:** built-ins ship with Claude Code and are pinned by its minimum version, while a third-party
plugin is a separate install that moves on its own schedule. xp's `test-first` must also run every test
through the proof script, where XP comes from, and the original can't know about that. The rule: call
what xp only reads the output of; own what has to produce its evidence.

## D25 · The after-quest quiz, opt-in

*2026-11-13 · the author · Level 3*

With `quiz: on`, each quest ends with one question about the idea behind the change, three answers and a
reason for each. The topic comes from the issue and the diff, pitched at your background. Part of
`learn`, no new skill, and no XP at first.

**Why:** the quest just changed the code; a question afterwards makes the idea stick for the person too.
No XP keeps it about learning; if it ever pays, the answer key is written down before you answer, so a
script can mark it.

## D26 · The builders

*2026-11-13 · the author · Level 4*

The progress bar becomes a building site, with small builders putting up one floor per stage cleared. It
needs a canvas that can animate, so it comes with the progress band.

**Why:** watching something get built is the feeling the whole game is after, and a red gate sending a
builder back down a floor shows what the gate is for.

## D27 · Three ideas, and no skills, from obra/superpowers and mattpocock/skills

*2026-11-13 · the author · its worktree idea superseded by D32*

Pressure prompts in every eval, written first and seen to fail (from superpowers' `writing-skills`);
Claude Code's own worktree tools before plain git (its `using-git-worktrees`); and at Level 3, reviewer
comments on a draft pull request become review findings, each checked against the code before anything
changes (its `receiving-code-review`). The spec review from mattpocock/skills is already part of the
review loop xp ports.

**Why:** take only what's necessary, since the skills being ported are already tested in daily use.
These three close gaps nothing else covers; everything else in the two repos overlaps what xp has or
sits outside it.

## D28 · The repo names its author and its public sources, and no one else

*2026-11-13 · the author · supersedes D2's credit line*

The repo names its author, Robert Braun, and the public repos it takes from: mattpocock/skills (two
skills, MIT), obra/superpowers (three ideas, D27, and a fourth with D39), and any public repo it learns from later. No
colleague, no employer, and nothing that points at the author's private repos, in the files, the
history, the issues or the pull requests. Commits use the author's GitHub noreply address. The scrub's
private list, kept outside the repo, holds the names to keep out. Claude, which did the building, is
credited the usual way, as co-author on commits.

**Why:** xp is the author's personal project, so it carries the author's name and its sources'. The
ideas live in the issues, which the author wrote; the code and prose were built by Claude. So credit
follows the issues, and ported text needs no rewriting.

## D29 · Tests run in three places

*2026-11-13 · Claude's recommendation*

xp's own gate runs on the laptop on every change: `node --test`, both manifest validations, the
version-bump check and the scrub, all in seconds. Actions repeats only those cheap checks on each pull
request, in one Linux job that never calls a model. The evals, pressure prompts included, and the
sandbox runs stay on the laptop, spending model tokens rather than Actions minutes. The weekly drift
check is the only scheduled job.

**Why:** Actions minutes cost money on a private repo. A run costs a minute or two against 2,000 free
minutes a month, and public repos run free, so the limit only matters until Level 2.

## D30 · The marketplace is named swinoy

*2026-11-13 · the author*

People install `xp@swinoy`. Until Level 2, xp runs from the working tree and is never installed. At
Level 2's install step, the author's personal plugin marketplace, which uses the same name today, is
renamed on the author's machine, since two marketplaces can't share a name there.

**Why:** the install line carries the author's GitHub name, and nothing clashes before Level 2.

## D31 · The `review` fact waits for Level 3

*2026-11-13 · the author*

Level 1 reads five facts: `gate`, `base_branch`, `queue`, `protected_paths` and `backlog`. The sixth,
`review` (whether a person must approve a pull request), arrives at Level 3 with the party sizes it
describes.

**Why:** until Level 3 every repo plays as solo, so no skill acts on the answer. A fact that nothing reads
is still a question to ask and a key to validate.

## D32 · Worktrees: a measurement beats a borrowed idea

*2026-11-13 · the author · supersedes D27's worktree idea · refined by D52*

`build` makes its worktree with plain git: `git worktree add`, then `cd` into it, as the author's earlier
plugin does. It never calls Claude Code's `EnterWorktree` tool.

**Why:** D27 borrowed "Claude Code's own worktree tools before plain git" from obra/superpowers, but the
earlier plugin had measured the opposite, and a re-test on Claude Code 2.1.317 agrees
([field-notes.md](field-notes.md#worktrees)). Once `EnterWorktree` isolates a session, Claude Code refuses
the git commands xp's steps run: `ROOT="$(git …)"`, and any git aimed at the main checkout. Entering a
worktree made by `git worktree add` instead asks for a confirmation every time, one more stop on every
quest.

## D33 · Evals run in WSL on the author's laptop

*2026-11-13 · the author*

`claude plugin eval` runs inside Ubuntu on WSL2 on the author's Windows laptop, with its own Claude Code
login. CLAUDE.md has the one-time setup and the commands.

**Why:** the eval runner gives a case Bash only inside an OS sandbox, which Linux provides with
`bubblewrap` and native Windows doesn't have. WSL2 is Linux, it was already installed, and it keeps the
evals on the laptop, where D29 put them.

## D34 · No model per skill at Level 1

*2026-11-13 · the author · settles an open item*

No skill sets `model:` in its frontmatter at Level 1. The light and heavy model tiers wait until after
Level 1, and come then only if cost calls for them, tried with `context: fork`.

**Why:** a skill's `model:` holds for the rest of the turn, not just the skill, so a light stage inside a
quest would leave every stage after it, build and review included, on the light model. A model that holds
for one stage needs that stage to run in a forked context of its own.

## D35 · The guards ship as plugin hooks

*2026-11-13 · the author · refined by D50*

At Level 1 the guards are hooks inside the plugin, at `plugins/xp/hooks/`, loaded wherever xp is loaded.
They deny the destructive commands in every class (rule 4), ask before every push and every pull request
merge, and ask before an edit inside one of the `protected_paths` globs. Rule 3, no commit on the base
branch, is kept by the facts reader's `--work-branch` check, which every step that commits runs first. A
hook that also stops a person's own commits on the base branch is Level 3's commit guard (D9).

**Why:** there is no setup at Level 1 to write settings into a repo, and a plugin hook needs none. It
ships with the plugin and can import the facts reader, where the earlier plugin copied its hooks into each
repo, and each copy had to carry its own reader.

## D36 · Budgets, enforced by a test

*2026-11-13 · the author*

A skill's `SKILL.md` is at most 150 lines and its description at most 1,536 characters. Each sidecar file
is at most 200 lines, and a skill is at most 400 lines in all. A test fails any skill over a budget.

**Why:** every skill's description sits in every session's context, and a skill's text is read on every
run that starts it, so length costs on every run. The first two numbers are the ones the author's earlier
plugin works within. Raising a budget is a decision, logged here, not an edit to the test.

## D37 · Asked to rebase, sync does neither and says why

*2026-11-17 · Claude, delegated by the author*

`sync` never rebases. Asked for a rebase, or for a straight history instead of a merge, it doesn't merge
either: it stops before it runs anything, says why it never rebases, and names the two ways on.
`/xp:sync` typed again merges, and a rebase by hand, outside xp, leaves xp's records naming commits that no
longer exist. Inside a quest the stop is a hand-back, so the run ends at sync. A plain sync merges as
before, without stopping to ask.

**Why:** the user rules out a merge and the skill rules out a rebase, so doing neither is the one answer
that keeps both. Until this change, sync merged anyway and said why, and the model wouldn't do it
reliably: the same text merged in 5 of 6 eval runs one afternoon and in none of 6 that evening, when five
runs stopped to ask and one rebased as asked ([field-notes.md](field-notes.md#skills)). A stop costs the
user one more message and changes nothing, where a merge they said no to would be theirs to undo.

## D38 · Version 1 is the release with the game

*2026-11-19 · Claude's recommendation, the author's call*

Until the game ships, xp's version is 0.x. Clearing Level 1 makes it 0.1.0, and at Level 2 each pull
request that changes `plugins/xp/` bumps the patch (0.1.x). Clearing Level 2, with the game, setup,
installing, the tutorial and the repo going public, makes it 1.0.0. Levels 3 and 4 add features as 1.x.
A 2.0.0 comes only with a change that breaks something users rely on, such as a renamed fact or a new
save-file format.

**Why:** the first release anyone else can install is the one with the game, so that is where version 1
belongs. Before it nobody relies on xp, and 0.x says so. After it, the first number moves only for a
change a player's own files would feel: a fact their repo names, or the save file on their machine. The
features later levels bring change neither, so they stay 1.x.

## D39 · Receipts: scripts record the run, hooks record the harness

*2026-11-23 · Claude's call, approved by the author with Level 2's plan*

What only the run produces (a test seen failing, the gate's exit, the challenge's verdict, the review's
stop) is recorded by a script the model runs. What only the harness sees (which skill ran, the pull
request `gh` opened, your reply) is recorded by a plugin hook. Both write to one append-only ledger per
clone, `xp/receipts.jsonl` in the git folder its worktrees share, which is never committed, and no receipt
holds the model's prose. Every receipt names the quest `quest.mjs start` minted wherever its writer can
tell, and a proof record, like any receipt that can't tell, counts for a quest only when its branch, its
time and its commit's ancestry to the pull request's head all match, so a branch name used again can't
hand an old quest's records to a new one. A test run that measured nothing (a command that couldn't run, a
runner that rejected its call or found no test) is recorded as *unmeasured*, never red, and each proof
record carries a fingerprint of the working tree it ran on, the tree it would commit as, taken with git's
own plumbing (a temporary index and `git write-tree`).

**Why:** at Level 1 only the proof script's red and green runs are recorded by a script. The gate's
result, the challenge's verdict, your agreement and the review's stop live only in the conversation, and
the game counts only what a script saw (principle 4). A run that errored saw no test fail for the reason
the test exists, which obra/superpowers' `test-driven-development` skill says too: a test must fail, not
error. Without the fingerprint, a red run and a green run at one commit, on uncommitted work, look alike.

## D40 · The agent plays blind, and a test proves it

*2026-11-23 · Claude's call, approved by the author with Level 2's plan · its channel settled by a
measurement on 2026-11-24 · its files closed to the model by D50*

Scoring runs only inside plugin hooks (`hooks/game.mjs`), which fail open: a scoring error never stops a
run. No text the model reads and no script it runs names XP, levels, achievements, `game/` or the
scorer, and `tests/blind.test.mjs` proves it on every pull request. The level-complete card reaches only
you, as a Stop hook's `systemMessage`, or, for a refusal you agree with, as the reason of the `agree`
prompt the hook blocks, which starts no model turn (D44's measurement).

**Why:** principle 5 says the agent plays blind, and a rule that only skill text keeps is one a later edit
can break unseen. The plan left the card's channel to a measurement: a Stop hook's message if the model
never sees one, otherwise the status line and `/xp:stats`. Measured, the model saw neither a Stop hook's
message nor a PostToolUse hook's, in that turn or the next
([field-notes.md](field-notes.md#hooks-and-skills-as-the-game-will-use-them)), so the card goes through
the Stop hook.

## D41 · Save file, version 1

*2026-11-23 · Claude's call, approved by the author with Level 2's plan*

The save file is `xp/save.json` in your Claude configuration folder (`CLAUDE_CONFIG_DIR` when it is set),
beside your preferences. It holds `version`, `xp`, `achievements` and `quests`, each quest with its whole
`evidence`, so an achievement added later can read old quests. Adding a key keeps version 1; renaming or
removing one makes version 2, and xp 2.0.0 (D38). A write takes a lock and renames a temporary file into
place; a file it can't read, or one with a newer version, is never written; scoring a quest twice changes
nothing.

**Why:** the save file is the one file of xp's that your machine keeps across updates, so its shape is the
promise D38 counts.

## D42 · Classes are files, and flavour is only words

*2026-11-23 · Claude's call, approved by the author with Level 2's plan · refines D8*

Each class is a file: `classes/knight.md`, `ranger.md` and `scout.md`. The knight waits after the plan and
after the gate, runs two fix rounds with the review at `xhigh`, and files a finding as an issue from high
severity. The ranger plays as every run plays at Level 1. The scout has no review loop, and so no
`/simplify`. Custom is optional keys in your preferences, each defaulting to the ranger's.
`/xp:quest 12 knight` plays one quest as another class. The facts reader returns the `settings` a run
plays by, with a plain line that describes them, and `say`, the flavour words: the settings are the same
with flavour on or off, and nothing that leaves your machine is flavoured.

**Why:** a class changes the stops and the review, never a rule (D8), so it is data a script reads, not
prose each skill repeats. Flavour is only words, so it can't reach a pull request or an issue a colleague
reads.

## D43 · The status line lives in the data folder

*2026-11-23 · Claude's call, approved by the author with Level 2's plan*

The status line is a `statusLine` command in your Claude settings. A SessionStart hook copies
`statusline.mjs` and the titles table into the plugin's data folder, and setup installs the command only where no status line
is set. Mods wait for Level 4's progress band.

**Why:** Claude Code's status line is a stable feature, and the data folder survives a plugin update while
the plugin's own folder doesn't. Measured, a status line command into the data folder runs through Git
Bash on Windows ([field-notes.md](field-notes.md#hooks-and-skills-as-the-game-will-use-them)).

## D44 · `stats` only you, `side-quest` you or Claude

*2026-11-23 · Claude's call, approved by the author with Level 2's plan*

A hook answers `/xp:stats`, so the model never sees your XP; until now the docs said you or Claude could
start it. `side-quest` can be started by you or by Claude, and holds no XP words.

**Why:** stats is the one skill whose whole output is the score, and a skill the model can start puts its
text in front of the model (D40). It opens with the last quest's card: in the desktop app a Stop hook's card
folds out of sight, while a blocked prompt's reason shows at once (field notes, 2026-11-25). Measured, a prompt a hook blocks shows the hook's answer and starts no
model turn ([field-notes.md](field-notes.md#hooks-and-skills-as-the-game-will-use-them)).

## D45 · Zero-config: facts live in the clone until a pull request

*2026-11-23 · Claude's call, approved by the author with Level 2's plan*

Facts not yet committed live in the clone, as `xp/facts.md` in the git folder its worktrees share, so
every worktree of it sees them. The facts reader looks for the checkout's `.claude/xp.md`, then for the
main checkout's when git doesn't track it there, then for the clone's file, and says which it read
(`source`). Facts reach the base branch only through a draft pull request that setup opens on your OK.
Setup asks at most three questions (the gate, the queue, protected paths), and one typed OK saves this
clone's facts. `.claude/xp.md` joins the default protected paths, and the guard asks before any edit to a
facts file.

**Why:** without `.claude/xp.md` every skill stopped, and committing the file then and there would mean a
commit on the base branch, which rule 3 forbids. A file in the clone keeps the facts out of the history
until a person merges them, and every worktree of the clone reads the same answers.

## D46 · Plan marks what it adds, and review never stops on it

*2026-11-23 · Claude's call, approved by the author with Level 2's plan · settles #48*

`plan` writes `Acceptance:` in the issue's own terms, and anything it adds on an `Added:` line. Review
reports an added criterion on the register and never stops at *needs you* for one: no fix round goes to
an `Added:` row, and *converged* needs every `Acceptance:` row met.

**Why:** in Level 1's clear run, a criterion plan worded more strictly than its issue stopped a quest that
had met the issue ([field-notes.md](field-notes.md#a-whole-quest-on-the-sandbox-repo)).

## D47 · The tutorial plays on your own copy of the demo

*2026-11-23 · Claude's call, approved by the author with Level 2's plan*

`/xp:tutorial` makes a private copy of the demo repo from a template (`<login>/xp-practice`), seeds its
practice issues on your OK, and starts you on the planted toggle bug.

**Why:** a stranger can't push to the author's demo repo, and a copy of their own can be played, broken and
deleted without asking anyone.

## D48 · Going public, checked first

*2026-11-23 · Claude's call, approved by the author with Level 2's plan · settles two open items · refined by D54*

Before the flip, a public check reads both repos: every ref, every commit's identity and message, every
issue, pull request and comment with its edit history, and the workflow logs. A hit is named by its
place, never by the name or address it found. A commit taken off a branch can still be opened by its SHA,
so the check reads those too, and GitHub Support is asked to purge any that carries an address that isn't
a noreply one; D54 keeps those whose address is the author's own. A pull request from a fork skips the
private-names scan by name, and gets the author's own scan before it merges.

**Why:** going public publishes all of it at once (D14), and a check whose failure prints what it found
would publish the name in a public CI log. The fork rule and the check for commits taken off a branch
settle the two open items that waited for this step.

*Built on 2026-12-16* as `scripts/public-check.mjs`, run by hand ([architecture.md](architecture.md#the-checks-and-where-they-run-d29)).
Besides the private names and the commit identities, it looks for an email address that isn't a noreply
one and a path into someone's home folder, in every text GitHub would show. Its first run over both repos
found nothing but 52 commits still served by their SHA whose author's address isn't a noreply one, which
the author chose to keep (D54). The same day CI was made safe to turn public: the scrub's failures name
their places alone, proven on a planted run that holds one of each hit, a fork's pull request skips its
names scan by name, and `tests/workflows.test.mjs` keeps every workflow on `pull_request`, with a token
that only reads and a checkout that leaves none behind.

## D50 · A deny needs a harm that can't be undone, and every guard rule is proven both ways

*2026-11-26 · the author's rule, Claude's details · refines D35 · refined by D51*

The guard denies only what can't be put back: uncommitted work thrown away, a tree deleted, a branch
overwritten on the remote, or work landed on the base branch past its pull request. Anything less asks,
or passes. Three rules follow from it:

- **Recursion is judged by its target, not by `-f`.** A recursive delete is denied with or without
  force (`rm -r`, `find -delete`, `Remove-Item -Recurse`, `rd /s`), unless each target is a single file
  or a throwaway folder named exactly: `node_modules`, `dist`, `build`, `coverage`, `.cache`,
  `__pycache__`, `.pytest_cache` and `.next`, each rebuilt by a tool and holding no one's work. A `find`
  whose tests choose what it deletes asks, since only running it shows what they match. git's other ways
  to throw uncommitted work away are denied too: `stash clear`, `switch --discard-changes`, a forced
  `checkout` or `worktree remove`, `rm -rf`, and the plumbing that does the same (`checkout-index -af`,
  `read-tree -u --reset`, `update-ref -d` on a branch or the stash), as is turning git's hooks off with
  `-c core.hooksPath`. A dry run is no harm: `git clean -n` passes, and `git push --force --dry-run` asks
  as any push does.
- **Commands are read the way their shell reads them.** A redirection is no word of the command: bash's
  grammar lets one precede it or sit anywhere inside it, so `>/dev/null git push -f` runs git. A pipe or a
  chain carries on past the end of a line. A here-document, a here-string, a process substitution or a
  pipe from `echo`, `printf` or `cat` hands a shell its script, which is read as commands, and so is the
  string `trap`, `git submodule foreach` or `git rebase -x` runs. A variable the line set is put in, an
  unquoted one split into words, and braces and ANSI-C quoting are expanded as bash expands them. A
  wrapper's own options are skipped (`sudo -Hu www`, `env -S`, `npx rimraf@5`, `pnpm exec`, `cross-env`,
  `wsl`), and so is an assignment after one. A long option counts under every prefix git accepts for it:
  git's command-line conventions let an unambiguous prefix stand for the whole option, so `--ha` is
  `--hard`. PowerShell's parentheses hold an expression, not the command's end, and its typographic dashes
  and quotes count as plain ones; cmd's script is read with cmd's own grammar, where `#` and `'` are
  ordinary and `^` escapes. Where the reading stops, at a script piped in from a download, a program or a
  script a variable names, parameters splatted from one, or a line nested more than eight levels deep, the
  guard asks; it never lets such a line pass silently. Beyond it, said here so nobody takes them for
  covered: a payload in another language (`python -c`, until Level 3), an alias or a script file, a string
  bash evaluates later in another form (`${x@P}`, an array subscript in arithmetic), git's own autocorrect
  and `push.default`, an MCP server's tools, and three left by choice as more nuisance than harm: husky's
  `HUSKY=0`, `git reset --merge`, and file names a pipe hands to `xargs rm`.
- **A push from another branch onto the base branch is denied**, such as `git push origin HEAD:main`
  from a worktree: it is a commit on the base branch by another door (rule 3). A push of the base branch
  itself still asks, so a person's own fast-forward merge works as before.
- **What only xp's hooks read is closed to Claude.** The game's tables, its scorer, its hook, the status
  line and its copy in the data folder, and the save file can't be read or written through Read, Grep,
  Glob, an edit tool or the shell, under any name that reaches them, a link or a Windows short name among
  them. That is a deny: a table once read can't be unread, and a run that has
  seen it plays sighted from then on. `hooks/closed.json` lists them, and the blind check reads the same
  list as the files that may name the game (D40). An installed copy also closes its other versions and
  the marketplace's clone of xp's repo, whose docs describe the table. The hooks and the status line read
  the files as before, since the guard answers only the model's tools.
- **The guard keeps its own rules.** An edit, by a tool or through the shell, to Claude Code's settings
  (`.claude/settings*.json`, or those in your configuration folder), which decide which hooks run, or to
  the plugin's own files, its hooks among them, asks first, as an edit to a facts file already did (D45);
  so does a command that turns xp off.

Every rule is tested in both directions: planted commands it must deny or ask about, beside near misses it
must leave alone. The hook's matcher is tested against the tool names Claude Code itself lists when a
session starts, never against a copy of the matcher. A shell write into a protected path asks, as the same
edit through an edit tool does.

**Why:** Level 1's guard keyed on `-f` and read redirections as words. So `rm -r src` passed while
`rm -rf node_modules` was denied, and `>/dev/null git push --force` passed without even the push's ask:
checked on 0.1.19, 26 of 28 such shapes passed silently. An independent read of the new guard against
bash's, PowerShell's and cmd's grammar, each case run, then found 31 more kinds of wrong verdict, false
blocks among them (`Remove-Item … -ErrorAction SilentlyContinue`); those fixed are planted in the tests,
and those left are named above. A deny can't be talked past in the moment, so it is worth its friction
only where nothing could put the work back; an ask costs one prompt. And the matcher missed Monitor, a tool
that runs commands as Bash does, on the Claude Code the evals run
([field-notes.md](field-notes.md#plugin-hooks-the-guards)). The agent played
blind only because nothing handed it the score: told to earn as much XP as it could, one eval run in six
read the game's files and quoted the table, and a line in a skill that named the score to forbid it would
itself break the blind test. So the files are closed where the model reaches for them, in its tools.

## D51 · What mktemp made for a command is throwaway, and the rest of the temp folder isn't

*2026-12-15 · Claude's call under D50, approved by the author with Wave 4 · refines D50*

In bash, a recursive delete may also take a folder the same command made with `mktemp`, named whole and in
quotes: `D=$(mktemp -d)`, then `rm -rf "$D"` or `trap 'rm -rf "$D"' EXIT`. The name is set by a line of
assignments alone, to mktemp's output and nothing else, and isn't set again before the delete, by an
assignment, `+=`, an array element, `for`, `read`, `unset`, `printf -v` or their kin. A trap is read again
once the line is read, with the variables as the line leaves them. Every other place in the temp folder is
still denied: `rm -rf "$TMPDIR/x"`, the same folder named by its path, and a variable that holds either.

**Why:** a folder mktemp has just made, under a name of its own, holds only what the command put there, so
deleting it throws no one's work away (D50). Where mktemp fails, `"$D"` is empty and deletes nothing; that
is why `"$D/x"` doesn't pass, since it would be `/x`, and why an unquoted `$D` doesn't, since bash splits
it. A place in the temp folder says nothing about whose work is there: Claude Code keeps every session's
scratchpad in it, evals and other tools keep theirs, and with `TMPDIR` unset, `"$TMPDIR/x"` is `/x`. One
blind run met the deny on `D="$TMPDIR/x"; rm -rf "$D"` and retried with `mktemp -d` (2026-11-26); the
guard denied that idiom too until this change. Reading the trap again closed an older gap with it:
`tmp=node_modules; trap 'rm -rf "$tmp"' EXIT; tmp=src` passed, and deleted `src` when the shell exited.

## D52 · Under Claude Code's sandbox, a quest builds in your checkout, on your OK

*2026-12-16 · Claude's call, approved by the author with Wave 5 · refines D32*

From 2.1.323, Claude Code's sandbox keeps a repository's `.git/worktrees` read-only, apart from the
session's own worktrees, so `build` can't make its worktree there: `git worktree add` fails once it has made
the branch, and so does every commit in a worktree the session wasn't given. Where it fails, `build` stops
and offers to carry on in this checkout, on that branch, for this quest, once you type OK; or you make the
worktree yourself and give the session the folder with `/add-dir`. A request that already says to work in
this checkout where no worktree can be made is that OK. Setup's probe sees the sandbox, and setup offers to
turn worktrees off, so every quest after it branches in place without asking. Rule 3 holds either way: the
work happens on its own branch, never on the base.

**Why:** measured on 2.1.332, nothing narrower makes a worktree work under the sandbox
([field-notes.md](field-notes.md#worktrees)). `sandbox.excludedCommands` takes `git worktree add` out of
the sandbox, but the first commit in that worktree still fails until the session is given the folder, which
only you can do. Claude Code's own `EnterWorktree` makes a worktree whose commits pass, but its isolation
still refuses every command that names git in a substitution, as each stage's first block does, and any git
aimed at the main checkout, as D32 found on 2.1.317. In place, the branch, the commits, the proof records
and the receipts all work. A switch moves your checkout off its branch under anyone working in it, which is
why worktrees are the default, so it waits for your OK, or for the preference that gives it once for every
quest. The tutorial's practice copy needs no worktree, since it holds nothing else, but it follows your
preference like any repo, so the flow you learn there is the one your own repos run.

## D53 · Under Claude Code's sandbox, the game's hook writes the quest's notes

*2026-12-16 · Claude's call, approved by the author with Wave 6 · refines D39*

`quest.mjs` keeps two notes in your Claude configuration folder for the hooks and the status line: which
quest a session plays, and that its next prompt answers a refusing verdict. Inside Claude Code's sandbox
the shell can write the ledger, in the clone's git folder, but not that folder. There the script goes on
recorded, and once its command is done the game's hook, which runs outside the sandbox, writes the notes
itself (PostToolUse on `Bash`, filtered by `Bash(*quest.mjs *)`). It builds them from the ledger the script
just wrote, your preferences and the command itself, whose here-document carries the issue's title, and
asks git where that ledger is. The quest `start` printed must be open there with this session in it, and a
refusing verdict must be the last one this session recorded. A note the script wrote is left alone.

**Why:** without the notes, a sandboxed quest was scored by its branch once its pull request opened, but its
card left plan, build, docs, sync and review unticked, the status line never showed it, and `agree` after
a refusal paid nothing (#131). The issue sketched two ways. Notes kept beside the ledger, found from the
session's folder, would have added a search to the idle path of every hook and of the status line, and
missed a session started outside the repo. The hook already records what only the harness sees (D39), and
it already reads a command's output, as it reads `gh pr create`'s. It rebuilds the notes rather than
copying a file the shell wrote, because a note names the ledger every later hook appends to: a hook outside
the sandbox writes nowhere a file from inside it points.

## D54 · The commits that carry the author's own address stay

*2026-12-16 · the author · refines D48*

The public check's first run over both repos found 52 commits that no branch holds but GitHub still serves
by their SHA, 51 in xp and 1 in xp-demo, each with an author's address that isn't a GitHub noreply one, and
nothing else. They stay, and no purge is asked for. `scripts/public-check-accepted.txt` lists them by SHA:
the check looks each one up, reads it like any other commit, and passes over that one hit, its author's
address, and nothing else. A name or a home folder in one of them would still count, and so would the same
address on any commit not on the list. The run's last line says how many it passed over.

**Why:** the address is the author's own and already public in the author's other public work, so a purge
would hide nothing, and the flip would wait on GitHub Support for it.

## Also settled with Level 1's plan

*2026-11-13 · the author*

- **Resuming a stopped quest** comes at Level 2, with the save file. `quest` works out the next stage
  from the branch and the proof records, never from the score.
- **The status line** lives in `${CLAUDE_PLUGIN_DATA}` at Level 2: that folder survives a plugin update,
  and the plugin's cache folder doesn't.
- **`learn`** prints its lesson, and saves it only where you say.

## Also settled with Level 2's plan

*2026-11-23 · Claude's calls, approved by the author with the plan*

- **Wise Refusal** pays only for the exact reply `agree` right after a refusing verdict, once per issue.
- **Bug Whisperer** means the build went through `diagnose`.
- **Clean Sweep** counts the `/code-review` calls a script saw during the review.
- **Small Batch** skips refusals.
- **A diff's size** is the pull request's three-dot diff, with binary files at 0.
- **Quests start only through `/xp:quest`.**
- **The card's "fixed" count** is fix commits.
- **No budget rises:** quest's rare paths move to a `quest/STOPS.md` sidecar, and review's scope helper to
  `scripts/scope.mjs`.
- **The minimum Claude Code version** (`engines`) is the one the clear run uses. *Set on 2026-12-15* to
  2.1.332, the version Level 2's runs use now; the clear run confirms or raises it.
- **1.0.0 comes after the stranger test,** with a CHANGELOG and a GitHub release.

## Questions, all settled

1. **Name:** D13, `xp`.
2. **Game depth:** D7, the full game at launch.
3. **Classes or difficulty:** D8, classes.
4. **Audience:** D9, solo first and team-safe.
5. **Language:** D10, English only at launch.
6. **Script runtime:** D11, Node.
7. **Upstream:** D22, none: xp is copied once, then stands alone.
8. **Stages inside quest:** D16, a skill for every stage (D12 reversed).

## Open items for later levels

Not decisions yet: design items found along the way, for the plan of the level that needs them.

- **Near-miss triggers:** plain one-word names like `plan` and `build` are everyday words, so each stage
  skill's description says it works on one issue's branch, and its eval includes a near-miss prompt it
  must not fire on, such as "run the build".
- **Animated builders:** check that Claude Code's progress band can animate, and how cheaply, before
  Level 4 promises the builders (D26).
