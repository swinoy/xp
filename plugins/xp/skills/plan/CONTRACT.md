# Recovering the contract

Read by `build`, `docs`, `review` and `turn-in` when nobody handed them a contract, which is what happens
when one of them is typed on its own. Not a skill: nothing here plans anything. The contract is the block
`xp:plan` wrote: the ask, the acceptance criteria in the issue's terms, any check the plan added on its own
`Added:` line, what is out of scope and the docs it makes false, in eight lines or fewer.

Take the first of these that holds one, and say which it was:

1. **This conversation:** the `CONTRACT · #<n>` block, verbatim, from `xp:plan` or a caller.
2. **The pull request's body,** where the branch already has one: `gh pr view --json number,body`.
3. **The issue,** where the branch name or the user gives its number, read in one call that names its
   fields: `gh issue view <n> --json number,title,body,comments`. Its acceptance criteria become the
   contract's, in its own terms; write it in the shape `xp:plan` gives (`Ask:`, `Acceptance:`, `Out of
   scope:`, `Docs:`, with no `Added:` line, since nothing was added), and say it was rebuilt from the
   issue, not agreed.
4. **The branch's own commit messages,** `git log origin/<base>..HEAD`, where they say what was asked.

🔴 **If none of them yields one, stop and ask for it.** Never print `(none)` and carry on, and never write
one yourself: a stage that works against a contract nobody agreed satisfies an issue it was never given,
and nothing later in the run notices.

⚠️ **The stage that sent you here may say otherwise in its own text.** Before the first commit the last
rung is empty by construction, so `build` may go on from the issue alone; `review` may not, because
scoring against the contract is its whole job. The citing stage's own sentence governs there.
