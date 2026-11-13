# Test first: the discipline

Read by `test-first`. The rules in its `SKILL.md` (the contract, the proof script, the gate, a calling
step's stop) govern everything below, and win wherever this text seems to say otherwise.

Let tests drive the work, one behaviour at a time: the habit of building in small, verified slices so
you never write code you can't prove.

## Core principle

**Test behaviour through public interfaces, not implementation details.** A good test reads like a
specification: "ticking a to-do marks that one done" tells you exactly what capability exists. It
exercises real code paths through the public API, so it *survives a refactor*. The warning sign of a bad
test: it breaks when you rename an internal function though the behaviour hasn't changed. That test was
coupled to *how*, not *what*.

## Seams: where tests go

A **seam** is the public boundary you test at: the interface where you observe behaviour without
reaching inside. Tests live at seams, never against internals.

**Test only at agreed seams.** Before writing any test, write down the seams under test, and give each a
one-line note on what it catches and what it misses. Where the work has a contract, its acceptance
criteria are the agreement (`SKILL.md` says so); otherwise confirm the seams with the user. No test is
written at a seam nobody agreed. You can't test everything: agreeing the seams up front is how testing
effort lands on the critical paths and complex logic instead of every edge case.

## Anti-pattern: horizontal slices

**Do NOT write all the tests first, then all the implementation.** That "horizontal slicing" produces
tests of *imagined* behaviour: you test the *shape* of things (data structures, signatures) instead of
what the system does, and the tests end up insensitive to real changes.

```
WRONG (horizontal):
  tests:  test1, test2, test3, test4
  code:   impl1, impl2, impl3, impl4

RIGHT (vertical):
  test1 → impl1
  test2 → impl2
  test3 → impl3
```

Go **vertical**: one test, one implementation, repeat. Each slice responds to what you learned from the
last. Because you just wrote the code, you know exactly what behaviour matters and how to verify it.

## Anti-pattern: tautological tests

**An expected value must come from an independent source of truth:** a known-good literal, a worked
example, the spec. An assertion that recomputes it the way the code does (`expect(add(a, b)).toBe(a + b)`,
a snapshot derived by hand the same way, a constant asserted equal to itself) passes by construction and
can never disagree with the code. It does go red before the code exists, so watching it fail does not
catch this one.

```
WRONG:  expected = todos.filter((t) => !t.done).length
        expect(itemsLeft(todos)).toBe(expected)

RIGHT:  expect(itemsLeft([{ done: false }, { done: true }, { done: false }])).toBe(2)
```

## The loop

1. **Pick the next behaviour, at an agreed seam.** You can't test everything: focus effort on critical
   paths and complex logic, not every possible edge case.
2. **Write one focused test, and watch it go red through the proof script.** One behaviour, a clear
   name, real code (mocks only when unavoidable). **Red before green:** run it before the code exists
   and see it fail; a test you never saw fail has not shown it can detect anything.
3. **Minimal code to pass.** Just enough: no speculative features, no "while I'm here" extras (YAGNI).
4. **Watch it go green through the proof script,** under the same behaviour words.
5. **Refactor while green.** Remove duplication, improve names, extract helpers, without adding
   behaviour. Never refactor while a test is red; get to green first.
6. **Repeat** for the next behaviour.

## Per-cycle checklist

```
[ ] Test sits at an agreed seam
[ ] Test was seen to fail, through the proof script, before the code existed
[ ] Test describes behaviour, not implementation
[ ] Test uses the public interface only
[ ] Expected value comes from an independent source, not recomputed
[ ] Test would survive an internal refactor
[ ] Code is minimal for this test
[ ] No speculative features added
[ ] Test was seen to pass, through the proof script, under the same behaviour words
```
