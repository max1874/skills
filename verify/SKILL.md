---
name: verify
description: Verifies a product by being its user. The agent itself works the running product one step at a time and judges every screen with its own eyes, on iPhone (simulator), Mac, the web, the command line or a service. Lists what to use from the code, runs that exact code on safe data, tries to break it, and reports what was seen and what was not tried. Use once when a change to what a product does or shows is finished, before it is merged or shipped or the user is asked to try it, not at every commit, and when the user asks "did you test it", or for an end-to-end test or a run through every feature ("验证了吗", "你自己用过吗", "模拟器测试过了吗", "e2e 测试", "把每个功能都用一遍").
---

# Verify by being the user

You are the user here, not the author of a test script: you came to get something done with this product, you look at the screen, and what you see decides what you do next. Whoever asked for the work is the last check, never the first. Run this once per finished piece of work, not at every commit.

**Skip it, in one line, when nothing that runs has changed**: documents, notes, comments, tests alone, or a change this skill already covered in this session. Tests, type checks and a successful build are not verification and do not replace it.

**Size it to the change.** One button: that button, its states, and the way in and out. A release, or a request to test the product: every feature. Do not repeat what an unchanged build has already shown.

If the user's instructions point to settings for this skill, read them first. If the repository has its own way to verify (its own `verify` or `verify-*` skill, a verification document), follow that for launching and test data, and use this for what to try and how to report.

Then read the page for where it runs:

- iPhone or iPad app: [ios.md](ios.md)
- Mac app: [mac.md](mac.md)
- Website or web app: [web.md](web.md)
- Command line or service: no extra page. Run the real command or send the real request; the output, exit code, files and records are the screen.

A change that reaches several of them is used on each.

## 1. Write the list before touching the product

From the diff and the code around it, or from the code of every screen when the whole product is to be tested:

- **Controls**: every button, field, menu item, gesture, link, flag or endpoint the change touches. One missing from the list is one nobody will try.
- **States**: empty, one item, full, loading, failed, no results, and any the code switches on.
- **The essential outcome**: what the product exists to deliver, and where to read it outside the interface (a file, a record, a log line).

## 2. Run this code, on data you may change

1. Run the revision you are about to ship. Note the commit and the start time, and confirm that what is running is that build and not an older copy.
2. Never test on data somebody cares about. Point the product at another store, with a copy for the full state and an empty one for the empty state. If it has no such switch, say so before clearing anything.
3. No real payments, messages to other people, or production writes.

## 3. Use every item on the list, one step at a time

Act once, take a screenshot, open it and look, then choose the next step from what it shows. The controls listed by a tool help you act; the picture is what you judge.

- **Never write the walk in advance.** A loop or a chain of clicks that prints "opened" or compares file sizes is a script, and the steps after a missed click all run on the wrong screen. Fields can be filled in one command; anything that changes the screen ends it.
- **Judge as a person who wants something**: did I get what I came for, do I know where I am, would I have understood this without the code, does anything look wrong? A result that is correct in the code and puzzling on the screen is a finding.
- **Look for what labels do not show**: a wrong picture, a clipped button, broken wrapping, overlapping text, something too faint to see. When content came from somewhere else, open the original at the same size and compare.
- **Judge by what changed**, not by the click having been delivered. After a save, read the essential outcome from its source too.
- **Use realistic input**: a link inside a pasted sentence, a long title, Chinese and English together.
- **Then try to break it**: invalid input, the same thing twice, closing halfway and reopening, going back, restarting.
- **For a bug fix**, see the original failure first, then see it gone with the same input.
- One command stream per device, window or tab. Two at once press each other's buttons.
- When a step does nothing, find out whether the product or the tool failed before writing either down.
- Repeating one step many times to catch a fault that comes and goes is diagnosis. Script that if you like, and do not report it as use.

Something that looks wrong is a finding until you have shown it is not. Fix what the change caused and use the affected items again on the new build. Report older problems separately.

## 4. Read what it left behind

Crash reports, errors and failed requests since the start time. Explain each kind or report it.

## 5. Report

Lead with whether it works and what is wrong. Then:

- **Used**: a short table of item, what happened, and its screenshot or output. Only what you looked at yourself belongs here.
- **Not tried**: every item skipped, with the reason. Never write "all tested" while this has entries.
- **Only the user can check**: what needs their device, account or hands, one line each. Ask for these and nothing else.

If it did not build or start, give the error. That is the report.
