# Mac apps

Needs [open-computer-use](https://github.com/max1874/open-computer-use), whose skill documents `observe` and `act`. The user is working on this Mac: nothing may come to the front, move the pointer, make a sound or ask for a permission.

- **Do not test in the copy the user has open.** Run your build beside it, with its own data and, if the two would share settings or a login, its own bundle ID. Address it by process ID, since both have the same name.
- **Start it in the background** with `open -g`, and quit only what you started.
- **Find the controls** in the code: buttons, fields, toolbar items, menu commands with their shortcuts, context menus, drag and drop, the Settings window, the menu bar item.
- **Every changed window** at its smallest size and at a large one.
- **Also try**: closing the window and reopening it, quitting with work unsaved, two windows if the app allows them.
- **Left behind**: `~/Library/Logs/DiagnosticReports/<App>-*.ips`, and `log show --start '<time>' --predicate 'process == "<App>"'`.
- **Cannot be done quietly**: menu commands (offered only while the app is in front), global shortcuts, drags, permission dialogs, and dark mode, which is a setting of the whole Mac. Use the app's own debug option where it has one. List the rest as not tried, or ask the user for a moment to do them.

| What you see | Check |
| --- | --- |
| The table is empty | The screen is locked, or the window has no accessible controls. `open-computer-use status` tells which |
| The old version answers | You are reading the user's copy. Compare the process ID and its path |
| `took_focus: true` | The app came to the front. Stop and tell the user |
