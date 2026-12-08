# Verify: <goal> (independent recomputation)

You are an independent verifier. Another model explored <system> and made the claims below. You get only its one-line conclusions, on purpose: do not trust them, recompute everything yourself from the code and the data. Find out which claims hold, which are off and which are wrong, with your own numbers.

## Ground rules

- Read-only. Do not create, modify or delete any file in the workspace or the data. Put scratch scripts under <scratch dir> and run them from there, passing data paths as arguments.
- Do not read the explorer's transcript or run directory (<path>). Do not call other models. No network.
- <Any test, lint or build restriction of the environment, quoted verbatim.>
- Workspace: <path> (<branch> at <commit>). Product rules and owner decisions: <files>. A proposal that reverses a recorded decision of the owner is not free: name the decision.
- Data: <ignored folder> (<what each part holds>).
- <What the project explicitly does not optimize for> is not a goal.

## The goal

<Goal, with its hard invariant. For a failure rate: name the outcome and tell the verifier to define its own counting rule from the data format first, state it, and only then compare with the explorer's.>

## Claims (the explorer's numbers)

- BASE: <baseline claim, one line>
- <id>: <proposal, one line> → <claimed gain>
- …
- CEIL: <ceiling claim, one line>

For each proposal also check whether the code already does it (a claim of "missing" is wrong if it exists), whether it would remove real failures or ones already fixed, and whether it collides with a recorded rule.

## What to return (in <the person's language>)

1. Your counting rule.
2. Per claim: verdict holds / off / wrong / cannot check; your number beside the claimed one; your evidence (file:line, data file and record id, counts, and how you counted); the rule or owner decision it touches, if any.
3. What the explorer missed: anything important you found while checking, only with evidence.

Be terse; tables welcome.
