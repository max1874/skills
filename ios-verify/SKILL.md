---
name: ios-verify
description: Verifies an iPhone app by using it in the iOS Simulator the way a person would, before anyone is asked to try it on a real phone. Lists the controls and states a change touches from the code, builds and installs that exact code, uses each one, reads the result back, tries to break it, and reports what was seen with screenshots. Use after any change to what an iPhone app shows or does, before TestFlight or "please try it on your phone", and when the user asks "did you test it in the simulator" ("模拟器验证了吗", "你自己用过吗", "模拟器测试过了吗").
---

# Verify an iPhone app in the simulator

The user's phone is the last check, never the first. Finish this before asking anyone to install a build.

If the user's instructions point to settings for this skill (which simulator, machine limits, where evidence goes), read them first. Then read the app repository's own notes for its simulator, test data and launch options.

Needs Xcode, [AXe](https://github.com/cameroncooke/AXe) and [open-computer-use](https://github.com/max1874/open-computer-use), whose skill documents the `sim` commands used below.

## 1. Write the list before touching the app

From the diff, and the code around it, list:

- **Controls**: every button, field, menu item, gesture and link on each screen the change touches. Search the code (`Button`, `TextField`, `Menu`, `ShareLink`, `PasteButton`, `onTapGesture`, `swipeActions`, `refreshable`, `sheet`, `alert`). A control missing from the list is a control nobody will try.
- **States**: empty, one item, full, loading, failed, no results, and any the code switches on.
- **The app's essential outcome**: the thing it exists to deliver, and where to read it outside the UI (a file on disk, a server record).

For a whole-app check, for example before a release, list every screen.

## 2. Run this code, on data you may change

1. Build the revision you are about to ship and install it. Note the commit and the install time.
2. Never test on data somebody cares about. Prefer a launch option or environment variable that points the app at another store (`SIMCTL_CHILD_NAME=value xcrun simctl launch …`), with a copy for the full state and an empty folder for the empty one. If the app has none, say so before clearing anything.
3. In-app purchases: use a local StoreKit configuration, never a real payment.

## 3. Use every item on the list

For each: read the screen, act, read the screen again, take a screenshot.

- **Judge by what changed**, not by the tap having been delivered. After a save, read the essential outcome from its source too.
- **Use realistic input**: a link inside a pasted sentence, a long title, Chinese and English together.
- **Then try to break it**: invalid input, the same thing twice, closing halfway and reopening, going back, scrolling with the keyboard up, relaunching.
- **Every changed screen** also in dark mode and at the largest text size (`xcrun simctl ui <device> appearance dark`, `content_size accessibility-extra-extra-extra-large`). Put both settings back.
- One command stream per simulator. Two at once press each other's buttons.

When a step does nothing, find out whether the app or the tool failed before writing either down:

| What you see | Check |
| --- | --- |
| Paste gives nothing | Read the clipboard back with `simctl pbpaste`. `axe clipboard copy` needs `--stdin` |
| `stale` | The screen changed after you read it. Read again, then act |
| A control is not in the list | It is off screen (scroll, also sideways) or disabled (`axe describe-ui` has `enabled`) |
| Refused as covered | Look at the screenshot. If nothing covers it, tap its coordinates and read the result |
| New text joins the old | `PASTE_TEXT` adds to the end. Clear the field first |

## 4. Look at the screenshots

Open every one. Reading labels does not show a clipped button, broken wrapping or overlapping text. When content came from somewhere else (a web page, a document), open the original on the same simulator and compare.

Something that looks wrong is a finding until you have shown it is not. Fix what the change caused and run the affected items again on the new build. Report older problems separately.

## 5. Read what the app left behind

Since the install time: crash reports (`~/Library/Logs/DiagnosticReports/<App>-*.ips`) and the app's own errors (`xcrun simctl spawn <device> log show --start … --predicate 'process == "<App>"'`). Explain each kind of error or report it.

## 6. Report

Lead with whether it works and what is wrong. Then:

- **Used**: a short table of control or state, what happened, and its screenshot.
- **Not tried**: every item on the list that was skipped, with the reason. Never write "all tested" while this has entries.
- **Only a real phone can show**: how a gesture feels, performance, camera, push, a signed-in iCloud account. Ask the user to try these and nothing else, one line each.

If the build failed or the app did not start, give the error. That is the report.
