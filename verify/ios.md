# iPhone and iPad apps, in the simulator

Needs Xcode and [open-computer-use](https://github.com/max1874/open-computer-use), whose skill documents `sim <device> observe` and `act`.

- **Find the controls** in the code: `Button`, `TextField`, `Menu`, `ShareLink`, `PasteButton`, `onTapGesture`, `swipeActions`, `refreshable`, `sheet`, `alert`.
- **Switch the data** with an environment variable the app reads: `SIMCTL_CHILD_NAME=value xcrun simctl launch <device> <bundle id>`.
- **Purchases**: a local StoreKit configuration.
- **Every changed screen** also in dark mode and at the largest text size, then put both back: `xcrun simctl ui <device> appearance dark`, `xcrun simctl ui <device> content_size accessibility-extra-extra-extra-large`.
- **Also try**: scrolling with the keyboard up, and leaving the app and coming back.
- **Left behind**: `~/Library/Logs/DiagnosticReports/<App>-*.ips`, and `xcrun simctl spawn <device> log show --start '<time>' --predicate 'process == "<App>"'`.
- **Only a real phone shows**: how a gesture feels, performance, camera, push, a signed-in iCloud account.

| What you see | Check |
| --- | --- |
| Paste gives nothing | Read the clipboard back with `xcrun simctl pbpaste <device>`. Fill it from stdin: `printf %s "text" \| xcrun simctl pbcopy <device>` |
| `stale` | The screen changed after you read it. Read again, then act |
| A control is not in the list | It is off screen (scroll, also sideways) or disabled (`sim <device> describe-ui` has `enabled`) |
| Refused as covered | Look at the screenshot. If nothing covers it, tap its coordinates and read the result |
| New text joins the old | `PASTE_TEXT` adds to the end. Clear the field first |
