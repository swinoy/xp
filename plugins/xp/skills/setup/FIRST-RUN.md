# First run: a repo with no facts yet

Read by `/xp:setup`, and by `/xp:quest` when its facts block printed `FACTS EXIT: 2`. No variable carries
over from that block: each block below opens by setting `KIT` and `ROOT` to the paths it printed after
`KIT:` and `ROOT:`. It ends by saving this clone's facts on one typed OK, and nothing before it writes
anything.

## 1 · What the exit-2 message said

Where it says `origin/<base> has a .claude/xp.md that this checkout lacks`, the facts exist already: say
so, and that pulling the base branch brings them. Stop: a second copy set up here would disagree with
the first.

## 2 · Look

```bash
KIT='<the KIT: path>'; ROOT='<the ROOT: path>'
OUT="$(node "$KIT/scripts/probe.mjs" --root "$ROOT" 2>&1)"; PROBE=$?
echo "PROBE EXIT: $PROBE"; echo "$OUT"
```

- **`PROBE EXIT: 127`**: Node.js isn't installed, and xp's scripts need it: version 22 or newer. Say so
  and stop.
- **Any other exit but 0**: quote it and stop.
- **`PROBE EXIT: 0`**: the rest is JSON. Every value is what git, gh or the files said; `unknown` is a
  look that failed and `none` a thing that can't exist here. Never fill one in yourself.

## 3 · What xp needs

From `must_haves`, print every one that isn't `ok` in two lists, each with its evidence, and one line
naming the rest as there:

- **I can fix** (`fix.by: xp`): each with the one command in `fix.run`.
- **You must do** (`fix.by: you`): each with its step, in `fix.step`.

An item with `blocks: true` stops setup until it is fixed. Ask once whether to run the commands under
*I can fix*; on yes, run each, then step 2 again. A `you` item that blocks, or a no, stops here with the
steps. An item with `blocks: false` doesn't stop the facts; say what it costs: without gh a quest can't
read its issue or open the pull request, and without issues no quest has an issue to play.

## 4 · The five facts, with where each came from

Print a table of fact, value and where it came from:

| Fact | Value |
|---|---|
| `gate` | The one candidate in `gate_candidates`. None, or several: question 1 decides |
| `base_branch` | `base_branch`, from origin's HEAD. Never asked |
| `queue` | `open`, every open issue, unless `queue_candidates` lists any: question 2. Where it is `unknown`, say why from `queue_note` |
| `protected_paths` | `protected_defaults`, always; any in `protected_candidates`: question 3 |
| `backlog` | `backlog`, found by its shape, or `none`. Never asked |

## 5 · At most three questions, in one call

Ask only those step 4 calls for, together, with the AskUserQuestion tool:

1. **Gate:** each candidate with where it was found; `none`, meaning no gate, so every report says the
   work is unverified; and `stop here`. A command of their own goes in the free-text answer.
2. **Queue:** `open` first, then each candidate with where it was found.
3. **Protected paths,** several allowed: each candidate with why; the defaults stay whatever they pick.

🔴 **Where you have no AskUserQuestion tool, nobody can answer here** (a headless run, an eval): print
the questions, each with its options, and stop. The answers come in the person's next message. 🔴 **A
request made before these questions answers none of them:** "just use npm test" typed with the command
is not question 1's answer where the probe found another command or none. Name what you found, and ask.

## 6 · The save screen

Run the writer with the answers and `--dry-run`, in bash, each value in single quotes (a `'` inside one
is written `'\''`), one `--protect` per glob, or `--protect none`:

```bash
KIT='<the KIT: path>'; ROOT='<the ROOT: path>'
node "$KIT/scripts/write-facts.mjs" --draft --root "$ROOT" --gate '<gate>' --base-branch '<base>' \
  --queue '<queue>' --protect '<glob>' --backlog '<backlog>' --dry-run; echo "WRITE EXIT: $?"
```

- **`WRITE EXIT: 3`**: a value was refused; quote the line and ask that question again.
- **`WRITE EXIT: 0`**: show the file it printed in a code block, then one line: **Type OK to save these
  facts for this clone only** (`<the path it named>`). Nothing is committed or pushed, and no file in the
  repo changes. Then wait.

An answer that changes a fact goes back to its question; anything else that isn't OK stops here, with
nothing written.

## 7 · On the OK

Run the same command without `--dry-run`. `WROTE:` names the file; then run the facts block of the skill
that sent you here again, which now answers `FACTS EXIT: 0` with `source: clone`. Say in one line what
was saved and where.

- **From `/xp:setup`:** go back to its step 2.
- **Inside a quest:** run `xp:gate` once, on this checkout as it stands, before the quest goes on.
  - `GATE EXIT: 0`, or no gate configured: back to quest's step 1, which now reads the saved facts.
  - `GATE EXIT: 126` or `127`, the gate can't run here: show its output, ask question 1 alone again,
    then steps 6 and 7. A command this machine can't run is no gate.
  - Any other exit, red: the base branch fails its own gate already, so no quest could show its work
    green. Show the output and stop; the saved facts stay.
