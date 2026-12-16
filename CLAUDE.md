# CLAUDE.md: xp

xp is a Claude Code plugin that turns a GitHub issue into a draft pull request, played as a game. This
file is the contract for changing it. The spec is `docs/` (D17): what the docs say is what xp does, and a
change that makes them false fixes them in the same pull request. Read
[docs/principles.md](docs/principles.md) before changing behaviour, and
[docs/decisions.md](docs/decisions.md) before reopening a settled question.

**The repo is public, with its whole history, issues and pull requests** (D14): it went public at the
end of Level 2, so whatever lands here is published at once. Everything below keeps it clean.

## Names: the author and the public sources, no one else

Only **Robert Braun**, the author, and the public repos xp takes from (**mattpocock/skills**,
**obra/superpowers**, and any public repo it learns from later) are named anywhere: files, commit
messages, branch names, issues, pull requests. Never a colleague, an employer, its GitHub organisation or
domain, or the private repos xp was ported from. Where an origin matters, write "the author's earlier
private plugins" (D28).

**Commit messages and pull request texts never name a private source either.** A port says it came from
"the author's earlier plugin", never which one. The scrub reads every commit message, the branch name, and
a pull request's title and body as well as the files, so a name there turns CI red, and the only fix for a
commit message is rewriting history.

The names to keep out live in a list **outside the repo**, because a list in the repo would publish what
it hunts: `~/.claude/xp/scrub-names.txt` on the author's machine, and the `XP_SCRUB_NAMES` secret in CI.
One name per line, `#` starts a comment, matched case-insensitively as a whole word. The scrub test reads
it. Never copy a name from it into the repo, a test or a fixture.

## Commit identity

Before the first commit in any clone, set the repo-local identity and check it:

```bash
git config user.name "Robert Braun"
git config user.email "28689242+swinoy@users.noreply.github.com"
git config user.email
```

The scrub test checks the author and committer email of every commit, and the email the next commit will
use; a GitHub noreply address is the only kind that passes. Claude is credited the usual way, as a
co-author on commits.

**Merging a pull request can make a commit too.** A merge on github.com is committed by GitHub
(`noreply@github.com`, which passes) but authored with whatever email the account picks, and that is the
noreply address only while "Keep my email addresses private" is on in the account's email settings.
Asked to use the noreply address anyway, GitHub refused it ("Invalid email address" from
`gh pr merge --author-email`, 2026-11-13). So merge by fast-forward: it makes no new commit, and GitHub
marks the pull request merged once `main` contains its head.

```bash
git fetch origin
git switch main
git merge --ff-only origin/<branch>
git push origin main
```

If `main` has moved on, merge `main` into the branch first and let CI pass again. Any address on `main`
that isn't a noreply one turns CI red, and the only fix is rewriting `main`.

## The promotion invariant

**A shipped skill is in `plugins/xp/.claude-plugin/plugin.json`'s `skills` array, has its folder at
`plugins/xp/skills/<name>/` with a `SKILL.md` whose `name:` matches the folder, and has a row in the
README's `## Skills` section. A skill that doesn't ship is in none of the three.** Change all three
together, every time; `tests/manifests.test.mjs` checks them against each other in both directions.

The array is the ship list, written out as `./skills/<name>` paths, never a directory scan. At Level 0 it
is empty, and `--strict` accepts that. A README row reads `` | [`/xp:<name>`](plugins/xp/skills/<name>/SKILL.md) | what it does | ``.

After touching either manifest, run both:

```bash
claude plugin validate . --strict
claude plugin validate ./plugins/xp --strict
```

## Every change under `plugins/xp/` bumps `version`

An installed plugin is a cache copy that Claude Code copies again only when `plugin.json`'s `version`
changes, so an edit without a bump never reaches anyone, and the update command still reports success.
`tests/version.test.mjs` fails a branch whose `plugins/xp/` changed since its base unless the version is
greater than the base's.

**Version 1 is the release with the game** (D38); until then xp is 0.x. Level 1 bumped the patch
(0.0.x), and clearing it made 0.1.0. At Level 2 every pull request that changes `plugins/xp/` bumps the
patch (0.1.x), and clearing Level 2 (the game, setup, installing, the tutorial, and the repo going
public) makes it 1.0.0. Levels 3 and 4 add features as 1.x. A 2.0.0 comes only with a change that breaks
something users rely on, such as a renamed fact or a new save-file format.

## Budgets (D36)

| What | At most |
|---|---|
| A skill's `SKILL.md` | 150 lines |
| Its `description:` | 1,536 characters |
| Each sidecar file in the skill's folder | 200 lines |
| The whole skill folder | 400 lines |

`tests/budget.test.mjs` checks every folder under `plugins/xp/skills/`. A port is cut to fit; it never
fits by raising a number. Raising a budget is a decision with its own entry in `docs/decisions.md`, not an
edit to the test.

## The dev loop

Build xp in a session that doesn't load this checkout's copy of it. Loaded from the working tree
(`claude --plugin-dir ./plugins/xp`, started here), xp's guard takes this checkout's `plugins/xp/` for its
own plugin: it closes the game's files to Claude (D50), so the session can't read the table it is
changing, and it asks before every other edit under `plugins/xp/`. An installed xp guards only its own
copy, its other versions and its marketplace's clone, so it doesn't stand in the way here. So:

- **Build** in a plain session in this checkout.
- **Try a change** where only xp is loaded, from the working tree: in the clean profile below, from a
  scratch clone of xp-demo beside this checkout (`claude --plugin-dir ../xp/plugins/xp`), and in evals.
- **Dogfood** an installed copy, as anyone else gets it, in repos of your own, at local or project scope:
  the README's Install section. An installed copy changes only when the version does.

`--plugin-dir` skips config resolution (a `${user_config.KEY}` stays literal), so configuration is tested
on an installed copy, never here. Skills call each other by full name (`xp:gate`), and evals and sandbox
runs happen where only xp is loaded, because the author's other plugins carry skills with the same names.

### The clean profile, for sandbox runs

A Claude Code profile of its own: `CLAUDE_CONFIG_DIR` points at a folder named `.claude-xp` in your user
folder, which holds no plugins, no skills and its own login, apart from your usual one. Set it up once:
create the folder with a `settings.json` that turns off syncing from claude.ai, then log in. The commands
are PowerShell, run on Windows itself: inside WSL, bash reads `$env:` as an empty variable, and the login
lands in WSL's own Claude Code instead.

```json
{
  "syncClaudeAiPlugins": false,
  "syncClaudeAiSkills": false
}
```

```powershell
$env:CLAUDE_CONFIG_DIR = "$env:USERPROFILE\.claude-xp"
claude auth login
```

Then, with the variable set, start it from the xp checkout, or for a sandbox run from the `xp-demo`
checkout beside it:

```powershell
claude --plugin-dir ./plugins/xp
claude --plugin-dir ../xp/plugins/xp
```

Only xp and Claude Code's own built-in plugins load there. Its `--debug` log lands in the profile's own
`debug/` folder.

### Evals, in WSL (D33)

`claude plugin eval` gives a case Bash only inside an OS sandbox, so evals run in Ubuntu on WSL2. Once:
`sudo apt install bubblewrap socat`, Node 22 or newer, Claude Code installed at user level, and
`claude auth login` inside Ubuntu. Then, from the checkout opened in Ubuntu, first move the runner's
temp folder off WSL's `/tmp`: that is a tmpfs, and with the sandboxes there a command can write nowhere,
not even in the case's own repo ([field-notes.md](docs/field-notes.md#evals)).

```bash
export TMPDIR="${XDG_CACHE_HOME:-$HOME/.cache}/xp-evals"; mkdir -p "$TMPDIR"
```

Then, while a skill is built:

```bash
claude plugin eval ./plugins/xp --runs 1 --ablation none --scaffold --allow-tools Bash Edit Write --no-publish
```

and once per wave, the full run with the no-plugin baseline:

```bash
claude plugin eval ./plugins/xp --scaffold --allow-tools Bash Edit Write --no-publish
```

The cases live in `plugins/xp/evals/`, because the runner refuses an eval folder outside the plugin root.
`--scaffold` runs each case's `scaffold_script`, which is off by default. `--allow-tools` grants the shell
and the edit tools, which a case's own `allowed_tools` can't. `--case '<glob>'` picks a case: it takes one glob,
a second `--case` replaces the first, and it runs only the first case the glob matches. To run several
chosen cases, run a copy of the plugin whose `evals/` holds only those. The first run in a checkout asks
you to trust the plugin folder.
Results land in `plugins/xp/evals/results/`, which git ignores. An eval spends model tokens: run the
full suite once per wave, not after every edit.

## Porting a skill (Level 1)

Port, don't rewrite: copy the source skill from the author's earlier private plugins once (the more
general copy where two exist), cut it to its budget, generalise every name that points at a repo or a
person, and keep only what its eval needs. Leaves first: a skill is ported after the skills it calls. One
skill per pull request, each with its version bump, its README row and its eval. After the port, xp never
looks back (D22): nothing flows to or from the old copies, and nothing points at them.

## Naming (D21)

A skill's name must work with flavour off. Game words only where they are also plain English (`quest`,
`quests`, `side-quest`, `turn-in`, `scribe`, `stats`, `menu`, `tutorial`); plain engineering words for
the rest (`plan`, `build`, `gate`, `review`, `test-first`, `diagnose` and the others), like Claude Code's
own built-ins. The game lives in what a run prints, never in a name.

## Spec first

Every change begins as an issue with acceptance criteria. Each level begins in plan mode, with concrete
steps for the author's OK (D18). A skill's design is its `SKILL.md` and its eval; the docs don't restate
it.

## Tests, and where they run (D29)

`node --test` is the whole gate: no dependencies, Node 22 or newer, ES modules, `node:test` and
`node:assert`.

| Check | File | Where |
|---|---|---|
| Both manifests parse; names and version shape; the Claude Code floor, as the README and product.md state it; the promotion invariant | `tests/manifests.test.mjs` | laptop, then every PR |
| Both `--strict` validations (needs `claude` on PATH) | `tests/validate.test.mjs` | laptop, then every PR |
| A version bump whenever `plugins/xp/` changed | `tests/version.test.mjs` | laptop, then every PR |
| The scrub: machine paths, private names, noreply emails; every failure named by its place alone, proven on a planted run, and a fork's pull request skipping the names scan by name | `tests/scrub.test.mjs` | laptop, then every PR |
| The workflows: `pull_request`, never `pull_request_target`; a token that only reads; a checkout that leaves no token behind | `tests/workflows.test.mjs` | laptop, then every PR |
| Every skill within its budgets (D36) | `tests/budget.test.mjs` | laptop, then every PR |
| The blind check: nothing the model reads or runs names the game, nothing it runs imports the game's files, and nothing it runs prints a game word, even after a quest is scored (D40); only the files on the guard's closed list may name it, and each is there (D50) | `tests/blind.test.mjs` | laptop, then every PR |
| The facts reader: its allow-list, its read order (D45), exit codes, `--work-branch`, `--file`, the templates, the classes and their custom keys, `--session`, `--preferences` with the keys a file sets, and `say` with flavour on and off | `tests/facts.test.mjs` | laptop, then every PR |
| The guards: planted commands deny, ask and silent (the shell reader, recursion by target, pushes onto the base branch, where its reading stops), protected-path and facts-file edits by a tool or the shell, the files closed to Claude by every tool and the shell while the hooks still read them, the guard's own rules, the hook end to end, and `hooks.json`'s matcher against the tool names Claude Code lists | `tests/guard.test.mjs` | laptop, then every PR |
| The proof script: a red and a green record, an unmeasured run never red, the working tree's fingerprint, worktrees, and refusals that run nothing | `tests/proof.test.mjs` | laptop, then every PR |
| The drift check, against a GitHub stand-in both ways, and this repo's footers read offline | `tests/drift.test.mjs` | laptop, then every PR |
| The public check (D48): its detectors both ways, its zip reader, a whole run and one pull request read against a planted repo and a stand-in gh, each planted hit found and named by its place alone, the commits the author accepted passed over for their author's address alone (D54), and its refusals | `tests/public-check.test.mjs` | laptop, then every PR |
| The review's target: a three-dot range of full refs, and a refusal by name for each thing it can't prove | `tests/target.test.mjs` | laptop, then every PR |
| The review's scope gate: INTRODUCED, EXPOSED or UNKNOWN by blame and ancestry, and nothing blamed against a base that doesn't resolve | `tests/scope.test.mjs` | laptop, then every PR |
| The register's writer: a file gets a dated line, a folder a new file, `backlog: none` nothing, each finding written a receipt without its text, and `--list` reading them back | `tests/propose.test.mjs` | laptop, then every PR |
| The receipts ledger: appends and reads, each quest folded from its start, the open quest by issue, branch or session, records assigned by branch, window and ancestry, the fingerprint | `tests/ledger.test.mjs` | laptop, then every PR |
| The quest script: start and resume, the stage a resumed quest goes on from, the verdict and the stop printed exactly and recorded without their why, exit 4 when nothing is open | `tests/quest.test.mjs` | laptop, then every PR |
| The gate script: green, red, can't run and none recorded, the last 40 lines shown, and a gate the guard would stop running nothing | `tests/gate.test.mjs` | laptop, then every PR |
| The game's hook: exit 0 whatever happens, only the fields its event allows, no process at all on the idle path, the stages logged, a pull request (through Bash or PowerShell) and an agreed refusal scored end to end with a stand-in gh, `/xp:stats` answered with a block, and a quest whole under a stand-in for the sandbox, its notes written by the hook from the skills' own commands (D53) | `tests/game-hook.test.mjs` | laptop, then every PR |
| The status line: both flavours, a missing save file and no quest, no process at all (with a planted control), the data-folder copy, the settings command, the scorer's level arithmetic, and the session-start copy and prune | `tests/statusline.test.mjs` | laptop, then every PR |
| The scorer: every line of the table with its receipt and without it, the caps and 199 against 200 lines, a refusal once per issue, levels, each badge, scoring twice, the lock, unknown keys kept, a newer save refused, a read-only command line | `tests/save.test.mjs` | laptop, then every PR |
| The worktree teardown: removes a clean worktree and proves it gone, and refuses the rest, deleting nothing | `tests/retire-worktree.test.mjs` | laptop, then every PR |
| The licences an install carries: xp's own a byte-for-byte copy of the repo's, mattpocock's MIT text, both plain files inside the plugin, every relative link in its Markdown (each footer's licence among them) resolving there, and the eval cases shipped without their results | `tests/licences.test.mjs` | laptop, then every PR |
| Setup's writer: a clone's draft and the committed file, each read back by the facts reader, the `.gitignore` line, the clone's copy deleted only when it matches, a preference and the status line set but never replaced, and refusals that write nothing | `tests/write-facts.test.mjs` | laptop, then every PR |
| Setup's probe: every key present, the must-haves and who fixes each, the Claude Code floor against the Claude Code running it, Git for Windows on Windows, the candidates with their evidence, who merges and whether GitHub requires a pull request, a `CLAUDE.md`, an app and a status line, against a stand-in `gh` that sees only questions | `tests/probe.test.mjs` | laptop, then every PR |
| The tutorial's script: the stage it reads from where you stand, the copy made from the template, or reused and never made twice, the practice issues filed once and matched by title, refusals that write nothing, and no game word in what it prints, against a stand-in `gh` that makes what a real one would | `tests/tutorial.test.mjs` | laptop, then every PR |
| Evals with pressure prompts, and sandbox runs | `plugins/xp/evals/`, from Level 1 | laptop only: evals in WSL, sandbox runs in the clean profile |
| Drift of the two skills copied from mattpocock/skills (D24) | `scripts/drift.mjs`, from `.github/workflows/drift.yml` | Actions, weekly and on demand |
| The public check over both repos, before either turns public (D48) | `node scripts/public-check.mjs` | laptop, by hand |

CI (`.github/workflows/ci.yml`) is one Ubuntu job on every pull request and every push to `main`. It
installs Claude Code, then runs `node --test` with the private list from the secret. It never calls a
model. A CI log turns public with the repo, so no failure prints what it found, only its place (D48). A
pull request from a fork gets no secrets: its names scan is skipped by name, and before merging one, run
`node scripts/public-check.mjs --pull <n>`. Workflows run on `pull_request`, never `pull_request_target`,
with a token that only reads.

**Every detector is proven by a planted control before its clean run counts.** A check that has only
ever been seen quiet can't be told apart from one that can't fire, so each detector's test first plants
the shape it hunts and sees it fire, and only then scans the repo; the clean run fails if its control
didn't pass first. A new detector comes with its control. A check that can't look (no base branch to
compare with, no private list in CI) fails rather than passing quietly; a fork's pull request, which gets
no secrets, is the one place the list is missing by design, and its skip says so.

The detectors live in `tests/lib/`, which `node --test` doesn't treat as test files, so importing them
registers nothing twice.
