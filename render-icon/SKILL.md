---
name: render-icon
description: >-
  Designs an app icon or logo mark by drawing it in code: writes SVG, screenshots it, looks, fixes, and shows only
  what holds up beside real App Store icons and at small sizes, then exports an Apple Icon Composer document with
  light and dark versions. Use when the user wants an app icon, a logo mark or a new look for one, says an icon is
  ugly or generic, or asks for "code to image" ("做个图标", "图标太丑了", "换个 logo", "用代码画图标"). For
  characters and faces it hands the drawing to image generation.
---

# Draw an icon in code

Write SVG, screenshot it, look at it, change it. You are the one with the eyes: most of the work happens in
rounds the user never sees.

`I` = `node <this folder>/scripts/icon.ts` (`--help` lists everything). Needs Node 22.18+ and Chrome; it opens no
window. Work in a scratch folder until the user has chosen.

## 1. Look first

Read what the product does and look at its current icon. Then:

```bash
I chart -o <tmp>/chart                        # today's US top free apps
I chart -o <tmp>/rivals --search "translate"  # what stands next to it (--mac for Mac apps)
```

Open both `sheet.png` files. The rivals show what to leave alone: the glyph and the colour they all share. The
chart shows the level to reach. If the user has liked any icon before, of yours or anyone's, open that too and
name what it has. Icons they have turned down do not come back in another colour or material.

## 2. Draw, look, throw away

Put five or six ideas in SVG files, 1024 × 1024 and full-bleed, finished enough to judge: real colour, real
ground. A bare black silhouette is not a design yet, and neither is a plain shape in an expensive material.

```bash
I sheet a.svg b.svg c.svg -o <tmp>/r1.png --beside <tmp>/rivals
```

Open the sheet and be harsh. Throw away whatever:

- looks like something else first (a pill, a burger, a flag, a soda can, a payment card, a toolbar button);
- would not be noticed in the row, or looks homemade there;
- turns to mush at 32 pixels;
- shouts: strong colour over the whole tile, or several hues at full strength with hard edges;
- needs its explanation to be good.

Take what works in the best one or two, combine it, and go again. Two to four private rounds are normal. When
only one idea is alive, that is the result.

What tends to work: **one** large simple form, about two thirds of the tile wide; a quiet ground; two colour
families that meet softly; one thing that glows, turns or breaks the symmetry; one link to the product that can
be seen, not read.

## 3. Show it

One picture: the icon large in light and dark, small sizes, the row of rivals. Two lines of text at most. No
table of options, no theory of the design, no questionnaire. If two are truly equal, show two.

## 4. Follow the answer

- **Yes, or "it's okay":** keep that exact drawing. Do not improve it on the way into the app.
- **"Something is off":** name the one thing you see yourself, change only that, show old and new together.
- **"Ugly", or none of them:** the idea is wrong. Go back to step 2 with other ideas and, if the last rounds
  shared a tool or a look, without it. Come back with a picture, not with an account of what went wrong.

## 5. Put it in

```bash
I package light.svg dark.svg --icon <project>/AppIcon.icon
```

This writes the document and a picture of its default, dark, clear and tinted looks; check all four. Xcode
projects take the `.icon` directly; a hand-built Mac app compiles it with `actool --app-icon AppIcon` and needs
both `CFBundleIconFile` and `CFBundleIconName`. Asset catalogs take the two PNGs in `Assets/`.

Keep the source of the drawing in the project. Build the app and look at the icon the system shows for it.

## Drawing notes

- **Light:** a radial gradient on a circle several times larger than the form gives a horizon instead of a
  stripe. Put a nearly white stop between two colours and tint the stops next to it, or the seam turns grey.
- **Glow:** the same form, blurred by about 4% of the canvas, under the sharp one, at 25 to 45% opacity; dropped
  a little on a light ground, centred on a dark one.
- **Grounds:** off-white (`#fbfaf8`) and near-black (`#131218`), not pure ones.
- **Curves:** arcs and Béziers that meet with matching tangents. Look at the joins at full size.
- **Depth:** when a form needs real perspective or reflections, use Three.js in a page and screenshot that. Try
  the flat version first; material does not rescue a weak form.
- **Characters, animals, fur, hand-painted looks:** use image generation, then bring the result back to step 2.
