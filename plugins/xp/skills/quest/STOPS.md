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
same quest. Its `NEXT:` line names the stage to go on from, worked out from that run's receipts and its
branch; `BRANCH:` and `WORKTREE:` say where the work is, and every command opens with `cd "<WORKTREE>" &&`
where there is one. Say in one line that it resumes, and from where. Print the header, then each stage
before NEXT as its map line, `<stage>   done earlier`, and go on from NEXT, never from an earlier stage:

- **The contract,** after the plan: recover it as `${CLAUDE_PLUGIN_ROOT}/skills/plan/CONTRACT.md` says, say
  where it came from, and reprint it before each call as always. NEXT `challenge` or `plan` writes it anew.
- **`build`:** the branch is there with nothing committed; the build works on in it, never cutting another.
- **`after the review`:** `/simplify`, then turn-in, as step 3 says.
- **`turn-in`:** the earlier run's register isn't in this conversation, so turn-in shows it as missing, not
  empty, and still reaches its stop: the body, the commands and the wait for the OK.
- **`review` after a stop that wasn't done:** name that stop, and ask whether to run another round or to
  turn the branch in as it stands. The answer is the user's.
- **`turned in`:** its pull request is open, so nothing is left to run: say so, with its number, and stop.
