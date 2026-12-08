---
name: conjecture
description: Runs a deliberately extreme improvement goal (make it 100x faster, delete half the code, cut failures to 1/100) as a read-only exploration by one model, an independent recomputation of every claim by another, and a pick by the person before anything is built, so a bold target yields verified findings instead of confident fiction. Use when the user says "conjecture", "100x this", "make it 10x/100x", "delete half the codebase", "be delusional", or asks how far a system could really go; also when a bold target is about to be set as an agent's goal. Not for a target that is already specified and measured (just do it).
---

# Conjecture

Bold conjectures, severe refutations: Popper's method, or in Hu Shi's words 大胆假设，小心求证. An extreme target is a question, not an acceptance bar. "Make it 100x faster" forces a model off the local path it would otherwise polish: why is this step done at all, why this way, does it need to exist. That is worth asking. What comes back is a list of hypotheses, written with the same confidence whether they are right or not.

Real cases:

- A blogger sent a bold model "make our CI 100x faster" over a week of 370 merged pull requests. It answered 5–8x within the current setup and 50–100x with a rebuilt control plane. A second model, given the claims but not the reasoning, pulled the same 370 runs itself: the queue wait it called 4.5 minutes was 100 seconds, the machine share it called 40% was 13%, and the 50–100x tier needed tests moved after release and a weaker trust rule. What survived was about a minute per change and 2–3x for batches. The first model, shown the recomputation, agreed.
- The same flow on a personal agent's codebase (21,593 lines, 15 days of traces): the explorer claimed a 56% failure rate on the agent's first core outcome and 15 fixes. The independent recomputation found 25%, most "failures" being answers correctly taken from live probes, two of the 15 fixes already shipped, five that would remove zero real failures, and three that reversed decisions the owner had recorded. Its own side findings (an entrance with zero uses in 15 days, a settled fact the agent never wrote down, an answer that contradicted a note the agent had itself cited) were the most useful output of the run.
- An agent given "100x" as its standing goal computed twice that the target was unreachable under its constraints and kept working toward it for another eleven hours.

So the target stays in the question, and three things are fixed by structure rather than left to judgment:

1. **Exploration is read-only.** The explorer proposes; it cannot change code, data or settings.
2. **Recomputation is independent.** The verifier gets each claim as one line, never the explorer's evidence, reasoning or transcript, and rebuilds every number from the raw code, data and logs, starting with the baseline.
3. **The person picks.** Nothing is built until they have chosen, item by item, from the two sets of numbers side by side.

Everything else (which models, how many agents, which board, who implements) follows the environment and the project's own conventions.

## Step 0: Frame the goals

- One axis per goal, at an order of magnitude: speed, size, failure rate, cost, coverage. Two goals are two parallel tracks.
- Pair each with its hard invariant: no lost function on any platform, no lost correctness, stability or maintainability, no added resources.
- Read the project's recorded rules and the owner's decisions first (its `AGENTS.md`, design records, decision logs). Write down what is explicitly not a goal there (for example "reply speed is not a core outcome") and what the owner called a floor; both go into the task and the briefs.
- Collect the real data the goal is measured on: code, traces, logs, benchmark runs, history. Copy runtime data read-only into an ignored folder of a fresh worktree, not the live system. **If the data is private (notes, conversations, mail) and the explorer is a third-party model, ask the person before sending it**, and delete the copy when the run ends.
- Choose two different models for exploring and recomputing. The explorer should be the bolder one; the verifier the more skeptical one. A model checking itself tends to agree with itself.

## Step 1: Explore (read-only)

Start from [templates/explore-task.md](templates/explore-task.md). Run the explorer in a mode that cannot write (a plan or read-only mode, a read-only sandbox). It must return:

1. **Baseline** per goal, with its counting rule (which files, which fields).
2. **Proposals table**: one row each, id, one-sentence proposal, gain as a number, evidence (file:line, trace file and task id, counts), how to verify, what could break, and whether it needs a decision from the owner.
3. **Ceiling**: how far each goal can really go and what stands in the way.

Check that nothing in the workspace changed. Read the whole answer yourself.

## Step 2: Recompute (independent)

Start from [templates/verify-brief.md](templates/verify-brief.md). One verifier per goal, in parallel; each reads 150–300k tokens of code and data, so do not merge goals into one.

- Give it the claims as one line each with the claimed number: the baseline first, then every proposal, then the ceiling. Withhold the explorer's evidence, reasoning and transcript.
- It defines its own counting rule and recomputes the baseline before judging any proposal. The baseline is where the explorer's numbers drift most.
- Per claim: holds / off / wrong / cannot check, its own number beside the claimed one, its evidence, and which recorded rule or owner decision the claim touches.
- A required last section: what the explorer missed, with evidence. Expect the best findings here.

Then spot-check yourself, against the source, every disagreement that decides a recommendation. A verifier can be wrong too; never merge its conclusions unread.

## Step 3: The person picks

Put every item on one page the person answers on (a board with a checkbox per row if the environment has one; otherwise a table in the reply): proposal, explorer's number, recomputed number, verdict, needs a decision (yes/no), your recommendation. Baselines first; the verifier's extra findings as their own group. Mark anything that is a product decision (data retention, compliance, removing an entrance) apart from engineering items, so it is not approved in a batch. Look at the rendered page yourself before showing it.

Recommend, but do not pick. Stop and wait.

## Step 4: Build what was picked

- Only the picked items, each with its own acceptance reading. Never set the original 10x/100x as the goal of the implementation.
- Who implements follows the project's normal way of working; delegate to another agent only when the person asks for it.
- Report the result per item against its reading, and say which goals' ceilings the run established.

## Stop conditions

- When recomputation shows a goal's ceiling is far below the target, that is the result: report the ceiling and its evidence. Do not keep searching toward the number.
- A goal whose real failures are too few to measure (a handful in the data) needs a sensor before it needs fixes: propose collecting cases first.

## Don't

- Don't let the explorer write, and don't let the verifier read the explorer's reasoning.
- Don't present the explorer's numbers as findings anywhere before they are recomputed.
- Don't treat "needs no decision" as true until the verifier has checked it against the recorded decisions.
- Don't count a proposal that removes failures already fixed or that never were failures.
