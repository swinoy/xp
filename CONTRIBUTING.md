# Contributing to xp

Thank you for looking. xp is one person's project, built in the open: a pull request is welcome, and
here is what one needs. [`CLAUDE.md`](CLAUDE.md) is the full contract for changing anything here, and
[`docs/`](docs/) is the spec. A security problem goes to [`SECURITY.md`](SECURITY.md), never an issue.

## An issue first

Every change begins as an issue: what is wrong or missing, in plain words first, then how you saw it,
then what done looks like as acceptance criteria. A pull request closes its issue (`Closes #<n>`). For
anything bigger than a fix, wait for a word on the issue before you build, since a change xp's docs
don't call for may be one it has decided against ([decisions.md](docs/decisions.md)).

## Tests, each seen failing first

`node --test` is the whole gate: Node 22 or newer, no dependencies, and `claude` on your PATH for the
two manifest validations. Run it before you push, and say what it printed.

- **A behaviour you add or fix gets a test that you saw fail first,** before the code that makes it
  pass, and the pull request says so.
- **A detector gets a planted control:** the shape it hunts, planted, seen to fire, before its clean run
  counts.
- **A skill's text is proven by its eval,** in `plugins/xp/evals/`, with a pressure case written first
  and seen to fail without the rule. Evals spend model tokens and run on the author's machine, so say
  which case covers your change; the author runs them.

## The version, the changelog, the docs

- **Every change under `plugins/xp/` bumps `version`** in `plugins/xp/.claude-plugin/plugin.json`, and adds
  its entry to [`CHANGELOG.md`](CHANGELOG.md). An installed copy updates only when the version changes,
  and CI fails a branch that changed the plugin without it.
- **A change that makes the docs false fixes them in the same pull request,** the README and `docs/`
  included (D17).
- **A skill stays within its budgets** (D36), which `tests/budget.test.mjs` checks.

## Names

The repo names its author and the public repos it learns from, and no one else (D28): no colleague, no
employer, no private repository, in a file, a commit, a branch, an issue or a pull request. Commit with
your GitHub noreply address, `<id>+<login>@users.noreply.github.com`: CI fails any other.

## How a pull request is checked

CI runs every check on every pull request, in one job that never calls a model. One check needs a
secret: the scan for the names this repo must never contain, whose list lives outside it. GitHub gives a
pull request from a fork no secrets, so on yours that scan is skipped, by name, and everything else runs.
Before merging it, the author runs the same scan on it, with
`node scripts/public-check.mjs --pull <n>`. A person merges, by fast-forward.
