---
name: x-agent-review
description: "Cross-agent code review, run only when the user types /x-agent-review or $x-agent-review: the agent the user is in sends one change to the other two coding agents (from Claude Code: Codex and agy; from Codex: Claude Code and agy), which review it at the same time, read-only, each in its own disposable clone; the host then checks every finding in the code and reports. Never start it on your own initiative."
disable-model-invocation: true
---

# X-Agent Review

A second model finds what the author's model does not: a review by a model
from another family turned up five real defects in a change its author had
already reviewed (three medium, two low; the author had found one). This
skill gets those readings without leaving the agent the user is in.

It runs only when the user asks for it by name. `disable-model-invocation`
keeps Claude Code from loading it, and `policy.allow_implicit_invocation:
false` in `agents/openai.yaml` keeps Codex from it.

| Host (where the user typed it) | Reviewers |
|---|---|
| Claude Code | Codex and agy |
| Codex | Claude Code and agy |

agy only reviews: it goes through the `agy-worker` skill's runner, which must
sit beside this skill (the runner refuses agy otherwise).

## 1. Fix what is reviewed and why

- **What**: uncommitted changes (the default, untracked files included), one
  commit, or a range. Use what the user named; otherwise the change you just
  made.
- **Why**: what the change is meant to do, in the user's words where you have
  them. The reviewers judge the change against it. For commits the commit
  messages are the default; for uncommitted changes write it to a file.
  Describe the goal, not your reading of the code: the reviewers should not
  inherit your conclusions.

## 2. Run it

Run the runner in this skill's directory as a background task where the host
has one; it exits once every reviewer has answered, so do not poll. It needs
the network and write access to the other agents' own state folders, so in
Codex run it outside the sandbox.

```bash
node "<skill-dir>/scripts/review.ts" start [--task FILE] [--reviewers a,b] \
  [--model NAME=M] [--effort NAME=E] [--timeout MINUTES] \
  <absolute-repo> [<rev> | <base>..<head> | <base>...<head>]
```

Model and effort are the user's exact values when given (`--model
codex=gpt-6.2-sol`). Otherwise Codex gets the newest listed `*-sol` model in
its own catalog at `high`, and Claude Code and agy their own defaults.

What the runner does:

- copies the reviewed state into a clone per reviewer under
  `~/.local/share/x-agent-review/runs/<time>-<repo>-<pid>/`; uncommitted
  changes become a throwaway commit made through a copy of the index, so the
  user's files and index are never touched;
- gives each reviewer the same prompt (`scripts/round-1.md`: findings at
  high, medium and low, each with how it happens, nothing it cannot say how it
  happens, no style) and makes each read-only its own way: Codex with
  `--sandbox read-only`; Claude Code with only Read, Grep, Glob and Bash and
  permission mode `dontAsk`, so only Bash commands the user already allowed
  run; agy through `run_agy.sh`, which has no read-only mode. The clone keeps
  a reviewer's writes out of the user's tree only as long as it stays in its
  own folder, so the runner also compares the user's repository before and
  after the round;
- refuses to start inside a reviewer or a worker, and sets the markers that
  make this runner, `codex-worker` and `agy-worker` refuse inside the
  reviewers;
- removes Claude Code and Codex session markers and metered API keys
  (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `CODEX_API_KEY`) from the
  reviewers' environment, so each runs on its own sign-in;
- deletes each clone after the round and prints, per reviewer, the status,
  the time, the answer file, and `CHANGED FILES IN ITS COPY` when a reviewer
  wrote anything, and `REPOSITORY CHANGED DURING THE REVIEW` when the user's
  repository changed meanwhile (by them, another session, or a reviewer):
  find out which, and tell the user either way.

## 3. Check every finding

The reviewers' lists are leads, not instructions.

1. Read each answer file in full.
2. Check each finding in the code: the path it describes has to happen under
   the project's current use. Drop what does not hold, in one line each with
   the reason.
3. Merge findings with the same cause, noting which reviewers raised it;
   one raised by both is worth saying.
4. Report the checked findings, most severe first, each with how it happens
   and where, and what you recommend. If the user asked only for a review,
   stop there: whether and how to fix is theirs to decide.

## 4. Round 2, the last

After fixes, the same reviewer sessions can check them. Write notes that say,
per round-1 finding, what you did: fixed and how, or not fixed and why. Then:

```bash
node "<skill-dir>/scripts/review.ts" recheck <run-directory> <notes-file> [<rev>]
```

It reviews the working tree as it is now (or `<rev>`), goes back to the
reviewers that answered round 1, shows them only what changed since, and asks
only whether the fixes are right and complete and whether anything new is high
or medium. Recheck a state whose only change since round 1 is the fixes; if
other work landed in between, start a new review instead. A review has two
rounds at most, and a round counts once a reviewer has answered it. Check
round 2's findings as in step 3.

## Credit

The review prompts adapt the review scene of agent-cast
(<https://github.com/KKKKhazix/khazix-skills>, MIT License, Copyright (c)
2026 数字生命卡兹克).
