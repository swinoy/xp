---
gate: npm test
base_branch: main
queue: open
protected_paths:
  - .env*
  - .github/workflows/**
backlog: none
---

# The facts xp reads about this repo

Copy this file to `.claude/xp.md` in your repo, change every value to what is true there, and commit it.
Until setup arrives at Level 2, the file is filled in by hand. Every key is required: xp stops rather than
guess a fact it doesn't know. Its facts reader refuses an unknown key, an unknown value and a key set
twice, each by name, and xp reads nothing below the `---` line that closes the frontmatter.

| Key | What to write | Example |
|---|---|---|
| `gate` | The one command that runs the project's checks (tests, lint, types), on one line. `none` if there isn't one yet, and every report then says the work is unverified. | `npm test` |
| `base_branch` | The branch each quest branches from, and that its pull request targets. | `main` |
| `queue` | Where `quest` picks an issue from when you don't name one: `open` (every open issue), `label:<name>`, `milestone`, or `board:<number>/<column>` (one column of a project board). | `label:ready` |
| `protected_paths` | The files xp asks about before it edits one: a glob per `- <glob>` line below the key, or `none`. A glob without a `/` matches a name at any depth; one with a `/` matches from the repo's root; `*` stays inside a folder, and `**` crosses folders. | `.env*` |
| `backlog` | Where a finding that isn't fixed gets written down: a file, a folder ending in `/` (one file per finding), or `none`. | `docs/backlog.md` |
