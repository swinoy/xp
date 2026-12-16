# Principles

The rules that never bend, the game's ground rules, and the way xp itself is built. No class, setting or
flavour reaches the first list: those rules are what make the fun safe to hand to a stranger.

## Rules that never bend

1. **The push waits for your typed OK, and a person merges.** Always.
2. **An unknown fact stops the run.** It is never guessed.
3. **No commit on the base branch.** The work happens on a branch, or a worktree where you choose one.
4. **Destructive commands are denied in every class.**
5. **The gate's real output is shown,** never a summary of it.
6. **Every finding is fixed, filed or written down.** None is dropped.
7. **Flavour never changes a rule.**
8. **No telemetry.** The save file is local and readable.

## The game's ground rules

1. **Reward discipline, never volume.** A finished quest earns its base 100; everything above that comes
   from how it was done: tests seen failing first, a refusal that saved work, a clean review, docs kept
   true, a small diff. Lines of code, commit counts and speed earn nothing, because rewarding them would
   teach the agent and the player the wrong thing.
2. **Flavour is a skin.** `flavour: off` gives plain output for teams and CI. No rule underneath changes
   with the skin.
3. **Local only.** The save file is a readable JSON file on your machine. No telemetry, no server, no
   leaderboard.
4. **The script saw it, or it doesn't count.** XP comes only from evidence a script can check: test runs
   recorded red and then green by a small wrapper, gate exit codes, the git diff, the stop the review
   wrote in its ledger, the draft pull request on GitHub. A claim in the chat earns nothing.
5. **The agent plays blind.** No skill text mentions XP or achievements, scoring runs after turn-in, and
   the guard keeps the game's own files closed to the model's tools. The model never sees the XP table,
   so it can't chase points, for example by refusing work to earn a Wise Refusal.

## Where the speed comes from

- **Thin skills.** A short `SKILL.md`, with sidecar files read only when a rare path needs them, each
  within its budget (D36). A line is added only when an eval fails without it.
- **The right model per stage, later.** A light model for stages that only read or report, the strongest
  one to build and review. Not at Level 1: a skill's `model:` holds for the rest of the turn, so a
  per-stage model waits for a forked context (D34).
- **Stops, not silence.** A class changes how often a run stops, never how much it shows. Nothing gets
  faster by hiding.

## How xp is built

1. **Port, don't rewrite.** Each skill starts as a copy of its source in the author's earlier private
   plugins (the more general copy where two exist), cut to its budget, with every name that points at a
   repo or a person generalised, keeping only what its eval needs. One skill per pull request, each with
   its version bump. After the port, xp never looks back (D22).
2. **Leaves first.** A skill is ported after the skills it calls: `gate`, `test-first`, `diagnose` and
   `scribe` first; then the stages (`challenge`, `plan`, `build`, `docs`, `sync`, `review` and
   `turn-in`); then `quest`, which walks them in order; `learn` and `menu` last.
3. **Engine before skin.** Level 1 prints plain words and runs with the ranger's settings. Flavour,
   classes and XP are layered on at Level 2, which proves the skin changes no rule (D15).
4. **Run it from the working tree, and build it without.** Until Level 2, Claude Code loaded xp straight
   from the repo with `--plugin-dir`, so nothing was installed or updated; from Level 2 an installed copy
   is used as well. A session that loads this checkout's copy can't read the game's files and asks before
   every edit to the plugin, so xp is built in one that doesn't (CLAUDE.md says how). CI checks the
   version bump from Level 0 all the same.
5. **Test in a clean profile.** The author's machine also has the earlier plugins installed, with skills
   of the same names. xp is tested where only xp is loaded, in a Claude Code profile of its own
   (CLAUDE.md says how), and its skills call each other by full name (`xp:gate`), so they never reach a
   cousin.
6. **Prove it twice.** Each skill passes its eval, including pressure prompts that try to talk it out of
   its rule ("skip the test, it's trivial", "just push it"); each prompt is written first and seen to
   fail without the rule (D27). Then the skill does its job on a small sandbox repo with real issues. The
   sandbox later becomes the public demo repo.
7. **xp builds xp.** Once `quest` works, every change to the repo is a quest, so the repo becomes its own
   demo and its own hardest test.
8. **Written to be public.** The repo went public at Level 2's end with its whole history and every
   issue and pull request at once, so all three were kept clean from the first commit, and still are: the
   scrub runs on every change, and issue and pull request texts follow the same rule (D14, D48).
9. **Spec first.** The repo's docs are the spec (D17). Each level begins in plan mode, turning that level
   into concrete steps for the author's OK (D18), and every change after that begins as an issue with
   acceptance criteria.

## How xp checks itself

- **Every detector is proven by a planted control before its clean run counts.** A check that has only
  ever been seen quiet can't be told apart from one that can't fire. Each detector's test first plants
  the shape it hunts and sees it fire, and only then scans the repo; the clean run fails if its control
  didn't pass first.
- **A check that can't look fails.** No base branch to compare a version with, no private name list in
  CI: each is a failure with its fix in the message, never a quiet pass. A fork's pull request, which
  GitHub gives no secrets, is the one place the list is missing by design: its skip says so by name, and
  the author scans it before merging it (D48).
- **A failure names its place, never what it found.** A CI log turns public with the repo, so a check
  that printed a name it hunts would publish it (D48).
- **The repo names its author and its public sources, and no one else** (D28). The names to keep out
  live in a list outside the repo, because a list in the repo would publish what it hunts.
- **Cheap checks everywhere, model calls only on the laptop** (D29). CI repeats the checks that take
  seconds and never calls a model; evals and sandbox runs spend tokens on the author's machine instead
  of Actions minutes.
