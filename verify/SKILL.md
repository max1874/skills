---
name: verify
description: Verifies a change by using the running product the way a person would, on iPhone (simulator), Mac, the web, the command line or a service. Lists what the change touches from the code, runs that exact code on safe data, uses each item, reads the result back, tries to break it, and reports what was seen and what was not tried. Use once when a change to what a product does or shows is finished, before it is merged or shipped or the user is asked to try it, not at every commit, and when the user asks "did you test it" ("验证了吗", "你自己用过吗", "模拟器测试过了吗").
---

# Verify by using it

The user is the last check, never the first. Run this once per finished piece of work, not at every commit.

**Skip it, in one line, when nothing that runs has changed**: documents, notes, comments, tests alone, or a change this skill already covered in this session. Tests, type checks and a successful build are not verification and do not replace it.

**Size it to the change.** One button: that button, its states, and the way in and out. A release: every screen. Do not repeat what an unchanged build has already shown.

If the user's instructions point to settings for this skill, read them first. If the repository has its own way to verify (its own `verify` or `verify-*` skill, a verification document), follow that for launching and test data, and use this for what to try and how to report.

Then read the page for where it runs:

- iPhone or iPad app: [ios.md](ios.md)
- Mac app: [mac.md](mac.md)
- Website or web app: [web.md](web.md)
- Command line or service: no extra page. Run the real command or send the real request; the output, exit code, files and records are the screen.

A change that reaches several of them is used on each.

## 1. Write the list before touching the product

From the diff and the code around it:

- **Controls**: every button, field, menu item, gesture, link, flag or endpoint the change touches. One missing from the list is one nobody will try.
- **States**: empty, one item, full, loading, failed, no results, and any the code switches on.
- **The essential outcome**: what the product exists to deliver, and where to read it outside the interface (a file, a record, a log line).

## 2. Run this code, on data you may change

1. Run the revision you are about to ship. Note the commit and the start time, and confirm that what is running is that build and not an older copy.
2. Never test on data somebody cares about. Point the product at another store, with a copy for the full state and an empty one for the empty state. If it has no such switch, say so before clearing anything.
3. No real payments, messages to other people, or production writes.

## 3. Use every item on the list

For each: read the screen, act, read it again, take a screenshot.

- **Judge by what changed**, not by the click having been delivered. After a save, read the essential outcome from its source too.
- **Use realistic input**: a link inside a pasted sentence, a long title, Chinese and English together.
- **Then try to break it**: invalid input, the same thing twice, closing halfway and reopening, going back, restarting.
- **For a bug fix**, see the original failure first, then see it gone with the same input.
- One command stream per device, window or tab. Two at once press each other's buttons.
- When a step does nothing, find out whether the product or the tool failed before writing either down.

## 4. Look at the screenshots

Open every one. Reading labels does not show a clipped button, broken wrapping or overlapping text. When content came from somewhere else, open the original at the same size and compare.

Something that looks wrong is a finding until you have shown it is not. Fix what the change caused and use the affected items again on the new build. Report older problems separately.

## 5. Read what it left behind

Crash reports, errors and failed requests since the start time. Explain each kind or report it.

## 6. Report

Lead with whether it works and what is wrong. Then:

- **Used**: a short table of item, what happened, and its screenshot or output.
- **Not tried**: every item skipped, with the reason. Never write "all tested" while this has entries.
- **Only the user can check**: what needs their device, account or hands, one line each. Ask for these and nothing else.

If it did not build or start, give the error. That is the report.
