# The review loop, in full

Read by `review` once its step 1 has resolved the target. Not a skill: it assumes the JSON answer you hold.

## §0 · What the script settled, and what you recover

`target.range` is the range for the first round and the last, a three-dot range of full refs, and the
script refused to produce one unless the branch resolved and was ahead. Use it verbatim. Three things no
script can recover, each a judgement; name where each came from:

1. **The contract,** as `${CLAUDE_PLUGIN_ROOT}/skills/plan/CONTRACT.md` says (the `plan` folder beside
   this skill's own), at most eight lines, reprinted verbatim in every round report. 🔴 **If none of its
   rungs yields one, stop and ask for it.** Never print `(none)` and go on: a last round scored against
   nothing isn't a last round, and nothing later notices.
2. **The register so far:** the build's findings and earlier rounds' from this conversation. A fresh
   reviewer re-reports what was already decided, every round: expected, not signal. Re-check any issue
   number a row cites: one that points at a closed issue is a live gap with no owner.
3. **The round count so far,** cumulative: from this conversation's round reports, else `from=<n>`, else
   **0, marked as assumed**. Never print an unmarked number you didn't read. Assuming 0 runs the first
   round unratcheted, which is the safer error: assuming the cap would end the loop before it started.

## §1 · The rounds, and the ratchet

| Round | Range | What may be fixed |
|---|---|---|
| the first of a run | `target.range` | any blocking finding that passes the scope gate; from cumulative round 2, correctness only, plus the carve-out |
| a later fix round | `<sha before the last fix>...<branch>` | correctness only, plus the carve-out |
| the last | `target.range`, the whole of it again | nothing: it reads and reports |

- **The level** is the one the banner names, every round. Where the plan named `max` for the first round
  (production data, a migration that can't roll back, a delete with no undo), the first round uses it,
  and a typed `level=` still wins. The level barely moves the number of findings: convergence comes from
  the ratchet, the scope gate and the narrowing range.
- 🔴 **From cumulative round 2, only a correctness finding is fixed.** Cleanups (naming, structure,
  reuse, efficiency, conventions, coverage beyond what this change touched) are registered and left
  alone: no edit, no test, no comment. An unratcheted round in a long loop fixes real defects and adds new
  ones to text that was right; narrowing what may be fixed is what makes later rounds converge.
- **The carve-out:** a comment or doc sentence in this diff that is false about the code blocks at every
  round, fixed by deleting it, never by adding a paragraph. Capped: where more than half a round's fixes
  are carve-out fixes, it was a prose round, and the loop stops (§5).
- **Two integers, printed every round, both 0:** fixes whose category wasn't correctness under the
  ratchet (carve-out fixes counted apart, as *n of m*), and fixes whose blame predates the branch. 🔴 **A
  non-zero voids the round:** name the leak and revert that commit, or say why you keep it and let the user
  decide. Beside them, `made false by the branch` counts the older lines §2 proved this branch made false,
  each fixed with its proof, and voids nothing.
- 🔴 **The cut.** After each review that follows a fix round, count its blocking findings blamed to that
  fix round's commits. Where they are at least one and at least half of all its blocking findings, the
  next fix may only delete or revert that round's additions, or hand back: a fix that adds a step or a
  guard becomes the next review's whole world. Print `CUT: on|off — <n> of <m> blocking findings blame to
  round <r>'s fix` in the report. In the last round, which fixes nothing, a cut is *needs you*.
- **Each fix round is re-read against what it wrote**, by sha; 🔴 never narrow by path, which reviews
  whole files rather than a diff. The last round never narrows. A range over about 400 changed lines is
  past where a review finds defects, at any level: say so in the report, and that the split was the
  questline's to make (`xp:challenge`).

## §2 · The scope gate: blame decides

What the branch **introduced** is fixed now; what it merely **exposed** goes on the register. Bind the base
once, from `target.base_ref`, and ask each finding's line:

```bash
BASE="<paste target.base_ref here>"
echo "blaming against: [$BASE]"; git rev-parse --verify --quiet "$BASE" >/dev/null || echo "BASE does not resolve: every verdict is UNKNOWN"
scope_of() {                        # usage: scope_of <file> <line>; braces on purpose, see below
  FILE="${1}"; LINE="${2}"
  [ -n "$BASE" ] && git rev-parse --verify --quiet "$BASE" >/dev/null || { echo "UNKNOWN - BASE is not bound: [$BASE]"; return 2; }
  case "${LINE}" in ""|*[!0-9]*) echo "UNKNOWN - no line number: [${LINE}]"; return 2 ;; esac
  sha=$(git blame -L "$LINE","$LINE" --line-porcelain -- "$FILE" 2>/dev/null | head -1 | cut -d' ' -f1)
  case "$sha" in
    "") echo "UNKNOWN - blame failed (bad path, or a line past the end)"; return 2 ;;
    *[!0-9a-f]*) echo "UNKNOWN - blame returned no sha: [$sha]"; return 2 ;;
    0000000000000000000000000000000000000000) echo "INTRODUCED - uncommitted; this branch wrote it"; return 0 ;;
  esac
  git merge-base --is-ancestor "$sha" "$BASE" 2>/dev/null; rc=$?
  case $rc in
    0) echo "EXPOSED - $sha predates the branch"; return 0 ;;
    1) echo "INTRODUCED - $sha is on this branch"; return 0 ;;
    *) echo "UNKNOWN - merge-base exit $rc on [$sha]"; return 2 ;;
  esac
}
```

- 🔴 **Brace every positional in a block like this one:** argument substitution ignores code fences, so a
  bare one is rewritten before the block runs, and the helper then runs on the wrong values.
- 🔴 **Three outcomes, never two:** `git merge-base --is-ancestor` exits 0, 1, 128 or 129, and a test of
  success or not puts both errors into *fix it now*. **UNKNOWN stops the round:** say so; never let it fall
  through to a verdict.
- **Blame the symbol's line as it is now,** found by a string on one line, and check the number isn't
  empty; one line, never a range. A finding with no line is decided by its file, and a file the diff
  doesn't touch is EXPOSED. A finding that something is *missing* is EXPOSED unless you can quote the diff
  line that changed the behaviour it wants guarded. A merge-conflict resolution is INTRODUCED.
- **An older line this branch made false is INTRODUCED,** though blame puts it before the branch: a
  comment, a doc sentence or a test that is wrong only because of a line this diff wrote. Prove it by
  quoting that diff line; without the quote it stays EXPOSED. Such a test is fixed by fixing the code that
  turned it red, or to what the branch now does where the contract asked for that, never by deleting it.
- **EXPOSED is never fixed here, and leaves no TODO behind.** One that names data loss, a security
  boundary or a silently wrong answer shown to a user is said at once, and registered at once.

## §3 · One round

1. **Prove the range holds something:** `git diff --name-only <range> | head`. Nothing printed is
   *unreadable* (§5): a commit is not a change.
2. **Check where the review will run:** a bare `git rev-parse --show-toplevel`, with no `cd`, must print
   the checkout this round reviews, the `WORKTREE:` path where there is one, because a review that runs as
   a fork starts where the session's shell stands. Anything else: stop, and give the user `/add-dir <path>`
   to type; once added, `cd "<path>"` in a command of its own.
3. **Review:** `/code-review <level> <range>`, with nothing appended to that line. Read its scope line and
   discard the round if it names another range or folder; where it prints none, every finding's file must
   be in `git diff --name-only <range>`, and the report says `SCOPE: UNVERIFIED (file test passed)`.
4. **Sweep what the review left:** `git status --porcelain` in the checkout. Report anything new and
   leave it; delete nothing with a recursive delete, since a review's scratch copy can link into the real
   `node_modules`.
5. **The criteria, by a read-only agent,** started fresh with the Agent tool (a read-only type where the
   host has one, never a fork, which inherits this conversation), whose prompt is this block with its two
   slots filled and nothing else from this session: no summary of the build, no earlier report, no
   opinion. The session that built the change is the reader least likely to find its own gap.

   ```text
   You are read-only. Read files and run only git commands that change nothing. Edit nothing.
   CONTRACT (verbatim): <the contract>
   RANGE: <this round's range>
   Read the change with git (the diff of RANGE, its log, and the files at its right-hand end) and answer
   against the CONTRACT: 1. Which acceptance criteria are missing or partial? 2. What is in the diff that
   the contract did not ask for? Quote it. 3. Which are implemented wrongly? 4. What did earlier rounds
   add that nobody asked for? Return one row per acceptance criterion: MET, PARTIAL, MISSING or WRONG,
   with the file:line of the code and of the test that shows it. Then list every part of the diff the
   contract did not ask for, with its file:line.
   ```

   A row PARTIAL, MISSING or WRONG is a blocking finding of this round. An agent that crashed, refused or
   left a criterion without a row is a crashed review: *unreadable*.
6. **Triage, then fix:** every finding into mistaken, blocking or deferred by `FIX.md`'s bar, then the
   scope gate, then the ratchet; hand the blocking set that survives to `FIX.md` with the `RATCHET:` and
   `CUT:` lines and each finding's blame. Then print the round report (§7).

## §4 · When the fix rounds end

- **A round with nothing in scope to fix** makes no commit, and the fix rounds end: an empty commit buys a
  review of a byte-identical diff. Where it was the first round, it read the whole range, so it is the last
  round too. Otherwise the last round runs now, on `target.range`.
- **A fix round that changed nothing** ends the fix rounds the same way. Where progress couldn't be
  measured, let the round through: a failed measurement must never pass for a failed round.
- **The last round** fixes nothing. It reviews, asks the agent, triages, and the loop stops (SKILL.md §4).

## §5 · Needs you

Hand back, naming the one you hit: a scope failure twice (one is discarded and retried); an unreadable
range or a crashed review; half or more of a round's findings EXPOSED, which means the neighbourhood, not
this change, needs the work; a prose round (more than half the fixes were carve-out fixes, or the diff is
80% or more comments and docs, except on a branch that is all docs, where the last round still runs); a
cut the last round would need; a criterion PARTIAL, MISSING or WRONG with no fix round left for it; an
eighth cumulative round, which needs a design decision rather than a ninth; the user's own stop.

## §6 · The register's rule: filed or written down

This section is the only copy; `xp:turn-in` follows it. A finding triaged mistaken is never registered.
Under `settings.file_findings` (`medium` until Level 2), a finding with a user-visible or data-integrity
consequence becomes an **issue**, drafted with `xp:scribe`; everything else is **written down**, ranked by
what it does (a lost row beats a wrong label beats an awkward name). File a few issues per run at most; the
rest are written down, not dropped. 🔴 **Each issue and each write waits for the typed OK** that
`xp:turn-in` holds. Written down means `facts.backlog`, through the script, never by hand:

```bash
KIT="<the KIT step 1 printed>"; ROOT="$(git rev-parse --show-toplevel)"
node "$KIT/scripts/propose.mjs" --root "$ROOT" --source "review round <n>" <<'FINDING'
<the finding, on one line>
FINDING
echo "EXIT: $?"
```

🔴 **The quoted heredoc is the point:** a finding carries backticks and dollar signs, which a quoted
`'FINDING'` passes through and a double-quoted argument would run. Exit 0 prints the running count; exit 3
quotes its own reason (a repo whose backlog is `none` writes nothing): hand that finding over verbatim for
the pull request body's *Not fixed here*. A finding no round made says what found it instead (`build #<n>`),
and a count that was assumed is written `round assumed`. Match the backlog against `facts.protected_paths`
before writing: a match is a hand-back. The file is written, not committed: say so.

## §7 · The round report

One block per round: the round and its cumulative position · the contract verbatim with its source, and
the agent's table under it · the scope line, or `SCOPE: UNVERIFIED` · what the sweep found · `RATCHET:`
and `CUT:` · the range · the findings, *new* or *repeat* against the last round, matched by symbol, never
by `path:line` · one line per finding: `category | blame | bucket | action`, a fix naming the criterion it
serves and whether it `corrects` or `adds` · the two integers and `made false by the branch` · where the
findings landed (the core, an earlier round's additions, or untouched code: findings in the last fix's
own additions are the signal to cut, not convergence) · what is unverified · the real gate result and sha.
🔴 **Read the new count, never the raw one:** a fresh reviewer re-reports what was decided, every round.
