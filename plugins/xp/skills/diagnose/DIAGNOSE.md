# Diagnose: the discipline

Read by `diagnose`. The rules in its `SKILL.md` (reading first, ports, artefacts, the proof script)
govern everything below, and win wherever this text seems to say otherwise.

A discipline for hard bugs. Skip phases only when explicitly justified.

## Redact

This discipline has you show commands, outputs and captured artefacts. **Redact every secret first**:
write `<REDACTED>` in its place. Build loops against environment variables, so the credential stays in the
environment rather than in what you show. Captured artefacts carry auth headers: quote only the lines
that carry the signal.

If the redacted output is not enough to diagnose the bug, say so and ask the user.

## Phase 1: Build a feedback loop

**This is the skill.** Everything else is mechanical. If you have a **tight** pass/fail signal for the bug, one
that goes red on *this* bug, you will find the cause; bisection, hypothesis-testing, and
instrumentation all just consume it. If you don't have one, no amount of staring at code will save you.

Spend disproportionate effort here. **Be aggressive. Be creative. Refuse to give up.**

### Ways to construct one: try them in roughly this order

1. **Failing test** at whatever seam reaches the bug: a unit test, or an end-to-end one if the
   project has a suite for them.
2. **Curl / HTTP script** against a running dev server. Start it the way the project's README says,
   and read the port off what it actually printed rather than assuming the framework's default.
3. **CLI / script invocation** with a fixture input, diffing output against a known-good snapshot.
4. **Headless browser script** (Playwright): drives the UI, asserts on DOM/console/network.
5. **Replay a captured trace.** Save a real request / payload / event log to disk; replay it through the
   code path in isolation.
6. **Throwaway harness.** Spin up a minimal subset (one entry point, a seeded or mocked data layer,
   stubbed dependencies) that exercises the bug's code path with a single call.
7. **Property / fuzz loop.** If the bug is "sometimes wrong output", run many random inputs and look for
   the failure mode.
8. **Bisection harness.** If the bug appeared between two known states (commit, dataset, version),
   automate "boot at state X, check, repeat" so you can `git bisect run` it.
9. **Differential loop.** Run the same input through old-version vs new-version (or two configs) and diff.
10. **HITL script.** Last resort. If a human must click, drive them with a structured script that asks
    for one action at a time and captures what they report, so the loop is still repeatable and its
    output feeds back to you.

Build the right feedback loop, and the bug is 90% fixed.

### Tighten the loop

Treat the loop as a product. Once you have *a* loop, **tighten** it:

- Can I make it faster? (Cache setup, skip unrelated init, narrow the test scope.)
- Can I make the signal sharper? (Assert on the specific symptom, not "didn't crash".)
- Can I make it more deterministic? (Pin time, seed RNG, isolate the DB, freeze network.)

A 30-second flaky loop is barely better than no loop. A 2-second deterministic one is tight: a debugging
superpower.

### Non-deterministic bugs

The goal is not a clean repro but a **higher reproduction rate**. Loop the trigger 100×, parallelise, add
stress, narrow timing windows, inject sleeps. A 50%-flake bug is debuggable; 1% is not: keep raising the
rate until it is.

### When you genuinely cannot build a loop

Stop and say so explicitly. List what you tried. Ask the user for: (a) access to whatever environment
reproduces it, (b) a redacted captured artefact (HAR file, log dump, screen recording with timestamps), or
(c) permission to add temporary instrumentation. Do **not** proceed to hypothesise without a loop.

### Completion criterion: a tight loop that goes red

Phase 1 is done when the loop is **tight** and **red-capable**: you can name **one command** (a script
path, a test invocation, a curl) that you have **already run at least once** (show the invocation and
its output, redacted), and that is:

- [ ] **Red-capable**: it drives the actual bug code path and asserts the **user's exact symptom**, so it
      can go red on this bug and green once fixed. Not "runs without erroring": it must be able to *catch
      this specific bug*.
- [ ] **Deterministic**: same verdict every run (flaky bugs: a pinned, high reproduction rate, per above).
- [ ] **Fast**: seconds, not minutes.
- [ ] **Agent-runnable**: you can run it unattended; a human in the loop only through the structured
      script of item 10.

If you catch yourself reading code to build a theory before this command exists, **stop: jumping
straight to a hypothesis is the exact failure this discipline prevents.** No red-capable command, no
Phase 2.

## Phase 2: Reproduce + minimise

Run the loop. Watch it go red as the bug appears. Confirm:

- [ ] The loop produces the failure mode the **user** described: not a different failure nearby. Wrong
      bug = wrong fix.
- [ ] The failure is reproducible across runs (or, for flaky bugs, at a high enough rate to debug against).
- [ ] You captured the exact symptom (error message, wrong output, slow timing) so later phases can verify
      the fix actually addresses it.

### Minimise

Once it's red, shrink the repro to the **smallest scenario that still goes red**. Cut inputs, callers,
config, data, and steps **one at a time**, re-running the loop after each cut, and keep only what is
load-bearing for the failure.

Why bother: a minimal repro shrinks the hypothesis space in Phase 3 (fewer moving parts left to suspect)
and becomes the clean regression test in Phase 5.

Done when **every remaining element is load-bearing**: removing any one of them makes the loop go green.

Do not proceed until you have reproduced **and** minimised.

## Phase 3: Hypothesise

Generate **3–5 ranked hypotheses** before testing any of them. Single-hypothesis generation anchors on
the first plausible idea. Each hypothesis must be **falsifiable**, stating the prediction it makes:

> "If X is the cause, then changing Y will make the bug disappear / changing Z will make it worse."

If you cannot state the prediction, the hypothesis is a vibe: discard or sharpen it. **Show the ranked
list to the user before testing**: they often re-rank it instantly with domain knowledge ("we just
deployed a change to #3"), or know hypotheses they have already ruled out. Cheap checkpoint, big time
saver. Don't block on it if they're away.

## Phase 4: Instrument

Each probe must map to a specific prediction from Phase 3. **Change one variable at a time.**

1. **Debugger / REPL inspection** if the env supports it. One breakpoint beats ten logs.
2. **Targeted logs** at the boundaries that distinguish hypotheses. **Tag every debug log** with a unique
   prefix, e.g. `[DEBUG-a4f2]`, so cleanup is a single grep. Never "log everything and grep".
3. **Perf branch.** For performance regressions, logs are usually wrong. Establish a baseline measurement
   (timing harness, `performance.now()`, a profiler, a query plan) first, then bisect. Measure first, fix
   second.

## Phase 5: Fix + regression test

Write the regression test **before the fix**, but only if there is a **correct seam** for it. A correct
seam exercises the *real* bug pattern as it occurs at the call site. If the only available seam is too
shallow (a single-caller test when the bug needs several callers, a unit test that can't replicate the
chain that triggered the bug), a test there gives false confidence.

**If no correct seam exists, that itself is the finding.** Note it: the architecture is preventing the
bug from being locked down.

If a correct seam exists:

1. Turn the minimised repro into a failing test at that seam.
2. Watch it fail, through the proof script. If you forced the red by mutating code or a fixture, `diff`
   against a pristine copy to prove the mutation landed before you trust it.
3. Apply the fix.
4. Watch it pass, through the proof script, under the same behaviour words.
5. Re-run the Phase 1 loop against the original (un-minimised) scenario.

## Phase 6: Cleanup

Required before declaring done:

- [ ] Original repro no longer reproduces (re-run the Phase 1 loop: verify the artefact, not the exit code)
- [ ] Regression test passes (or the absence of a seam is documented)
- [ ] All `[DEBUG-...]` instrumentation removed (`grep` the prefix)
- [ ] Throwaway prototypes deleted
- [ ] The hypothesis that turned out correct is stated in the commit / PR message, so the next debugger learns
