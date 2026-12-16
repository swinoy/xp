# xp

**Built, and nearly at 1.0.** Level 1 cleared on 2026-11-19, and Level 2 is built: the game, setup,
installing and the tutorial, with the repo public. It clears, and xp becomes 1.0.0, with a first quest
recorded for this page and a stranger who installs xp and finishes the tutorial unaided. Eighteen skills
ship under [Skills](#skills): Level 1's fourteen, and Level 2's `setup`, `stats`, `side-quest` and
`tutorial`, on top of the facts reader, the guards and the game.

xp is a Claude Code plugin that turns a GitHub issue into a draft pull request, played as a game. One
quest is one issue. A run challenges the issue, plans it, builds it test-first, runs the project's own
gate, fixes the docs the change made false, merges the base, reviews its own diff in capped rounds, and
turns in a draft pull request once you type OK. A person always merges.

The game sits on top of that. Your class decides how often a run stops for you. Experience points come
only from evidence a script saw: a test seen failing before its fix, a review that converged, a small
diff. On top of the points come levels, titles and achievements. The agent plays blind: no skill text
mentions XP, and the guard keeps the score's own files closed to it, so nothing in a run can chase points.

## What it needs

- **A GitHub repository with issues switched on.** A quest starts from an issue and ends in a draft pull
  request.
- **The GitHub CLI, `gh`, signed in** (`gh auth login`) as an account that can push to the repository.
- **git, in a clone whose `origin` is on GitHub, with its default branch known.** Setup sets the branch,
  where git doesn't know it yet, with `git remote set-head origin --auto`.
- **Claude Code 2.1.332 or newer.** An older Claude Code may install xp anyway; setup checks the version
  and stops below it.
- **Node.js 22 or newer,** which runs xp's scripts and hooks.
- **On Windows, Git for Windows,** whose bash Claude Code's Bash tool runs.

## Install

From a terminal: these lines, like every command line in this README, are the same in bash, zsh,
PowerShell and cmd.

```bash
claude plugin marketplace add swinoy/xp
claude plugin install xp@swinoy
```

Then start Claude Code in a clone of your repository and type `/xp:setup`. It checks what xp needs,
proposes the repo's facts with where it found each, and saves them on your typed OK.

**New to xp? Play the tutorial first.** Start Claude Code in an empty folder and type `/xp:tutorial`. On
your typed OK it makes your own private copy of xp's demo repo on GitHub, `<your login>/xp-practice`,
files its practice issues there, and walks you through a first quest on one of them.

**Where xp runs.** Installed this way, at user scope, xp loads in every session in every repo, and so does
its guard, which asks before every push. In an unattended run, such as `claude -p` or a scheduled job,
nobody can answer, so the push is refused. To keep xp to the repos you choose, install it from inside each
one at local or project scope instead:

```bash
claude plugin install xp@swinoy --scope local
```

`--scope local` writes `.claude/settings.local.json`, meant for your clone alone; `--scope project` writes
`.claude/settings.json`, which the repo commits and shares.

**Running it headless.** Plain `claude -p` grants no shell, so xp's skills can't run its scripts: `/xp:quest`
and `/xp:setup` stop at their first step and say why. Start it with `--permission-mode auto`, or grant the
shell with `--allowedTools`; the push still waits for a typed OK, which a headless run can't give.

## Update

```bash
claude plugin marketplace update swinoy
claude plugin update xp@swinoy
```

Then restart Claude Code. The first command refreshes the marketplace's copy of the repo, and the second
installs the new version: an installed copy changes only when xp's version does.

## Uninstall

```bash
claude plugin uninstall xp@swinoy
```

Add `--scope local` or `--scope project` for an install at that scope.

If setup set your status line, remove `statusLine` from `settings.json` in your Claude configuration folder
too. It runs a copy in xp's data folder, which uninstalling deletes: left in place, Claude Code still runs
it, it fails, and the line goes blank. Your preferences and your save file stay in `xp/` in that folder;
delete `xp/` to clear them.

## Where you stand

Setup offers a status line: your open quest and its stage, under the input box in a terminal. The desktop
app shows no status line, so type `/xp:stats` there.

## Under Claude Code's sandbox

From Claude Code 2.1.323 the sandbox keeps git's worktrees read-only, so a quest's build can't make its
worktree there: it stops and asks to carry on in your checkout, on the quest's own branch, once you type OK.
Setup sees the sandbox and offers to turn worktrees off, so the build branches in place without asking.
Two more things meet a quest there. A headless run reaches no host the sandbox hasn't been told to allow,
GitHub included: list `github.com` and `api.github.com` in `sandbox.network.allowedDomains`, and `gh` and
git sign in from inside it as usual. And your Claude configuration folder can't be written from inside it,
so xp's hook, which runs outside the sandbox, writes the quest's notes there itself: the card ticks every
stage, the status line shows the quest, and agreeing with a refusal counts, as anywhere else (D53).

## Secrets

xp has no secret scan of its own. What a quest builds reaches GitHub in a draft pull request, so a secret
in it would too. GitHub's own checks are the net: secret scanning runs free on every public repository,
and push protection for users, on by default for your account, stops a push that holds a known kind of
secret to a public repository (Settings, then Code security, then *Push protection for yourself*). A
private repository on GitHub Free or Pro gets neither, so keep secrets out of it yourself; setup proposes
`.env*` as a path xp asks before editing.

## Status

| Level | What it delivers | State |
|---|---|---|
| 0 · Character creation | Both manifests, the MIT licence, CI, the contract in `CLAUDE.md`, the spec in `docs/` | cleared |
| 1 · The forge | Fourteen skills ported in plain words, the facts reader, the guards | cleared |
| 2 · First dungeon | The game, setup, installing, the tutorial, and the repo public | built; clears with a stranger's first run |

## Skills

Each skill gets a row here and an entry in `plugins/xp/.claude-plugin/plugin.json` in the same change.

| Skill | What it does |
|---|---|
| [`/xp:gate`](plugins/xp/skills/gate/SKILL.md) | Runs the project's gate, the one command its facts name, and shows its real output. Changes nothing, and a repo with `gate: none` is reported as unverified, never as passed |
| [`/xp:test-first`](plugins/xp/skills/test-first/SKILL.md) | Builds one behaviour at a time, each test seen failing before the code that makes it pass, with every red and green run recorded by the proof script |
| [`/xp:diagnose`](plugins/xp/skills/diagnose/SKILL.md) | Finds a bug's cause with a feedback loop first, then ranked hypotheses, then a fix whose regression test is seen failing first |
| [`/xp:scribe`](plugins/xp/skills/scribe/SKILL.md) | Writes issue and pull request bodies that open in plain language and get technical later. Shows each draft and waits for your OK before anything reaches GitHub |
| [`/xp:challenge`](plugins/xp/skills/challenge/SKILL.md) | Reads an issue and the code it names, and says whether it should be worked at all: wrong, already done, a bad assumption, too big, or worth doing. Builds nothing; too big becomes a questline that is filed only on your OK |
| [`/xp:plan`](plugins/xp/skills/plan/SKILL.md) | Writes the contract for an issue (the ask, its acceptance criteria in the issue's own terms, any check it adds marked as its own, what is out of scope, the docs it makes false) and the approach, then shows both as checkpoint 1, and waits there for your go where your class does. Builds nothing |
| [`/xp:build`](plugins/xp/skills/build/SKILL.md) | Branches off a freshly fetched base, in a worktree of its own unless you turn worktrees off, and builds the issue through `test-first` or `diagnose`, every test seen failing first. Under Claude Code's sandbox, which keeps worktrees read-only, it asks before building on its branch in your checkout instead. Stops at a built tree, with no gate and no commit |
| [`/xp:docs`](plugins/xp/skills/docs/SKILL.md) | Fixes the prose a branch's change made false (the README, the comments, the backlog as a file or a folder) in commits of its own, before the review reads it |
| [`/xp:sync`](plugins/xp/skills/sync/SKILL.md) | Merges the remote base into a work branch, resolves conflicts by what each side meant, and runs the gate again on the merged tree. It never rebases: asked to, it does neither and says why |
| [`/xp:review`](plugins/xp/skills/review/SKILL.md) | The capped review-and-fix loop: each round reads the branch's own diff with the built-in `/code-review` and checks every acceptance criterion, fixes what blocks, and stops with a named reason. Every finding it doesn't fix goes on the register |
| [`/xp:turn-in`](plugins/xp/skills/turn-in/SKILL.md) | Proves a branch complete, shows the whole pull request body, the findings register and the push command together, and on your one typed OK files the findings, pushes once and opens a draft pull request. A person merges |
| [`/xp:quest`](plugins/xp/skills/quest/SKILL.md) | Takes one issue to a draft pull request through every stage in order: the one you name, one it recommends from your queue, or a line of yours written up as a new issue on your OK. A quest left unfinished resumes from the stage its record names. It plays as your class, or one quest as another (`/xp:quest 12 knight`): the class decides which checkpoints wait for your go, and the push always waits for your typed OK. Only you start it |
| [`/xp:learn`](plugins/xp/skills/learn/SKILL.md) | Teaches you one concept from your own code, pitched at your background. Asks first what you know, why now and how deep, teaches from the repo's real files and a command you can type, keeps one running picture, and ends with questions to recall it by, answers last. Prints the lesson, and saves it only where you say. Never changes your repo to teach: a command that would is shown for you to type, or run in a scratch copy |
| [`/xp:menu`](plugins/xp/skills/menu/SKILL.md) | Lists every xp skill and what it does, read from the plugin's own manifest each time, never from memory, and names the ones only you can start. Runs nothing and writes nothing |
| [`/xp:setup`](plugins/xp/skills/setup/SKILL.md) | Sets up the repo's five facts: checks what xp needs, proposes each fact with where it was found, asks at most three questions, and saves them for this clone on your typed OK. Then makes its offers in one question, each only where it applies: the facts in a draft pull request of their own, pushed only on a second OK; the status line; worktrees off, where Claude Code's sandbox keeps them read-only; a class; and `/init`, `/run-skill-generator` and GitHub's rule that requires a pull request, which it names for you and never sets. Only you start it |
| [`/xp:stats`](plugins/xp/skills/stats/SKILL.md) | Where you stand: your level and its bar, your class and what it does, your achievements and your last quests, or with flavour off a plain record. xp's hook answers it, so no model ever reads it. Only you start it |
| [`/xp:side-quest`](plugins/xp/skills/side-quest/SKILL.md) | Suggests one small, optional next thing from what the repo already holds, a finding written down in the backlog or an open good first issue, with two alternatives, and waits for your pick. Starts nothing; a finding becomes an issue only through scribe and your typed OK |
| [`/xp:tutorial`](plugins/xp/skills/tutorial/SKILL.md) | A guided first quest on your own private copy of xp's demo repo: makes the copy from its template, files its practice issues, explains the repo's facts and your class in plain words, and recommends the planted bug for your first `/xp:quest`. Every GitHub write waits for your typed OK. Only you start it |

## Docs

The spec lives in `docs/`, written for someone who wasn't there:

| Doc | What's in it |
|---|---|
| [product.md](docs/product.md) | The PRD: what xp is for, who it's for, what it needs, how a quest runs and how the game plays |
| [architecture.md](docs/architecture.md) | The layers a run reads, the skills and how they call each other, the scripts, the repo and its checks |
| [principles.md](docs/principles.md) | The rules that never bend, the game's ground rules, and how xp is built |
| [decisions.md](docs/decisions.md) | Every decision so far, D1 to D54, each with its reason |
| [field-notes.md](docs/field-notes.md) | Claude Code behaviour xp depends on, measured, with dates and versions |

## Working on xp

Node 22 or newer, and no dependencies. One command runs every check: both manifest validations (they
need `claude` on your PATH), the version-bump rule and the scrub.

```bash
node --test
```

Build xp in a session that doesn't load this checkout's copy of it: loaded from here, its guard closes
the game's files and asks before every edit to the plugin. Evals run in WSL, and sandbox runs in a Claude
Code profile where only xp is loaded. [`CLAUDE.md`](CLAUDE.md) has the commands for each, and is the
contract for changing anything here. [`CONTRIBUTING.md`](CONTRIBUTING.md) says what a pull request needs.

## Credits

Made by Robert Braun. Ported from the author's earlier private plugins.

- [mattpocock/skills](https://github.com/mattpocock/skills) (MIT): xp's `test-first` and `diagnose` are
  its own copies of the `tdd` and `diagnosing-bugs` skills there, each pinned to the upstream commit it
  was last brought up to and credited in its footer, with the licence text in
  [plugins/xp/LICENSES/](plugins/xp/LICENSES/mattpocock-MIT.txt). A weekly check goes red when either
  moves on upstream. For the whole set, install that plugin.
- [obra/superpowers](https://github.com/obra/superpowers): four ideas and no skills. Every eval gets
  pressure prompts that are written first and seen to fail. Reviewer comments become findings, and each
  one is checked against the code. A test run that errors, or finds no test, is no failing test: the proof
  script records it as unmeasured (D39). And a recommendation names the fact it rests on and how that is
  known, as its `diagnosing-superpowers` templates label every observation by where it came from. A fifth
  idea, Claude Code's own worktree tools before plain git, gave way to a measurement (D32).

## License

MIT, see [LICENSE](LICENSE). An install copies only `plugins/xp/`, so the plugin carries both licences
itself: [its own copy of this one](plugins/xp/LICENSE), and mattpocock's in
[plugins/xp/LICENSES/](plugins/xp/LICENSES/mattpocock-MIT.txt). It carries the eval cases too, in
`plugins/xp/evals/`, where the eval runner reads them, but never their results, which git ignores.
