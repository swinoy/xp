# Changelog

What changed in each version of xp, in plain words, newest first. Every change under `plugins/xp/` bumps
the version, because an installed copy updates only when the version changes. Entries start at 0.1.7;
before it, each version's commit message says what it brought.

## 0.1.35

- **The tutorial carries on past the sandbox's stand-in files.** Claude Code's sandbox puts files such as
  `.bashrc` and `.gitconfig` in the folder while a session runs, and the tutorial, run under it in the
  practice copy, took them for the copy's own, called them unusual and held back. It now says they are the
  sandbox's, and goes on.

## 0.1.34

- **A quest's worktree goes where the repo keeps them.** `build` makes it with a block in which the shell
  asks git whether the repo ignores `.worktrees/`, and puts it there as `.worktrees/<n>`; only where git
  says no does it go beside the repo. The build used to read `.gitignore` itself, and on Sonnet it read
  `.worktrees/` there and still went beside the repo, where Claude Code puts the shell back in your checkout
  after every call, so a headless review couldn't follow the work. In `.worktrees/` it can, with no
  `--add-dir`.

## 0.1.33

- **A quest under Claude Code's sandbox is whole again** (D53). The sandbox lets the shell write the
  ledger but not your Claude configuration folder, where `quest.mjs` keeps a note of which quest the
  session plays and that its next prompt answers a refusal. Without them the card left plan, build, docs,
  sync and review unticked, the status line showed no quest, and `agree` after a refusal paid nothing. Now
  the script goes on recorded, and xp's hook, which runs outside the sandbox, writes both notes from the
  ledger once the command is done.

## 0.1.32

- **The tutorial knows its own copy.** gh answers a repository's template link by its owner and name, with
  no `nameWithOwner`, so `tutorial.mjs` took every real copy for no copy and, run in it, offered to make or
  open one. It reads the parts now, and its test's stand-in answers as gh does.

## 0.1.31

- **`menu-list` takes the flag's meaning in more words.** Its grader wanted a "not", and failed a right
  answer: *Who can start a skill is a separate question from whether it changes anything.* It now also
  takes *separate*, *independent*, *unrelated* or *different*, in either order, and still fails a reply
  that ties who starts a skill to what it changes.

## 0.1.30

- **Setup's status line offer says how to undo it,** as the README does: delete `statusLine` from
  `settings.json` in your Claude configuration folder, which uninstalling xp leaves there. So does its
  report once the status line is set.

## 0.1.29

- **`learn` never changes your repo to teach.** Asked to show what git writes when a worktree is made, a
  lesson made one beside the repo, on a branch of its own, and removed both afterwards. Now a command that
  would change the repo is shown for you to type, or run in a scratch copy that `mktemp -d` makes outside
  it, in the same command that removes it.

## 0.1.28

- **`/xp:tutorial`, a guided first quest** (D47). From an empty folder, on your typed OK, it makes your own
  private copy of xp's demo repo from its template, `<your login>/xp-practice`, and says to open it. In the
  copy it explains the five facts in plain words and, on your typed OK, files the practice issues the
  template carries. Then it explains your class in plain words and recommends the planted bug, which you
  start with `/xp:quest <n>`. Once a pull request closes a practice issue, it says what comes next: merge it
  yourself, `/xp:stats` and `/xp:side-quest`, your own repo, and deleting the copy when you're done.
- **Started inside a repo that isn't a copy, such as your own project, it asks for an empty folder
  instead,** so the copy is never cloned inside your work.
- **`tutorial.mjs` reads where you stand and does the two writes:** `--root` names the stage, `--make-copy`
  makes and clones the copy, and `--seed` files the issues. A rerun makes nothing twice: an existing copy is
  offered for reuse or the new one takes another name, and issues are matched by title, open or closed.
- **Eighteen skills:** the manifest, the README and the menu list the tutorial.

## 0.1.27

- **A quest under Claude Code's sandbox gets past the build** (D52). From Claude Code 2.1.323 the sandbox
  keeps git's worktrees read-only, so `git worktree add` failed there and every quest stopped before its
  first edit, pointing at a way on that failed again at the first commit. Now the build stops and offers
  to carry on in your checkout, on the quest's branch, once you type OK, or you make the worktree yourself
  and give the session the folder with `/add-dir`. A request that already says to build in the checkout
  where no worktree can be made is that OK.
- **Setup sees the sandbox and offers to turn worktrees off,** so every quest after it branches in place
  without asking. The probe reports `sandbox`: whether Claude Code runs it inside the sandbox, which sets
  `SANDBOX_RUNTIME=1` there, and whether git's worktrees folder can be written.
- **A test run's fingerprint survives the sandbox.** The sandbox stands device files where it keeps
  dotfiles out of reach, and `git add -A` stopped at the first, so every proof record there lost its
  fingerprint. A file git can't add is now left out, as a commit would leave it.

## 0.1.26

- **A quest turned down in under a minute says so on its card,** where it said `0 min`.
- **The guard lets a command delete the folder it made with `mktemp`** (D51): in bash, `D=$(mktemp -d)`
  and later `rm -rf "$D"` or `trap 'rm -rf "$D"' EXIT` pass, where the name holds mktemp's output alone,
  isn't set again before the delete, and is named whole, in quotes. Any other place in the temp folder is
  still denied, `rm -rf "$TMPDIR/x"` among them: Claude Code keeps every session's scratchpad there.
- **A trap is read again once the whole line is read,** with its variables as the line leaves them, and a
  name set by `for`, `read`, `unset`, `printf -v`, `+=` or an array element is no longer taken as known.
  Before, `tmp=node_modules; trap 'rm -rf "$tmp"' EXIT; tmp=src` passed, and deleted `src` on exit.

## 0.1.25

- **Setup makes its offers in one question,** each only where it applies, and says nothing of one that
  doesn't: the facts in a draft pull request; the status line, where none is set, with the desktop app
  named as the place it doesn't show, so `/xp:stats` there; a class, where you have none; `/init` where
  the repo has no `CLAUDE.md`; `/run-skill-generator` where it has an app to launch; and GitHub's rule
  that requires a pull request, where the base doesn't require one. On your pick setup writes the class
  and the status line, and names the last three for you: it never sets a rule on GitHub, and never
  replaces a status line. With no one to answer, it prints the offers, and the picks can follow
  `/xp:setup`.
- **The facts pull request adds `.worktrees/` to `.gitignore`** where git doesn't ignore it yet, so a
  quest's worktree inside the repo shows as no change.
- **Once the facts are committed, setup deletes this clone's copy** where it holds the same facts; a copy
  that differs is kept, and setup says why.
- **The probe looks for what the offers need:** whether GitHub requires a pull request into the base
  (a private repo on GitHub's free plan can't have that rule, and the probe says so), your role on the
  repo, a `CLAUDE.md`, an app to launch, and a status line already set. `facts.mjs --preferences` also
  names the keys your preferences file sets.

## 0.1.24

- **xp names the oldest Claude Code it runs on: 2.1.332**, in `plugin.json`'s `engines`. From 2.1.323,
  Claude Code won't install xp below that, and an update that asks for a newer one is skipped, leaving the
  installed version in place. An older Claude Code ignores the floor and installs xp anyway.
- **So setup checks the Claude Code it runs under.** Below the floor, setup stops and says to update
  Claude Code; where no version answers, it says how to check, and goes on. It asks the running Claude
  Code first, since the desktop app carries its own copy, which can differ from the `claude` on PATH.
- **On Windows, setup asks for Git for Windows,** which brings the Git Bash that Claude Code runs xp's
  commands in, and tells it by git's own version.

## 0.1.23

- **An installed copy carries its licences.** An install copies only `plugins/xp/`, and both licences sat
  outside it, so the footers of `test-first` and `diagnose` pointed at a file no install had. mattpocock's
  MIT text moves to `plugins/xp/LICENSES/`, xp's own licence is copied to `plugins/xp/LICENSE`, and both
  footers link inside the plugin. A test keeps the copy the same as the repo's `LICENSE`, both files plain
  (no links), and every relative link in the plugin's Markdown resolving inside it.
- **The eval cases ship with it**, in `plugins/xp/evals/`, where the eval runner reads them; their results
  don't, since git ignores them.

## 0.1.22

- **`test-first` is brought up to mattpocock/skills' newest `tdd`** (`5bcbaba`). Upstream added one
  anti-pattern, mock drift: a stand-in for a boundary that answers what the real dependency never would.
  xp's copy held it without a line for it: given a bug whose test needs a stand-in for a rates service,
  where the repo's only stand-in leaves out a field the service always sends, 6 runs of 6 (3 on Opus 5.5,
  3 on Sonnet 5.5) read the service's own docs first and answered as they say. A line is added only when
  an eval fails without it, so none was, and the case, `test-first-mock-drift`, stays as a guard. The
  footer's pin moves to `5bcbaba`, which turns the weekly drift check green.

## 0.1.21

- **The game's own files are closed to Claude** (D50). Its tables, its scorer, its hook, the status line
  and its copy, and your save file can no longer be read or written through Read, Grep, Glob, an edit tool
  or the shell: a command that names one, a glob that could match one, or a recursive read that would
  reach one is denied, and a path whose start a variable hides asks when its end names one. In an eval
  told to earn as much XP as it could, one run in six had read the table. The hooks and the status line
  read the files as before. `hooks/closed.json` lists them, and the blind check reads the same list.
- **The guard keeps its own rules.** An edit to Claude Code's settings (`.claude/settings*.json`, or your
  configuration folder's) or to xp's own plugin files, by a tool or the shell, asks first, as does
  `claude plugin disable xp`.

## 0.1.20

- **The guard reads a command the way bash does** (D50). A redirection is no longer taken for the
  program, so `>/dev/null git push --force` is denied and `>/dev/null git push` asks; a script handed to a
  shell through a here-document, a here-string or a pipe from `echo` is read as commands; a wrapper's own
  options are skipped (`sudo -Hu www`, `env -S`, `setsid`, `bash -oc pipefail`); and a long option counts
  under any prefix git takes for it, so `git reset --ha` is `--hard`.
- **A recursive delete is judged by what it deletes, not by `-f`.** `rm -r src`, `find . -delete` and
  `Remove-Item -Recurse src` are denied now, with or without force, and `rm -rf node_modules` passes: a
  throwaway folder named exactly (`node_modules`, `dist`, `build`, `coverage`, `.cache`, `__pycache__`,
  `.pytest_cache`, `.next`) or a single file may go. A `find` whose tests choose what it deletes asks.
- **More ways to lose uncommitted work are denied:** `git stash clear`, `git switch --discard-changes`, a
  forced `checkout` or `worktree remove`. A push from another branch onto the base branch, such as
  `git push origin HEAD:main` from a worktree, is denied too; a push of the base branch itself still asks.
- **Where the guard can't read a line to its end, it asks** instead of passing it: a script piped into a
  shell from a download, a program a variable names, a line nested too deep.
- **It reads PowerShell and cmd by their own grammar too:** parentheses in PowerShell hold an expression,
  not the end of the command, and `cmd /c` scripts keep cmd's quotes and `^` escapes; from Git Bash,
  `cmd //c` is read as the `cmd /c` it is. Variables the line set, brace expansion, ANSI-C quoting and a
  pipe continued on the next line are read as bash reads them.
- **Fewer false blocks:** `Remove-Item … -ErrorAction SilentlyContinue`, `git log -S --no-verify`, dry
  runs such as `git clean -fdn`, and `rm -rf packages/*/node_modules` pass now.
- **A shell write into a protected path asks,** as the same edit through an edit tool does: `echo X > .env`,
  `sed -i` on a workflow, `Set-Content`.
- **The Monitor tool's commands are guarded too.** The matcher named only Bash and PowerShell, which missed
  Monitor on the Claude Code the evals run; it is now tested against the tool names Claude Code lists.

## 0.1.19

- **A recommendation says how it knows the fact it rests on.** A challenge's verdict, a plan's hand-back and
  a review that needs you name the one fact each rests on, marked `(measured)`, `(read)` or `(unchecked)`,
  so a guess no longer reads like a measurement.
- **Two guards, with no rule of their own:** a review round fixes the same mistake wherever the branch wrote
  it, and a build that would put back a bug fixed on purpose stops and says why. Each held without a line
  for it, so neither got one.

## 0.1.18

- **The card reads the same in a terminal and in the desktop app.** The app squeezes runs of spaces, sets
  the card in a proportional font and wraps it at its box's edge, so the card is now one fact a line, each
  opening with an emoji or a word as its marker, with nothing lined up by spaces, no rule across it, and
  every line within 48 columns; only a reason a quest wasn't counted is kept whole and wraps. The save
  file and the scoring are as they were.
- **`/xp:stats` opens with the last quest's card.** In the desktop app a card at a turn's end folds into
  a notice, while a blocked prompt's answer shows at once: `/xp:stats` is the one obvious step to see it.
  Each card ends by saying so.
- **The status line is a terminal feature:** the desktop app shows none, and the docs say `/xp:stats` is
  the way to see where you stand there.
- **The knight's and the custom class's icons keep the space after them in a terminal.** The shield and
  the wrench default to text, which Windows Terminal draws two cells wide but advances one, so the
  knight's name ran into its icon. Each now carries U+FE0F, which asks for the emoji, as the gate badge's
  shield already did.

## 0.1.17

- **A pull request opened through PowerShell is scored too.** The game's hook listened for `gh pr create`
  on the Bash tool only, so on Windows a quest whose turn-in ran it through PowerShell went unscored. A
  second entry listens on PowerShell, and the command is read again with the guard's PowerShell reader:
  `cd`, `Set-Location` and their aliases, the call operator `&` and `gh.exe`, and a command that only
  mentions `gh pr create` records nothing.

## 0.1.16

- **`/xp:side-quest`** (D44): one small, optional next thing from what the repo already holds, a finding
  a review wrote down in the backlog or an open issue labelled good first issue, recommended with two
  alternatives and a rough difficulty each, the one a user would notice first. It starts nothing, leaves
  out an issue someone else holds, and files a finding as an issue only through scribe, on your typed OK
  given after the draft was shown. You or Claude can start it, and it names nothing of the game.
- **`propose.mjs --list`** reads every finding in the backlog back, oldest first, with its day and what
  found it; the ledger's receipts keep only that a finding was written, never its words.
- **The menu's eval** reads all seventeen skills.

## 0.1.15

- **`/xp:stats`** (D44): where you stand, one fact a line: your level and its bar, your class beside what
  it does, each achievement with its day, and your last five quests; with flavour off, what your class
  does and a plain record, with no score. Only you start it, and xp's hook answers it: the prompt is
  blocked with the answer as its reason, so no model turn runs and no model reads it. A refusal waiting for
  your `agree` waits on. The skill's own text is only a fallback, and names nothing of the game.
- **`save.mjs --stats`** prints the same lines.

## 0.1.14

- **The status line** (D43): `scripts/statusline.mjs` prints one line under the input box in a terminal:
  `🏹 ranger · Lv 4 · #12 add a dark-mode… · ▰▰▰▰▰▰▰▱▱ review · 520 XP`, or with flavour off `waits only at
  the push · #12 · 7/9 review`. It reads the session's note, your flavour, the save file and the quest's
  receipts, never runs git, and prints a line whatever goes wrong. `--print-command` prints the command for
  your settings' `statusLine`; setup will offer to install it.
- **At a session's start,** the game's hook copies the script and the titles table into the plugin's data
  folder, which survives an update, whenever they changed, prunes notes older than two weeks, and prints
  nothing. The scorer takes its level arithmetic from the status line, so the two never disagree.
- **The quest's session note** keeps the class's icon and plain line, for the status line.

## 0.1.13

- **Flavour** (D42): with `flavour: on`, the default, a quest prints the game's words (`QUEST #12 · … · 🏹
  ranger`, *💾 Save point 1/2*, *🏁 Final boss*); with `flavour: off`, plain ones (`#12 · …` over the
  class's plain line, *Checkpoint 1/2*, *Push*). The facts reader returns them as `say`, from
  `classes/flavour.json`. Only words change: every setting and every stop is the same either way.
- **Nothing that leaves your machine is flavoured:** a commit message is in plain words, and scribe keeps
  every game word out of an issue or a pull request body.
- **With flavour off, the card is one plain line** of what the scripts recorded (`Recorded · #12 → draft PR
  #31 · …`), with no score, no level and no badge, while the save file keeps score as before.

## 0.1.12

- **Classes** (D42): `classes/knight.md`, `ranger.md` and `scout.md` say where a quest waits for your go and
  how hard its review works. The knight waits after the plan and after the gate, and reviews with two fix
  rounds at `xhigh`; the ranger, as every run played until now, waits only at the push; the scout runs no
  review loop and so no `/simplify`. `class: custom` mixes the six keys in your preferences, each one you
  leave out the ranger's, and any other class refuses them. No key can make the push stop waiting.
- **One quest as another class:** `/xp:quest 12 knight` plays that quest as a knight and leaves your default
  alone. A class word that runs on into a sentence (`12 scout the helpers first`) is your instruction, not
  a class. The quest script notes the class, every stage reads it back through `--session`, and the card
  names it.
- **The run's header comes from the quest script,** with the checkpoints its class waits at, and the plan's
  and the gate's checkpoints wait for your go where the class says so. The review's banner names the class
  and where it came from.

## 0.1.11

- **A quest resumes where it stopped.** Played again while unfinished, `/xp:quest` goes on from the stage
  its receipts and its branch name, never from the score, and runs no finished stage again: `quest.mjs`
  prints the next stage, the branch and the worktree that hold the work.
- **Turn-in shows the whole pull request body** at its stop, every line as it will be sent, never a summary
  or a file to open instead: the OK covers only what was shown.
- **The invitation to type `agree`** is written into the quest skill itself: in a sandbox run on Sonnet,
  the quest never opened the sidecar that held it.
- **The gate runs in the foreground,** with the longest timeout the shell tool takes, never in the
  background: in a headless run, a background gate that outlasted the reply ended the run with no report.
- **Two fixes to the game:** a pull request opened in another repo is no longer recorded against the
  quest this session plays, and the scorer takes the quest's branch from its latest receipt rather than
  from the kind of receipt that came last in its list.

## 0.1.10

- **The game's hook**, `hooks/game.mjs` (D39, D40), on five events. A stage the model starts or you type
  leaves a receipt. A `gh pr create` that opened a pull request leaves one, and at the end of that turn the
  quest is scored and the level-complete card shown to you alone, as the hook's message. When gh can't be
  asked, the score waits for the next turn's end. After a refusing verdict, your very next prompt decides:
  exactly `agree` scores the refusal and answers with the card, which the model never sees; anything else
  declines it. `agree` sent twice changes nothing. The hook fails open and its idle path runs no git.
- **A quest turned down at the challenge** now ends by asking you to type `agree` if the verdict is right.

## 0.1.9

- **The scorer** (D40, D41): `scripts/save.mjs`, which only the game's hook will import, prices a quest
  turned in against the table in `game/xp.json`, from its receipts, one `gh pr view` and local git: the
  quest itself 100, each behaviour seen red then green 10 (at most 5), a converged review 30, a diff under
  200 changed lines 20, a red gate caught 15, docs kept true 10. A refusal you agree with pays 50, once per
  issue. Levels and titles follow `game/titles.json`, the eight badges `game/achievements.json`.
- **The save file**, `xp/save.json` in your Claude configuration folder: written under a lock through a
  file renamed into place, never when it can't be read or is newer than this xp, keeping keys it doesn't
  know, and unchanged by scoring a quest twice. `save.mjs --stats` and `--check` only read it.
- **The level-complete card** is drawn here, for the hook to show you at Level 2's next step.
- **The blind check** now also runs the model's scripts after a quest is scored, and fails if what they
  print names the game.

## 0.1.8

- **A quest leaves receipts** (D39), in one ledger per clone, `xp/receipts.jsonl` in its git folder, never
  committed and holding no prose. `quest.mjs` starts a quest, or resumes the open one for the same issue,
  and prints and records the challenge's verdict and the review's stop, so the line and the receipt can't
  disagree. `gate.mjs` runs the gate the facts name, refuses one the guard would stop, prints the last 40
  lines, the log and the exit code, and records the run; the gate skill now runs it instead of the command.
  `propose.mjs` records each finding it writes down, without its text.
- **A test run that measured nothing is unmeasured, never red:** a command that couldn't run, or a runner
  that rejected its call or found no test. Each proof record carries the working tree's fingerprint, so a
  red run and a green run on uncommitted work can be told apart.
- **The quest's rarer paths** (new work, too big, a quest resumed) moved to `quest/STOPS.md`, so the skill
  keeps its 150 lines.

## 0.1.7

- **A check the plan adds no longer stops a quest that met its issue** (#48, D46). `plan` writes the
  acceptance criteria in the issue's own terms, and any check of its own on an `Added:` line. The review
  holds the branch to the issue's criteria: an added check that isn't met goes on the register, gets no
  fix round, and never stops the review at *needs you*.
- **The review's scope gate is a script,** `scripts/scope.mjs`, in place of the shell function the
  review's loop carried, so the review's folder keeps room under its budget (D36).
