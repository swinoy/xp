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
  recorded).

The whole loop for an installed plugin, then: edit, bump `version`, validate both manifests,
`claude plugin update <plugin>@<marketplace>`, restart Claude Code.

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
  hooks module loaded, or why not. `claude -p "ok" --debug` is the cheapest way to look.

## Skills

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
  callers, and nothing reports the break. It is for entry points only a person starts.
- **A flagged skill typed into `claude -p` still runs.** It expands as if a person typed it, so a script
  can start a hand-driven entry point without lifting the flag (2026-10-22).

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

- Whether a skill's `model:` in its frontmatter is honoured when another skill calls it (Level 1).
- How `claude plugin eval` lays out a suite (Level 1).
- How to run Claude Code with only xp loaded, for evals and sandbox runs (Level 1).
- Whether two repos can hold different `userConfig` values through project-scope installs.
- Whether two marketplaces really can't share a name on one machine, which D30 assumes (Level 2).
- Whether the progress band can animate, and how cheaply (Level 4).
