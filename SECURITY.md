# Security

xp runs commands and hooks in your Claude Code sessions, so a weakness in it matters. Report one
privately: on this repo's **Security** tab, **Report a vulnerability**. Please don't open a public issue
for it.

What counts: a way past xp's guard (a command it should deny or ask about that runs without a word), a
way for a quest to read the game's closed files, a push or a merge without your typed OK, or a secret or a
private name leaking into a pull request, an issue or a log. The guard's known limits are listed in D50
([docs/decisions.md](docs/decisions.md)): a report about one of those is a feature request, welcome as an
ordinary issue.
