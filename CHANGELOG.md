# Changelog

What changed in each version of xp, in plain words, newest first. Every change under `plugins/xp/` bumps
the version, because an installed copy updates only when the version changes. Entries start at 0.1.7;
before it, each version's commit message says what it brought.

## 0.1.7

- **A check the plan adds no longer stops a quest that met its issue** (#48, D46). `plan` writes the
  acceptance criteria in the issue's own terms, and any check of its own on an `Added:` line. The review
  holds the branch to the issue's criteria: an added check that isn't met goes on the register, gets no
  fix round, and never stops the review at *needs you*.
- **The review's scope gate is a script,** `scripts/scope.mjs`, in place of the shell function the
  review's loop carried, so the review's folder keeps room under its budget (D36).
