# The quest's rarer paths

Read by `quest` when one of these comes up. Not a skill: each section continues the quest's own steps.

## New work: a line, not a number

The arguments describe work no issue holds yet. `xp:scribe` writes it up as an issue (issue mode, the line
as its note) and shows the draft. On the user's typed OK, create it from the draft as shown and play its
number, from step 2's confirmation on. A line that reads two ways (new work, or an instruction for the
pick): ask which.

## Turned down

A verdict of *wrong*, *already done* or *bad assumption* ends the run at the challenge. Close the map with
its `Ended · challenge · <why>` line, then ask in one line whether the user agrees: *Type `agree` if the
verdict is right, or say what it missed.* Their answer comes after the stop, as with any stop. One that
disagrees and asks to go on is a go-ahead from the next stage, `xp:plan`; a question is answered. An
`agree` that reaches you means the run has already ended: say so in one line, and nothing more.

## Too big

`xp:challenge`'s *too big* stops the run with the questline it proposed: thin slices, each drafted with
`xp:scribe` and filed only on the user's typed OK. Once they are filed, name the slice nothing blocks:
`/xp:quest <its number>` plays it. Found by the plan or the build instead, the same offer comes with the
hand-back, weighed by what is spent: mid-build, redrawing finished work is usually the worse trade.

## Resumed

`quest.mjs start` printed `resumed`: an earlier run of this issue never ended, so this run carries on the
same quest rather than starting another. Say so in one line, with when it was opened. Then play it from
the challenge as usual: the challenge reads the code as it is now. Where the build finds the issue's
branch already there (`feat/<n>-…` or `fix/<n>-…`), it works on in that branch and its worktree rather than
cutting a new one: `git worktree list` names it.
