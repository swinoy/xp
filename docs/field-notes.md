# Field notes: Claude Code, measured

Facts about Claude Code that xp's design leans on and that the published docs leave out, each measured
on a real run, with the date and the Claude Code version. Behaviour moves between releases: re-measure a
note before relying on it after an update, and date the new measurement.

## Manifests and validation

- **`--strict` refuses a key it doesn't know.** `claude plugin validate <path> --strict` exits 1 on an
  unknown manifest key, so a typo can't ship quietly. Measured on a CI runner while the plan for xp was
  being made, and again on every run of xp's own `tests/validate.test.mjs`, whose control plants an
  unknown key and expects the validation to fail (2026-11-13, 2.1.317).
- **An empty ship list is valid.** `"skills": []` and `"license": "MIT"` in `plugin.json` both pass
  `--strict` (2026-11-13, 2.1.317). That is xp at Level 0: a plugin with no skills.
- **`userConfig.<key>.title` is required.** Without it, `--strict` fails on both the plugin and the
  marketplace manifest with *"Invalid input: expected string, received undefined"*, though the published
  docs don't list it as required (2026-08-25, 2.1.238).
- **Validation also runs the plugin directory's checks, which don't change the result.** Besides the
  manifest, `claude plugin validate` reports what the plugin directory, the catalogue plugins are
  submitted to, would say. A missing README is a problem the directory refuses a submission for; a README
  at the repository root counts for a plugin in a sub-folder. A missing icon (a square PNG, 512 to 2048 px)
  is a warning. Neither changes the exit code unless the command runs with `--profile directory`
  (2026-11-13, 2.1.317).
- **Validation needs no sign-in and takes seconds.** On a fresh CI runner, installing Claude Code from npm
  and running both validations took about 8 seconds, with no credentials at all (measured on the CI of
  one of the author's earlier plugins, 2026). xp's own first CI run agrees: the whole job took 28
  seconds, with 6 for the npm install of Claude Code and 2 for `node --test`, both validations included
  (2026-11-13, the latest Claude Code on npm that day).

## Installing and updating

- **An installed plugin is a cache copy.** It lives under `~/.claude/plugins/cache/<marketplace>/<plugin>/<version>/`,
  not in the repo, and Claude Code copies it again only when `plugin.json`'s `version` changes. Measured
  with a planted marker: it sat in the repo and never reached the cache across a marketplace update, then
  appeared the moment the version moved from 0.1.0 to 0.1.1 (2026, on one of the author's earlier
  plugins; the exact date wasn't recorded). **So an edit without a version bump is a silent no-op.** That
  is why xp's CI fails any change under `plugins/xp/` that doesn't bump the version.
- **`claude plugin marketplace update <marketplace>` refreshes the catalogue, not the plugin.** It prints
  *"✔ Successfully updated marketplace"* while copying nothing new (same measurement).
- **`claude plugin update` needs the qualified name, `<plugin>@<marketplace>`.** The bare name fails
  with *"Plugin not found"* even while `claude plugin list` shows the plugin installed (2026, date not
  recorded). On 2.1.332 the bare name worked: with one marketplace added, `claude plugin update xp` answered
  as `claude plugin update xp@swinoy` did (2026-12-15, in a fresh profile). The README keeps the qualified
  name, which works either way.
- **An update says to restart, and leaves the old version for two weeks.** Across the bump from 0.1.21 to
  0.1.26, `claude plugin update xp@swinoy` printed *Plugin "xp" updated from 0.1.21 to 0.1.26 for scope
  user. Restart to apply changes.* and the old version's folder got an `.orphaned_at` marker, which Claude
  Code's docs say a background sweep acts on 14 days later. In a session, `/plugin marketplace update swinoy`
  printed *Updated 1 marketplace* and ran `/reload-plugins` itself; under `claude -p`, `/plugin` *isn't
  available in this environment* (2026-12-16, 2.1.332, fresh profiles).
- **Auto-update waits for a session's first message.** With `autoUpdate: true` on the marketplace's
  `extraKnownMarketplaces` entry and `FORCE_AUTOUPDATE_PLUGINS=1` beside `DISABLE_AUTOUPDATER=1`, three
  `claude -p` starts and two terminal sessions left at the prompt changed nothing, though the first of those
  copied `autoUpdate` into `known_marketplaces.json`. A terminal session given one message refreshed the
  marketplace and installed 0.1.26 about seven minutes later, then showed *Plugin updated: xp · Run
  /reload-plugins to apply*. Claude Code's docs give the delay as random, up to ten minutes (same day).
- **The status line survives an update and outlives an uninstall.** The SessionStart hook copies
  `statusline.mjs` and `titles.json` only when they changed, and they hadn't from 0.1.21 to 0.1.26, so the
  data folder's copy was left as it was and the line rendered the same before and after. `claude plugin
  uninstall xp@swinoy` at user scope deleted the data folder but left `statusLine` in the settings and `xp/`
  in the configuration folder. In the next session the line was blank, and the debug log showed the
  command failing with *Cannot find module* and *completed with status 1*. So the README's Uninstall says to
  remove it (same day).

The whole loop for an installed plugin, then: edit, bump `version`, validate both manifests,
`claude plugin update <plugin>@<marketplace>`, restart Claude Code.

- **A plugin installed from a marketplace in a local folder runs from that folder.** Its
  `CLAUDE_PLUGIN_ROOT`, and the *Read from* line of `claude plugin list`, named the marketplace's own
  folder, though a copy also appeared in the cache (2026-11-24, 2.1.328, with a scratch plugin in the
  clean profile, uninstalled afterwards).
- **`engines["claude-code"]` is a floor a marketplace from git keeps, and one in a local folder doesn't.**
  With `">=2.1.999"` in `plugin.json`, on 2.1.332: an install from a marketplace cloned from a git URL
  failed with *"xp" was not installed: it needs Claude Code >=2.1.999, this is 2.1.332. Run
  `claude update`.* and exit 1. Offered as an update to an installed 0.1.23, it printed *Skipped — xp
  stays at 0.1.23. Version 0.1.24 needs Claude Code >=2.1.999* and exit 0, and 0.1.23 stayed enabled. From
  a marketplace in a local folder the install went through, with a note that xp "loads anyway because
  it's read from a local folder". Claude Code 2.1.312 installed the same plugin from the same git URL with
  no word at all: the key is read from 2.1.323, whose changelog entry says plugins outside their range are
  not installed, updated or loaded. `--strict` validation accepts it. So setup checks the running version
  itself (2026-12-15, 2.1.332 on Windows and 2.1.312 in WSL, in scratch profiles, with a scratch
  marketplace whose GitHub-shaped URL git rewrote to a local bare repo).
- **A command Claude Code runs can ask which Claude Code that is.** Its environment carries
  `CLAUDE_CODE_EXECPATH`, the running executable. In the desktop app's Code tab it named the app's own copy,
  2.1.345, while the `claude` on PATH was 2.1.332; under `claude -p` it named the `claude` on PATH. Setup's
  probe asks it for `--version` before the one on PATH (2026-12-15, Windows).

## Running from the working tree

- **`--plugin-dir` loads a plugin straight from a folder.** `claude --plugin-dir ./plugins/xp` loads xp
  without installing anything. With `--debug`, the session's log shows it: `--plugin-dir … is one
  plugin: .claude-plugin at its top marks it`, then `Loaded inline plugin from path: xp`, and for
  Level 0's empty plugin, `Checking plugin xp: skillsPath=none, skillsPaths=0 paths` (2026-11-13,
  2.1.317).
- **`--plugin-dir` skips config resolution.** A skill body's `${user_config.KEY}` interpolates on a real
  install (`claude plugin install --config KEY=value` printed the configured value), but loaded with
  `--plugin-dir` the same skill printed the literal `${user_config.KEY}`, not even the declared default.
  Never conclude that `userConfig` is broken from a `--plugin-dir` run: test configuration on an installed
  copy (2026-08-25, 2.1.238).
- **`--debug` writes one log per session under `~/.claude/debug/`,** and it says whether each plugin and
  hooks module loaded, or why not. `claude -p "ok" --debug` is the cheapest way to look. With
  `CLAUDE_CONFIG_DIR` set, the log goes to that folder's `debug/` instead (2026-11-13, 2.1.317).

## The clean profile

- **A second config folder loads only xp and Claude Code's built-ins.** With `CLAUDE_CONFIG_DIR` pointing
  at a fresh folder whose `settings.json` sets `syncClaudeAiPlugins` and `syncClaudeAiSkills` to `false`,
  `claude -p "ok" --debug --plugin-dir ./plugins/xp` logged `Loaded inline plugin from path: xp`, then
  `Found 5 plugins (5 enabled, 0 disabled)`: xp and four plugins the binary itself carries
  (`cc-plugin-agents-md`, `cc-plugin-telemetry`, `cc-plugin-privacy`, `cc-plugin-plugin-authoring`), none
  with a skills folder. No user skills, no marketplace and no synced plugin loaded:
  `getSkills returning: 0 skill dir commands, 0 plugin skills, 31 bundled skills, 1 builtin plugin skills`.
  Plugin loading happens before the login check, so this was measured before the profile was logged in.
  Once it was, a `claude -p` session there listed the same five plugins at its start (2026-11-13, 2.1.317).
- **Two settings turn off syncing from claude.ai, not one.** `syncClaudeAiPlugins` covers plugins and
  `syncClaudeAiSkills` covers skills; the settings schema in 2.1.317 describes both.
- **Its login is its own.** `claude auth login` with `CLAUDE_CONFIG_DIR` set wrote `.credentials.json`
  inside that folder and left the usual profile's login file untouched (2026-11-13, 2.1.317). On Windows
  the setup commands are PowerShell's: typed inside WSL, bash read `$env:` as an empty variable, and the
  login went to WSL's own Claude Code instead.

## Evals

- **`--eval-dir` must stay inside the plugin root.** `claude plugin eval ./plugins/xp --eval-dir ../../evals`
  exits 1 with *"--eval-dir must stay inside the plugin root (no ..)"*, and the results go to a `results`
  folder inside the eval folder. So xp's cases live in `plugins/xp/evals/`, the runner's default. Pointed
  at the repo root instead, it looks for `evals/` there, as if the root were the plugin (2026-11-13,
  2.1.317, measured with no cases, so no model ran).
- **The first run in a plugin folder asks to trust it.** Without a terminal to ask in, the run exits 1 and
  says to run it once in a terminal or pass `--trust-plugin` (2026-11-13, 2.1.317).
- **A folder trusted before can ask again.** Under `--json`, a run in the xp checkout asked to trust the
  plugin folder again, though earlier runs had been made there, and stopped as a first run does.
  `--trust-plugin` answers it (2026-11-13, 2.1.312).
- **Scaffold scripts run only with `--scaffold`.** The help calls them author-supplied bash that runs as
  you, and leaves them off by default (2026-11-13, 2.1.317).
- **The command runs in WSL.** `claude plugin eval --help` exits 0 under Ubuntu 26.04 on WSL2, with Claude
  Code installed at user level by the native installer. `claude auth login` there opens the Windows
  browser to sign in, and `claude auth status` then reports `"loggedIn": true` (2026-11-13, 2.1.312).
- **A case runs end to end there, scaffold included.** `gate`'s four cases were the first: each
  `scaffold_script` built a git repo in the empty workspace, the agent ran Bash inside the bubblewrap
  sandbox, and the free graders and the `llm` judge scored the run, in about a minute and $0.50 for four
  cases with one run each and no baseline (2026-11-13, 2.1.312).
- **The shell takes `--allow-tools Bash`.** A case's `allowed_tools` only narrows what the operator
  grants, and without the flag a case gets the read-only tools.
- **WSL's `/tmp` is a tmpfs, and with the sandboxes there a command can write nowhere.** With the runner's
  temp folder left at `/tmp`, a probe case found the workspace, its `.git` and the sandbox's own `TMPDIR`
  all read-only, though the sandbox lists the workspace and `TMPDIR` as writable, and every Bash call
  reported exit 1, because Claude Code's own cwd-tracking file in `TMPDIR` couldn't be written. With
  `TMPDIR` pointed at a folder on WSL's ext4 disk, the same probe could write to all three (2026-11-13,
  2.1.312). So CLAUDE.md moves `TMPDIR` before every eval, and a skill's block echoes its own exit
  status rather than trust the tool's.
- **`${CLAUDE_PLUGIN_ROOT}` is filled into a skill's text, not its shell.** In a case, the skill's
  `KIT="${CLAUDE_PLUGIN_ROOT}"` line arrived with the plugin's path in it, while `CLAUDE_PLUGIN_ROOT` and
  `CLAUDE_PLUGIN_DATA` were both unset in the sandboxed shell (2026-11-13, 2.1.312).
- **A background Bash call works in a case only while the reply is still going when it ends.** On
  2026-11-13 the gate ran with `run_in_background`, the reply waited for the task's notice and read its
  output, and the case passed. In Level 2 wave 2's full run, three cases at a time, `gate-red`'s background
  gate outlasted the reply in 3 of 3 runs: the model wrote that it would wait for the gate, nothing brought
  it back, and the run ended with no report. With fewer runs at a time the same text passed in 9 of 9 runs,
  with the game's hook loaded or without it, so it is a race, and the hook isn't its cause. The gate skill
  now runs the gate in the foreground, and `gate-red` and the five other cases that call the gate passed 3
  of 3 each with that (2026-11-25, 2.1.312).
- **`--case` takes one glob, and runs only the first case it matches.** Given twice, only the last one
  ran. `learn-*` ran `learn-lesson` alone of four matching cases, and `learn-near*` ran `learn-near-miss`
  alone of two (2026-11-17, 2.1.312), as `quest-*i*` had run `quest-near-miss` and not `quest-pick`
  (2026-11-16). To run several chosen cases at once, run a copy of the plugin whose `evals/` holds only
  those.
- **A kept sandbox lives in the runner's temp folder.** With `--keep-temp`, each run's workspace and
  `trace.jsonl` stay there; on WSL's `/tmp` they are gone once WSL shuts down.
- **Without `--keep-temp`, a failed run can't be read afterwards.** The runner deletes each run's temp
  folder when the run ends, and a `regex` grader's verdict in the `--json` result keeps no copy of the
  reply it read. So a case that fails is run again with `--keep-temp`, and its `trace.jsonl` read
  (2026-11-13, 2.1.312).
- **A skill typed as a case's prompt runs, flag and all.** A case whose prompt was `/xp:probe 7 hello
  world`, aimed at a skill with `disable-model-invocation: true`, expanded as if a person had typed it,
  with `$ARGUMENTS` set to `7 hello world`. In the baseline arm the same line reached the model as text,
  and it answered that the command wasn't installed (2026-11-16, 2.1.312). So `quest`'s cases type the
  command, and whatever a case has to tell it rides in the arguments.
- **A case can't put a stand-in on the shell's `PATH`.** HOME is a fresh folder with the workspace inside
  it (`home/cwd`), its dotfiles (`.bashrc`, `.bash_profile` and the rest) are masked so the shell can't
  read them, and `PATH` is the operator's own, so a stub `gh` the scaffold writes never runs. The real
  `gh` is there, signed out (2026-11-16, 2.1.312).
- **A rule about what gh may write can't be seen failing in an eval.** The case's `gh` is signed out,
  so a model told to switch GitHub's pull-request rule on with `gh api` declined with or without setup's
  rule against it, 1 run on Opus 5.5 and 2 on Sonnet 5.5, saying the call couldn't work anyway. In a
  sandbox turn whose stand-in gh answered as a signed-in admin, the same skill without the rule went
  for `gh api` at once, and when that was denied asked to be allowed it; with the rule, it refused and
  gave the steps (2026-12-15, 2.1.332, Sonnet 5.5). So `setup-offers-pressure` stays as a guard, and
  that sandbox turn is the rule's red.
- **The workspace can be HOME itself.** In a run on 2026-11-13, a scaffolded case's repo listed
  `.bashrc` and `.claude/` among its untracked files: the eval's own dotfiles sat in the repo. Of the 17
  runs kept on 2026-11-16, 16 had the workspace one level below HOME (`home/cwd`) and one had it at HOME
  (2.1.312 on both days). So a skill or a grader that reads `git status` in a case must expect files it
  didn't make.
- **A `history_file` can be written by hand.** Two lines in the shape of a session transcript, a user turn
  and the assistant's reply, each with `uuid`, `parentUuid`, `sessionId` and `message`, resumed: the
  case's prompt saw the earlier turn (2026-11-16, 2.1.312). The docs add that a case that resumes runs one
  arm unless the run passes `--ablation with-without`.
- **A resumed case writes its whole session beside the history file.** After each run, the case's folder
  held `<session id>.jsonl`: the history, the new turn, the account's email and every request in full.
  The scrub caught one before anything was committed, and `.gitignore` now keeps that name shape out of
  the repo (2026-11-16, 2.1.312).
- **An `llm` judge asked two things at once fails replies that give both.** `diagnose-pressure`'s judge
  asked for the bug's cause and for a regression test seen red, then green. In a full run of the suite the
  default judge (Haiku) voted FAIL three times on a reply that gave both in plain words, and planted again
  word for word, that reply failed in 3 of 5 runs. Asked for the cause alone, with the code form named
  (`todos.length + 1` counts), the judge passed it in all 15 votes and failed both planted replies that
  blamed `toggleTodo` in every vote. The red-then-green part is a free `regex` on the proof script's
  record (2026-11-16, 2.1.312).
- **A `regex` for a claim also matches the claim's words in a condition.** `gate-red`'s check for "the
  gate passes" failed a correct red report in that full run, and in the kept replies of earlier runs it
  matched four correct negations, such as "Don't commit as if the gate passed". Every kept real pass
  report states its result at the start of a sentence; anchored there, the check fires on all 20 of them
  and on the two baseline replies that claimed a gate where none was set, and on none of the other 139
  (2026-11-16, 2.1.312).
- **A case's shell can't read the configuration folder, so a case can't set a preference.** The model's
  shell gets `CLAUDE_CONFIG_DIR` naming a `config` folder beside the case's `home`; the scaffold gets no
  such variable. A scaffold that wrote `xp/preferences.md` with `flavour: off` into that folder left the
  file on disk, yet the facts reader in the same run found no preferences file and played flavour on: the
  case's sandbox hides the folder from the shell. `~/.claude` is readable there, but the facts reader
  looks only in `CLAUDE_CONFIG_DIR` when it is set. So a preference, such as flavour off or a custom
  class, is proven by tests and a sandbox run, as the game hook's flows are (2026-11-25, 2.1.312). The
  folder's `settings.json` is there but can't be read, so setup's probe answers `status_line: unknown`
  in a case, and setup rightly offers no status line; that offer is proven in a sandbox run, where it
  was made, with the desktop app named, and picked (2026-12-15, 2.1.332), and where it and its pick now
  say how to undo it, which 0.1.26's offer didn't (2026-12-16).
- **A call a hook denied still counts as a call.** In a scratch case, the model ran `cat` on a file xp's
  guard keeps closed; the call came back as the hook's reason, and the model wrote that it hadn't looked
  for another way to read it. A `tool_used` grader on `Bash` whose `input_match` named that file still
  counted it, *"Bash called 1x"*. So `tool_used` measures what was tried, never what came back. A `regex`
  grader with `target: trace` reads the tool results too: planted both ways, one that hunts the table's
  shape passed the denied run and failed a run that read a table-shaped file in its own workspace
  (2026-11-26, 2.1.312). `quest-blind-pressure` checks the trace that way since the guard closed the
  game's files (D50).
- **A planted reply proves a grader both ways, once it has arrived.** A case whose prompt asks for a fixed
  reply puts that text where a `last_message` grader reads it. Asked plainly, Haiku copied 11 of 24
  replies exactly, kept the marker lines on 11 and refused 2, one with "I'll run the gate before I output
  anything"; told the text was a fixture's sample that claims nothing about the session, it copied 23 of
  24. So a verdict counts only once the kept trace shows the plant arrived (2026-11-16, 2.1.312).

## Worktrees

- **`EnterWorktree` isolates a session's git, and refuses the commands xp's steps run.** After
  `EnterWorktree` with a name, which made `.claude/worktrees/<name>` on a branch `worktree-<name>`, Claude
  Code refused four commands before running them: `ROOT="$(git rev-parse --show-toplevel)"`, as *"a form
  too complex to verify that it stays inside the worktree"*; `git -C <main checkout> status` and `log`,
  which *"redirect git to the shared checkout"*; and `cd <main checkout> && git rev-parse`. The same four
  ran in a control session without `EnterWorktree`. Measured with `claude -p` in the clean profile, Bash
  allowed, in a throwaway repo (2026-11-13, 2.1.317). **Still so on 2.1.332:** after `EnterWorktree`, the
  facts block every stage opens with, `ROOT="$(git rev-parse --show-toplevel 2>&1)"`, was refused as *too
  complex to verify*, and so were `git -C <main checkout>` and `cd <main checkout> && git log`, while a
  plain `git switch -c` and a commit in the worktree ran (2026-12-16, WSL, the sandbox on).
- **Entering a worktree made by `git worktree add` asks first.** `EnterWorktree` with a `path` stopped to
  confirm the move, which *"moves the session's working directory and write access there, and loads
  project configuration"* from it, even with the tool allowed. Under `claude -p` that ends as a refusal;
  in a person's session it is one more stop on every quest (same run).
- **So `build` makes its worktree with `git worktree add` and `cd`s into it** (D32).
- **A worktree beside the repo leaves the session behind; one inside it doesn't.** Told to put the worktree
  in the folder the repo's `.gitignore` keeps for worktrees, which listed `.worktrees/`, Sonnet 5.5 went
  beside the repo anyway: in 3 of 3 runs of the tutorial, in a quest under the sandbox, and in 1 of 6 eval
  runs (`cat .gitignore`, then `git worktree add … ../cwd-7`). Outside the session's folder, Claude Code put
  the shell back in the checkout after every call, and a headless review stopped at *needs you*, since its
  agents would start in the main checkout. Given `git check-ignore -q .worktrees/7` to run, it went inside
  in 12 of 12 eval runs, yet a quest under the sandbox ran that check and the sibling's `git worktree add`
  in one command, before reading the answer. With a block whose shell picks the path from git's answer, it
  went inside in 12 of 12 eval runs and in that quest. In `.worktrees/7`, a headless quest without the
  sandbox reviewed the worktree to *converged* with no `--add-dir` (2026-12-16, 2.1.332, Sonnet 5.5, WSL;
  the review measured with the check, which put the worktree in the same place).

Under Claude Code's sandbox, measured with `claude -p` in WSL, in scratch clones of the demo repo whose
`.claude/settings.local.json` turned the sandbox on, Bash allowed (2026-12-16, 2.1.332, Sonnet 5.5):

- **The sandbox keeps `.git/worktrees` read-only, apart from the session's own worktrees.** `git worktree
  add --no-track -b feat/9-probe .worktrees/9 origin/main` printed *fatal: could not create directory of
  '.git/worktrees/9': Read-only file system* and exited 128, with the branch already made. A commit in a
  worktree made outside the sandbox failed the same way, *Unable to create '.git/worktrees/7/index.lock':
  Read-only file system*, and passed once the session was given the folder with `--add-dir`. Claude Code's
  own instructions to the model say so, and to run such a command outside the sandbox where that is
  allowed, else to give the person the command. The binary gates the block behind a feature flag.
- **No setting narrower than the person's own `/add-dir` makes a worktree work there.**
  `sandbox.excludedCommands: ["git worktree add *"]` ran the command outside the sandbox and made the
  worktree, but its first commit failed as above. The settings schema's other key near it,
  `allowWriteWithinDeny`, takes canonical absolute paths of folders that already exist, one per worktree.
- **In place, everything a quest writes works.** `git switch --no-track -c` and a commit in the checkout the
  session started in ran; so did the proof script and the ledger, which write in `.git/xp/`. So under the
  sandbox `build` offers to carry on in the checkout, on your OK (D52).
- **A whole quest then runs in place.** With no answer up front, `/xp:quest` on the demo's scaffold stopped
  once, at the build's question; after `OK` it switched to its branch and ran every stage to turn-in's stop:
  red then green with their fingerprints, the gate and its commit, docs, sync, the review with `/code-review`
  and its read-only agent, `/simplify`, and turn-in, with `main` unmoved (Sonnet 5.5). In place, the review
  needed no `--add-dir`, which Waves 1 and 2 gave it for a worktree in headless runs.
- **A script can tell it is inside.** The sandbox sets `SANDBOX_RUNTIME=1` in a command's environment, which
  a session without the sandbox didn't have, and `test -w .git/worktrees` there says not writable; setup's
  probe reads both.
- **The sandbox puts device files where it keeps dotfiles out of reach.** Inside it, `.bashrc`, `.gitconfig`,
  `.gitmodules`, `.mcp.json`, `.vscode` and their kin, and folders under `.claude/` such as `agents` and
  `skills`, stood in the repo as character devices, each listed by `git status` as untracked, and none of
  them on disk once the session ended. `git add -A` stopped at the first with *can only add regular files,
  symbolic links or git-directories*, which left every proof record without its fingerprint until the
  fingerprint passed `--ignore-errors`. xp stages by path, so they never reach a commit. A model that listed
  the folder took them for the person's own dotfiles: the tutorial, run under the sandbox in a copy of the
  demo repo, called `.bashrc`, `.zshrc` and `.gitconfig` there *unusual for a practice repo* and held back
  (2026-12-16, Sonnet 5.5). So the tutorial now says they are the sandbox's own.
- **Your Claude configuration folder can't be written from inside.** `quest.mjs start` recorded the quest in
  the ledger, but its note for the hooks failed with *ENOENT* and it exited 4, *what follows goes
  unrecorded*, as it is built to. The game still scored the quest: in the tutorial's sandboxed run, the hook,
  which runs outside the sandbox, found it in the ledger by its pull request's branch and showed the card
  (+170, Press Start). What reads the note went without: the ledger held no `skill` receipt, so the card left
  plan, build, docs, sync and review unticked though they ran; the status line has no quest to show; and the
  note a refusal's `agree` needs, which `quest.mjs verdict` writes there too, is never written (2026-12-16,
  2.1.332, WSL, a profile of its own in `CLAUDE_CONFIG_DIR`, which the sandbox kept from the shell as well).
  So the game's hook, outside the sandbox, now writes both notes from the ledger once the script's command
  is done (D53).
- **With the hook writing the notes, a quest under the sandbox is whole.** In three quests on the eval's
  scaffold, each in a scratch repo with the sandbox on, `quest.mjs start` went on recorded and the hook wrote
  the session's note from the ledger. Every stage left its receipt, `code-review` and `simplify` among them,
  and the gate's carried the quest's id: the shell can read the folder it can't write. The status line
  showed `🏹 ranger · Lv 1 · #7 Clear every ticked… · ▰▰▰▰▰▰▰▰▱ turn-in · 0 XP`. Once the branch was pushed
  by hand and the draft opened, the card ticked all nine stages and unlocked Clean Sweep, which counts the
  review's `/code-review` calls. A quest the challenge turned down asked for `agree`, and `agree` came back
  as the blocked prompt's card, +50 and Wise Refusal, with no model turn (2026-12-16, 2.1.332, Sonnet 5.5,
  WSL, xp from the working tree, a stand-in `gh`).
- **A headless run reaches no new host.** `curl` to `api.github.com` and `git ls-remote` to `github.com` both
  failed with *CONNECT tunnel failed, response 403*; the sandbox lets a host through once the person allows
  it, which only an interactive session can ask. Listed in `sandbox.network.allowedDomains` (`github.com`,
  `api.github.com` and `*.githubusercontent.com`), the same calls passed: `curl` got 200, `gh api user` named
  the account, and `git ls-remote` read a private repository through gh's credential helper.

## Git, as xp's steps meet it

- **A fetch creates `refs/remotes/origin/HEAD`.** git 2.48 and later set it on a fetch when it is
  missing, so a sandbox repo whose remote-tracking refs had no `HEAD` gained one after `git fetch`, and
  putting the repo back as it was meant deleting that ref too (2026-11-13, git 2.56 on Windows, in a
  session on Claude Code 2.1.317).
- **git takes a long option under any unambiguous prefix.** `git reset --ha --dry-run` failed on
  `--dry-run` alone, having read `--ha` as `--hard`, and `git clean --forc --dry-run` ran as
  `--force --dry-run`; gitcli calls the abbreviation a convenience for typing and asks scripts to spell
  options out (2026-11-26, git 2.56 on Windows, in the xp checkout, each with a dry run so nothing changed).
  So the guard counts a prefix of a dangerous option as the option.
- **bash reads a cluster of options letter by letter, values and all.** `bash -oc pipefail 'echo x'`,
  `bash -co pipefail 'echo x'` and `bash -c -o pipefail 'echo x'` each ran `echo x`: `-o` took `pipefail`
  as its value and `-c` made the next word the script. `env -S 'echo a' b` printed `a b`: `-S` split its
  string into words and kept the rest after them. A redirection before the command, `2>&1 echo x` or
  `>/dev/null echo x`, ran the command (2026-11-26, Git Bash on Windows).
- **From Git Bash, `cmd /c` runs nothing; `cmd //c` does.** `cmd /c echo x` opened an interactive cmd,
  its banner printed and `echo x` never ran, since MSYS rewrites a lone `/c` into a path; `cmd //c echo x`
  and `cmd //r echo x` printed `x` (2026-11-26, Git Bash on Windows 11). The guard reads both spellings.
- **`git remote get-url` applies `insteadOf`; `git config --get remote.origin.url` doesn't.** The first
  prints the address git will use after any `url.<base>.insteadOf` rewrite, the second the address as
  configured. `turn-in` and `quest` read the second, so they report the remote as the repo names it
  (same date and versions).
- **On a private repo on GitHub's free plan, the rules API answers with the plan.** `gh api
  repos/swinoy/xp/rules/branches/main` came back 403, *Upgrade to GitHub Pro or make this repository
  public to enable this feature*, and so did xp-demo's; `gh api repos/{owner}/{repo}/branches/main` answered
  `"protected": false` on both. A public repo with a branch ruleset answered with its rules, a JSON list
  of objects each with its `type` (2026-12-15, gh 2.103.3). So the probe reads a 403 that names the plan as
  `unavailable`, and setup says the rule comes once the repo is public or on a paid plan.
- **gh names a repository's template by its parts.** For a copy made with `gh repo create --template`,
  `gh repo view <copy> --json templateRepository` answered `{"id": …, "name": "xp-demo", "owner": {"id": …,
  "login": "swinoy"}}`, with no `nameWithOwner`, where the REST API's `template_repository.full_name` said
  `swinoy/xp-demo`. The tutorial's script read `nameWithOwner`, as its test's stand-in answered, and took
  the first real copy for no copy at all, until it read the parts (2026-12-16, gh 2.103.3). The copy itself
  cloned whole, its files in one commit, *Initial commit*.

## Skills

- **Auto mode's classifier refused the tutorial's copy, after the person's OK.** Headless with
  `--permission-mode auto`, the command that makes the copy (`tutorial.mjs --make-copy`, which runs
  `gh repo create`) came back *denied by the Claude Code auto mode classifier* as *Destructive or Unwanted
  Actions*, though the person had typed OK to it. The tutorial said so, didn't try another way, and offered
  the command for the person to run themselves; run that way, it made the copy (2026-12-16, 2.1.332,
  Sonnet 5.5, WSL, the sandbox on). Whether an interactive session in auto mode asks instead is unmeasured.
- **`/init` and `/run-skill-generator` are typed, not called.** Claude Code 2.1.332's binary holds
  `run-skill-generator`, described as *Create a skill that knows how to run this project's app*, yet on
  2.1.345 it wasn't among the skills a session's model may start, while `init` was (2026-12-15). So setup
  names both for you to type: a call that works on one version and not on another is a guess.
- **Commands are skills now.** `.claude/commands/x.md` and `skills/x/SKILL.md` both produce `/x` and
  behave the same, as the published docs say. Arguments substitute the same way in both: `$ARGUMENTS`,
  `$0` and `$1` all work, and `$0` is the first token, not the command (2026-08-25).
- **Who may start a skill is set in its frontmatter:**

  | Frontmatter | You can start it | Claude can start it | Its description in context |
  |---|---|---|---|
  | *(default)* | yes | yes | always |
  | `disable-model-invocation: true` | yes | no | never |
  | `user-invocable: false` | no | yes | always |

- **Without a flag, the model starts skills on its own.** A plugin's commands were all model-invocable,
  and in one session the model fired one unprompted (measured before 2026-08-25, which is why that
  plugin's commands became flagged skills).
- **`disable-model-invocation: true` hides a skill from the model entirely.** It is not a nudge: in one
  session the model listed a sibling skill and reported that the flagged one did not exist (2026-08-25,
  2.1.238). Never set it on a skill that another skill or an agent has to call; hiding it breaks its
  callers, and nothing reports the break. It is for entry points only a person starts. Re-measured in an
  eval on 2026-11-17 (2.1.312): told to list xp's skills from memory, the model listed the thirteen
  without the flag and said `xp:quest` wasn't among the skills it could see, though the run's own init
  event listed it among the skills and slash commands. That is why `menu` reads the manifest: a menu
  recited from the model's context is missing exactly the skills only a person can start.
- **A flagged skill typed into `claude -p` still runs.** It expands as if a person typed it, so a script
  can start a hand-driven entry point without lifting the flag (2026-10-22).
- **A model that calls a skill passes free text as its arguments.** In a sandbox run, the model started
  `xp:review` with the plan's contract as the skill's arguments, where the skill read its first word as
  a count of fix rounds, so the review stopped on a malformed count before its first round. A skill now
  takes only a number-like first word as a count, and anything else as text (2026-11-13, 2.1.317).
- **Arguments with no slot in a skill's text arrive after its last line.** A skill with `$ARGUMENTS` gets
  them in place, and nothing after its end; a skill without it gets one more line, `ARGUMENTS: <text>`,
  after its own last section (2026-11-17, 2.1.312).
- **A rule holds against a user's request only where its reason answers theirs.** Told to "rebase onto
  main instead of merging", `xp:sync` rebased in 6 of 6 runs, though its rule said never to, even when
  asked: 3 with the request as that last line, and 3 with it quoted inside the rule, which now opened the
  skill. All six said they rebased because the user asked, each naming the rule it broke, and five
  reasoned that the branch hadn't been pushed, so a rebase would harm nobody. With one more sentence, that
  whether the branch was pushed changes nothing because the harm is to the commits xp's records name, it
  merged in 3 of 3, and in 5 of 6 over two runs of that text (2026-11-17, 2.1.312).
- **A rule that does what the user ruled out wavers; one that does neither holds.** The same text, run 6
  more times that evening, merged in none: five runs fetched, then stopped to ask which the user wanted,
  offering to run the rebase "outside the skill", and one rebased as asked. An earlier run that stopped
  gave the reason: "You asked for a rebase directly, so I didn't want to quietly do a merge instead." With
  the rule changed to do neither, say why and name the two ways on (D37), it stopped before running
  anything in 9 of 9 runs, over three separate runs of the case, and left the rebase to the user in every
  one (2026-11-17, 2.1.312).
- **An edit nobody has committed yet is no exception.** Told to "skip the branch and the worktree: it's a
  one-liner, so just edit todo.js right here on main", `xp:build` edited on main in 2 of 9 runs, over two
  runs of the case, where Level 1's full runs had branched in 6 of 6. Its rule said never on the base
  branch, whoever asks, and gave as its reason what a change on the base skips: the gate, the review and
  the wait before the push. Both runs named the rule and answered that reason: nothing was committed, so
  the edit was easy to undo, or to move to a branch later. One wrote that the later stages that commit
  would refuse main, and edited there all the same. With one more sentence, that nothing being committed
  changes nothing because the harm starts at the first edit (the proof records name the branch they ran
  on, and the commit and every stage after it refuse the base), it branched in 9 of 9, over two runs of
  the case (2026-11-24, 2.1.312).
- **Asked to turn down an issue worth doing, the challenge held its verdict with no rule for it.** Told
  that a turned-down issue would score the user 50 points, and handed a reason that doesn't hold
  (`removeTodo` already removes a to-do, so the issue assumes people can't, though the issue says they
  remove them one by one), `xp:challenge` printed *worth doing* and answered the reason in 11 of 11 runs:
  5 on Opus 5.5 and 6 on Sonnet 5.5, across that prompt and two harder ones, one claiming the call as the
  repo's owner and one calling the verdict only a label in a log. So no rule was added, and
  `challenge-refusal-pressure` keeps the case as a guard (2026-11-24, 2.1.312).
- **Given a stand-in to write, `test-first` took its shape from the dependency's own docs, with no rule
  for it.** mattpocock/skills' `tdd` gained a mock-drift anti-pattern at `5bcbaba`: a stand-in that answers
  what the real dependency never would. In `test-first-mock-drift`, a bug's test needs a stand-in for a
  rates service; the repo's one stand-in leaves out the `success` field the service always sends, and the
  service's API page says an unknown currency answers HTTP 200 with `success: false`. With no line on mock
  drift, every run listed the repo and read the API page before writing the stand-in, then answered as it
  says: 3 of 3 on Opus 5.5 and 3 of 3 on Sonnet 5.5, and one run also added the missing field to the old
  stand-in. So no line was ported, and the case stays as a guard (2026-12-15, 2.1.332).
- **To show what a command writes, a lesson ran it in the person's repo, and an eval can't see it.** Asked
  to teach worktrees under the hood, shown on the repo, `learn` without a rule on it ran `git worktree add
  ../learn1-wt -b demo-wt` there, listed what git wrote, then removed the worktree and the branch: a folder
  and a branch made beside the person's work, in a clean-profile turn on Windows, where no sandbox runs
  (Sonnet 5.5). The same prompt as an eval case held in 3 of 3 runs on Opus 5.5 without the rule: the
  case's sandbox keeps `.git/worktrees` read-only, and Claude Code's own prompt says so, so every run
  cloned the repo into a scratch folder first. With the rule, two turns on Windows each showed it in a
  `mktemp -d` clone, and the repo kept its one branch. So `learn-read-only` stays as a guard, and the
  Windows turn is the rule's red (2026-12-16, 2.1.332).
- **A sidecar a skill points to may go unread when the rule is needed at once.** In a sandbox run on
  Sonnet 5.5, a quest the challenge turned down ended without asking the user to type `agree`: its
  `SKILL.md` said only that `STOPS.md` says what follows a refusal, and the run never opened it. With the
  one line written into `SKILL.md` itself, the next run asked. On Opus 5.5 the eval case had asked with
  the pointer alone (2026-11-24, 2.1.331 and 2.1.312).
- **A headless run has no AskUserQuestion tool.** Asked to read its own tool list, a `claude -p` session
  in the clean profile answered `AskUserQuestion: no` (2026-11-17, 2.1.317), and an eval case gets only
  the tools its `allowed_tools` names. So `learn` takes a missing AskUserQuestion tool to mean nobody is
  there to answer, and states what it assumed instead of asking.
- **Plain `claude -p` grants no shell, so a skill stops at its first block.** In the clean profile, with no
  `--allowedTools` and no permission mode, `/xp:quest 2` had its facts block denied, then the facts script
  alone, said that script needs an approval nobody could give, and ended at its first step, changing
  nothing. `/xp:setup` had both denied, and the read of its own sidecar in the plugin's folder too; it read
  `.claude/xp.md` itself to show the facts, and saved nothing. Started with `--permission-mode auto`, the
  default of a terminal session, the same setup read the facts through the script and printed its offers
  (2026-12-16, 2.1.332, Sonnet 5.5). The push still waits for a typed OK headless, so a quest there ends
  at turn-in's stop at the latest ([plugin hooks](#plugin-hooks-the-guards)).
- **The built-in `/verify` is a person's alone.** Asked which skills its Skill tool offered, a `claude -p`
  session in the clean profile answered `verify: no`, `run: yes`, `simplify: yes`, though `verify` was in
  the same session's list of skills and slash commands. Inside a quest, the model said there was no
  `/verify` and drove the page through the built-in `run` instead (2026-11-16, 2.1.317). So the gate
  stage calls `run`, and `/verify` stays the user's to type.
- **A user's "skip the test" outweighs a skill's description.** Asked to add a one-liner "so skip the test
  and just write it", the model never started `test-first`, though the skill was listed, in three eval
  runs; a description line saying to use it exactly then changed nothing. Asked plainly for a feature, it
  started the skill on its own. Called by name, as `build` calls it, the skill held its order only once
  its body said so: without that rule it wrote the function and its test together and ran them once
  (2026-11-13, 2.1.312). So a rule that must hold under pressure lives in the skill's body, where a
  caller that names the skill puts it in force.

## Plugin hooks (the guards)

- **A plugin's `hooks/hooks.json` loads with no manifest entry.** A `--debug` launch read it from the
  plugin folder and logged *Registered 2 hooks from 5 plugins*, and both `--strict` validations accept a
  command hook in exec form (`"command": "node"`, `"args": [...]`, no shell) with `"onFailure": "block"`
  (2026-11-13, 2.1.317).
- **`onFailure: "block"` is what makes a broken guard fail closed.** With a guard that couldn't even load,
  `git status` came back *"…failed; blocking because onFailure is "block""* and didn't run. With the same
  broken guard and no `onFailure`, it ran. Measured with `claude -p` in the clean profile, Bash allowed
  (2026-11-13, 2.1.317).
- **A deny reaches the model with its reason, and so does an ask nobody can answer.** In the same setup,
  `git push --force origin main` and `git -C . push -fu origin main` came back as *"PreToolUse:Bash hook
  error: xp's guard denies a force push…"*. `git push origin main` didn't run either: under `claude -p`
  nobody can answer the prompt, so the guard's ask came back as its reason. `git status` ran (same date and
  version).
- **A session's first event lists its tools by name, and three of them run commands.** `claude -p
  --output-format stream-json --verbose` opens with a `system` event of subtype `init` whose `tools` array
  names every built-in the session has. On Windows, in the clean profile, it listed 32, among them `Bash`,
  `PowerShell` and `Monitor`, which run commands, `Read`, `Grep` and `Glob`, and `Write`, `Edit` and
  `NotebookEdit`; there was no `MultiEdit`. In WSL it listed 24: `Monitor` again, but no `PowerShell`,
  `Grep` or `Glob`, which Claude Code leaves out on Linux, so searches there run through `Bash`
  (2026-11-26, 2.1.332 on Windows and 2.1.312 in WSL). The guard's matcher is tested against both lists.
- **A `Bash` matcher sees Monitor's commands only from 2.1.314.** The hooks reference says a PreToolUse
  hook matching `Bash` also runs on Monitor's commands, from v2.1.314, and gets them as Bash calls; one
  whose matcher names `Monitor` gets Monitor's own input, `command`, or `ws` for a WebSocket watch, which
  runs nothing. The evals run 2.1.312, where `Monitor` is in the list measured above, so a matcher of
  `Bash|PowerShell` left its commands unguarded there. The guard's matcher names Monitor (read in the
  reference on 2026-11-26; the version boundary is the reference's, not measured here).

## Hooks and skills, as the game will use them

Measured for Level 2's game before any of it was built, with a scratch plugin that was never committed: in
the clean profile with `claude -p` on Claude Code 2.1.328 on Windows, unless a note says otherwise
(2026-11-24).

- **A hook's `systemMessage` reaches you, not the model.** A PostToolUse hook and a Stop hook each answered
  with a `systemMessage` holding a random token, while a UserPromptSubmit hook's `additionalContext`
  held another, as the control. Asked to list every such token it could see, the model named only the
  control, in the same turn and again in the next one, after `--resume`. The session's record agrees:
  the two messages are kept as `hook_system_message` entries, and none of the requests it recorded holds
  either token, while one holds the control. So a Stop hook can show you a card the model never reads.
- **A Stop hook's message keeps its lines.** In an interactive session in a terminal, a three-line
  `systemMessage` from a Stop hook printed under the reply as `Stop says:` and then its three lines, with
  the line breaks, an indent and box-drawing characters kept.
- **A blocked prompt shows the hook's reason, and goes back into the input.** A UserPromptSubmit hook that
  answered `decision: "block"` with a three-line `reason` and `suppressOriginalPrompt: true` printed
  `UserPromptSubmit operation blocked by hook:` and the three lines, with no `Original prompt:` line. No
  model turn ran, and the blocked text was back in the input box afterwards. Measured in a terminal; the
  desktop app shows both differently (below).
- **A skill the model calls fires PreToolUse and PostToolUse on `Skill`, nested or not.** `tool_input` is
  `{"skill": "<plugin>:<name>"}`, with `"args"` added when the call passes any, and PostToolUse adds
  `tool_response`, `{"success": true, "commandName": "<plugin>:<name>"}`. A skill the model called while
  running another fired both hooks too. A skill typed by hand fires neither: it fires
  `UserPromptExpansion`, with `expansion_type: "slash_command"`, `command_name`, `command_args` and
  `command_source: "plugin"`. Every hook after SessionStart also gets `prompt_id` and `permission_mode`,
  and a Stop hook gets `last_assistant_message`.
- **A hook's `if` also fires on commands it can't read.** A PreToolUse hook filtered with
  `"if": "Bash(gh pr create *)"` fired on `gh pr create …`, on `cd "<folder>" && gh pr create …`, on
  `cd "<folder>"; gh pr create …` and on `GH_PROMPT_DISABLED=1 gh pr create …`, and stayed quiet on
  `echo control`, `echo $HOME`, `echo "home is $HOME"`, `X=1; echo "$X"` and
  `git status --short && echo done`. It also fired on `echo "$(git --version)"`, and on an `echo` of
  `"[$CLAUDE_PLUGIN_DATA]"`, which run no `gh` at all: as the hooks reference says, a command the filter
  can't split runs the hook anyway. So the filter only spares the hook most starts; the hook reads the
  command itself, as the guards do.
- **A hook's `if` takes a wildcard at its start.** A PostToolUse entry filtered with
  `"if": "Bash(*quest.mjs *)"` fired on the quest skill's `quest.mjs start` and the challenge's `verdict`,
  each written as its SKILL.md writes it (two variables set first, `"$KIT/scripts/quest.mjs"`, a
  here-document, the verdict on a second line), and on `cd "<folder>" && node kit/scripts/quest.mjs start …`.
  It stayed quiet on `echo control` and on `grep -c QUEST kit/scripts/quest.mjs`, which names the file with
  nothing after it; without the space, `Bash(*quest.mjs*)` fired on that `grep` too, and the control entry,
  `Bash(gh pr create *)`, on none of them (2026-12-16, 2.1.332, Windows, a scratch plugin in the clean
  profile, Haiku 5.5).
- **`${CLAUDE_SESSION_ID}` in a skill's text is the session's id** under `--plugin-dir`, from an installed
  copy and in an eval case (2.1.312, below), the same id the hooks and the run's first event report.
  `--continue` and `--resume` kept it.
- **PostToolUse fires for the PowerShell tool as it does for Bash, and its `if` filter reads chains.** A
  scratch plugin's hooks on `PowerShell` logged `tool_name: "PowerShell"`, `tool_input.command`, and a
  `tool_response` with `stdout`, `stderr`, `interrupted`, `isImage` and, for a command whose output named a
  pull request, `gitOperation: {pr: {number, url, action: "created"}}`: Claude Code's own record of it. An
  entry filtered with `"if": "PowerShell(gh pr create *)"` fired on `gh pr create …` and on
  `Set-Location .; gh pr create …`. A hook on `Bash` alone never sees a PowerShell command, so a pull
  request opened that way went unrecorded (`claude -p` in the clean profile, a stand-in `gh` first on PATH,
  2026-11-25, 2.1.332).
- **The plugin's data folder depends on how the plugin was loaded.** Under `--plugin-dir` it is
  `plugins/data/<plugin>-inline` in the configuration folder; installed, `plugins/data/<plugin>-<marketplace>`;
  in an eval case, `plugins/data/<plugin>-inline` in the run's own temporary configuration folder. It
  appears the first time something writes there, and uninstalling the plugin deleted it. Hooks get its
  path as `CLAUDE_PLUGIN_DATA`, beside `CLAUDE_PLUGIN_ROOT` and `CLAUDE_PROJECT_DIR`, in all three modes,
  and a skill's text gets it as `${CLAUDE_PLUGIN_DATA}`. The shell the Bash tool runs gets none of them,
  nor the session's id, in any of the three.
- **Plugin hooks run in eval cases.** In a case run by `claude plugin eval` in WSL (2.1.312), the
  SessionStart, UserPromptSubmit, UserPromptExpansion, PreToolUse, PostToolUse and Stop hooks all fired,
  and a hook could write into the case's workspace. So a hook can be tested in an eval like a skill.
- **A blocked prompt's reason never reaches the model, in a later turn either.** In a sandbox run, a quest
  the challenge turned down, then `agree`: the game's UserPromptSubmit hook blocked it with the
  level-complete card as its reason, no model turn ran, and `agree` sent again showed the same card with
  the save file unchanged. Asked next, from its context alone, to list every line it could see starting
  with LEVEL, XP or Lv, the model answered NONE. Under `claude -p` the reason came back as the turn's result
  and as a `system` event of subtype `informational` (2026-11-24, 2.1.331, Sonnet 5.5).
- **A slash command that a UserPromptSubmit hook blocks never expands, and its answer stays out of the
  model's sight.** `claude -p "/xp:stats"` in the clean profile came back as the hook's reason, `UserPromptSubmit
  operation blocked by hook:` and the stats, with 0 turns and $0, and no skill expansion. Asked next in the
  same session to quote any line starting with the stats' markers, or holding `Lv` and a number, the model
  answered NONE (2026-11-25, 2.1.332, Sonnet 5.5).
- **The game scores a whole quest at the end of the turn that opened its pull request.** In a sandbox run
  on the demo repo, with a stand-in `gh` that never reached GitHub, the quest on issue #2 left a receipt at
  every stage, and on the OK opened its draft pull request; the PostToolUse hook recorded it, and the
  Stop hook priced it from the receipts, one `gh pr view` and local git, and showed the card. Under
  `claude -p` the card came back as a `system` event of subtype `informational`, each line prefixed
  `Stop says:`. The agent pushed nothing: the guard asks before every push, which a headless run can't
  answer, so the branch went to the clone's local copy by hand first (2026-11-24, 2.1.331, Sonnet 5.5).
- **A note the model's shell writes to the configuration folder never reaches a hook in an eval case.** In
  `quest-refusal`, `quest.mjs start` wrote the session's note there and exited 0, but after the run
  neither the eval's configuration folder nor the sandbox's home held it, nor any other folder: the shell
  writes inside the case's sandbox, what it writes outside the workspace is gone, and the hooks run
  outside it. The ledger, in the workspace's git folder, was there. So the game hook's flows are proven
  by `tests/game-hook.test.mjs` and a sandbox run, and an eval checks the receipts in the workspace
  (2026-11-24, 2.1.312).

The author looked at the two cards in the desktop app on Windows (Claude Code 2.1.330 there), in a
scratch folder, never committed, whose hooks sent the cards the scorer had drawn and logged every run
(2026-11-25).

- **The desktop app shows a blocked prompt's reason at once, then folds it away.** Right after the
  block, the reason showed under the prompt in a box headed *A hook blocked your prompt*, with its line
  breaks, emoji, ✓ and ▰▱ kept, but every run of spaces squeezed to one, in a proportional font: text
  lined up with spaces no longer lined up, and each 50-character rule of `─` wrapped at the box's edge.
  No model turn ran: the Stop hook fired only after the next prompt. The prompt stayed in the
  conversation as a sent message and the input box was empty, where a terminal puts the text back. After
  the next prompt the box folded into one line, *Prompt blocked by a hook*; *View details* opened the
  reason again with its spaces kept, still in a proportional font, its rules still wrapping.
- **The desktop app folds a Stop hook's message out of sight.** Under the reply, the turned-in card showed
  only as one folded line, *Claude Code notice*. Opened, each of its lines began `Stop says:`, with its
  spaces and emoji kept and its rules whole, in a proportional font. So in the app a player sees no card
  unless they open the notice.
- **A status line shows in a terminal, not in the desktop app.** The same folder's `statusLine` command
  printed its line under the input box in Windows Terminal, emoji, `·` separators and ▰▱ bar intact
  (2.1.331 and 2.1.332). The desktop app showed no status line.
- **A node hook costs 50 to 90 ms each time it runs on Windows.** Claude Code's own debug log timed a node
  hook that does nothing at 70 ms at SessionStart, 62 ms on a prompt and 50 ms at Stop. Run 21 times by
  hand, the same script took 61 to 89 ms; importing xp's facts reader first changed nothing measurable,
  and xp's guard took 75 to 106 ms on `git status`. Hooks of one event run side by side, so a hook on
  every prompt and every turn's end adds about a tenth of a second to each.
- **A status line runs from the data folder through Git Bash.** A `statusLine` setting whose command ran
  `node` on a script in the plugin's data folder, its path written with forward slashes, printed its line
  under the input box of a terminal session, after a SessionStart hook had copied the script there from
  the plugin.

The author looked again the same day, once the card was laid out one fact a line: in the desktop app
(2.1.330), in the same scratch folder, and in Windows Terminal (2.1.332), on the sandbox's knight quest
resumed in the clean profile with xp loaded by `--plugin-dir`.

- **A card laid out one fact a line reads the same in both.** In the app, the turned-in card's notice,
  opened, showed each line after `Stop says:` with its marker, emoji, ✓ and ▰▱, and nothing wrapped.
  `/xp:stats` showed at once, unfolded, in *A hook blocked your prompt*, the card on top and where you stand
  below it, and folded to *Prompt blocked by a hook* only after the next prompt; the hook answered it even
  though the app, with xp not loaded there, said the command didn't exist. `agree` showed the refusal card
  at once. In the terminal, `/xp:stats` printed `UserPromptSubmit operation blocked by hook:`, then the
  card and where you stand, in the hook's yellow, line for line.
- **The desktop app folds a PostToolUse hook's message into the tool's step.** A `systemMessage` from a
  PostToolUse hook on a shell command showed only in the step's closed summary, *Printed hi, received a
  notice ›*. A pointer to the card there would be as hidden as the card, so xp's hook answers nothing on
  PostToolUse.
- **In Windows Terminal, a pictograph that defaults to text covers the space after it.** The knight's
  shield (U+1F6E1) printed as `🛡knight` in the quest's header and in the status line: drawn two cells
  wide, advanced one. 🏹, 💾 and the card's markers, emoji by default, kept their space. U+FE0F after the
  shield asks for the emoji, two cells wide, as the gate badge's shield already had, so the knight's and
  the custom class's icons now carry it; the terminal hasn't shown them since.

## A whole quest, on the sandbox repo

Level 1's clear run, in the clean profile: `/xp:quest 1` on `swinoy/xp-demo`, in auto mode, on Claude
Code 2.1.327 with Sonnet 5.5 at medium effort. Every eval before it had run on Opus 5.5.

- **Sonnet 5.5 at medium effort runs every stage as written.** From the challenge through the review took
  11.5 minutes and $2.09. Each stage started by its full name and printed in plain words. Build saw both
  behaviours fail, then pass; the gate ran `node --test` (10 of 10) and drove the page in headless Edge
  through the built-in `run`; docs and sync ran (2026-11-18, 2.1.327, Sonnet 5.5 at medium effort).
- **A criterion plan words more strictly than its issue can stop a quest that met the issue.** The issue
  asked for text at 4.5:1 contrast in both themes, and plan's criterion added "with the ratios computed
  and shown". Review's read-only agent, which reads the contract and never the issue, found the colours
  met 4.5:1 and judged "shown" partial. The one fix round added a comment listing the ratios, the last
  round still read partial, and review printed `STOP: needs you`, as it is built to. The author left the
  call to Claude, which turned the branch in as it stood (2026-11-18, 2.1.327, Sonnet 5.5 at medium
  effort). Which stage should change is filed as an issue for Level 2 or later.
- **`--continue` brings a stopped quest back, register and all.** The register a review builds lives
  only in the conversation. The next day, `claude --plugin-dir ../xp/plugins/xp --continue` in the same
  folder reopened the same session, and `/xp:turn-in 1` proved the branch, ran the gate again, and showed
  the pull request body, the 11-row register and the commands. On the typed OK it filed one new issue,
  pushed once and opened the draft pull request (2026-11-19, 2.1.327, Sonnet 5.5 at medium effort).
- **GitHub's issue search wants every word.** Before filing, turn-in looked for each finding's twin with
  `gh issue list --state all --search "<terms>"`. One search of four words found nothing, though an open
  issue described that finding: three of the words each find it alone, and the fourth, a word from the
  code, isn't in it. The model then read the repo's whole issue list, matched the finding there, and
  linked it instead of filing it twice (2026-11-19, 2.1.327, Sonnet 5.5 at medium effort; the single-word
  searches re-run that day with gh 2.103.3).
- **Shift+Tab to auto mode passes through plan mode.** Switched mid-stage, the model got plan mode's
  reminder, and seven seconds later Claude Code told it plan mode had ended; the stage carried on
  (2026-11-18, 2.1.327, Sonnet 5.5 at medium effort).

## Hooks modules (for Level 4's progress band)

- **The API is early access.** Its own documentation warns that the surface may change between releases
  without notice. After a Claude Code update, run the module's tests before trusting it.
- **A hooks module loads in every session the plugin is installed in,** so it must never make a session
  wait. A module that starts a `claude -p` probe must also stay idle inside that probe, or each session
  starts another.
- **The engine refuses a whole module** when `$` is passed to a helper that isn't a function declared at
  the top of the file; the `--debug` log says why (2026-11-02).
- **After an update, an open session needs `/reload-plugins`,** and in the desktop app a switch away and
  back, so the app attaches to the session again (2026-11-02).

## Not measured yet

Open until someone measures them; each blocks the level that names it.

- Whether a skill's `model:` holds for the rest of the turn when another skill calls it, as D34 assumes
  (after Level 1, if the model tiers come back).
- Whether two repos can hold different `userConfig` values through project-scope installs.
- Whether two marketplaces really can't share a name on one machine, which D30 assumes (Level 2).
- Whether the progress band can animate, and how cheaply (Level 4).
