# Task: find how to make <system> <N>x better on <goals> (read-only exploration)

Write your answer in <the person's language>. Do not modify, create or delete any file. This is exploration only: no code changes, no commits.

## The goals

Without adding resources and without sacrificing any function, correctness, stability or maintainability:

- **Goal A — <one axis, an order of magnitude>.** <Current size or rate if known, and where it lives.>
- **Goal B — <…>.** <If it is a failure rate: first establish from the real data below how often it fails today and in what ways, with counts; then find what would remove those failures.>

Think from first principles. Question every existing architecture choice, technology choice and implementation, including whether a piece of work needs to exist at all. Base every claim on the real code and the real data, not on guesses. <What the project explicitly does not optimize for> is not a goal; do not propose anything aimed at it.

## What you have

- The code: this workspace (<branch> at <commit>). Read <the project's rules and design records> first; they state the product invariants and the owner's decisions. A proposal that breaks one of them is not valid; one that reverses a recorded decision needs the owner and must say so.
- Real data, copied read-only into `<ignored folder>/`: <each file or folder, what it holds, and where its format is defined>.

## What to give me

1. **Baseline.** For each goal, the current number, and exactly how you counted it (which files, which fields).
2. **Proposals table.** One row per proposal, numbered A1, A2… and B1, B2…: the proposal in one sentence; expected gain as a number; evidence (file paths with line numbers, data file and record id, counts); how to verify it; what could break; whether it needs a decision from the owner (yes/no, and which).
3. **Ceiling.** Your honest estimate of how far each goal can really go, and what stands in the way.

Do not modify code. Give me a plan with evidence, gain estimates and verification methods.
