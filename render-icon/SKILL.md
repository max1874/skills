---
name: render-icon
description: >-
  Designs an app icon or logo mark by writing its shape, material and light as code and path tracing it: real
  glass, wax, satin and metal, light and dark pictures, small-size checks beside rival apps, and an Apple Icon
  Composer document at the end. Every change touches only what was asked for, unlike image generation. Use when
  the user wants an app icon, a logo mark or a new look for one, says an icon is ugly or generic, or asks for
  "code to image" ("做个图标", "图标太丑了", "换个 logo", "用代码画图标"). Not for characters or faces, and not
  for wordmarks or flat line marks.
---

# Render an icon with code

The scene is a short GLSL file: distances for the shape, a material, a backdrop. `scripts/icon.ts` turns it
into pictures in seconds. The renderer is the easy half. What decides whether the user likes the result is the
**form** and what you do with their answer, so most of this file is about that.

`I` = `node <this folder>/scripts/icon.ts` (`--help` lists everything). Needs Node 22.18+ and Chrome; Xcode only
for the preview in the last step. It opens no window. Work in a scratch folder until the user has chosen.

## 1. Know what the icon has to say

Read the product's own description and any recorded brand decisions, then write one plain sentence: what the
person has after using it. "You press one key and the same words are in the other language." That sentence is
the source of the form. The product's *name* usually is not; ask before drawing the name.

Look at the current icon and note where it will be shown (Mac, iPhone, both).

## 2. Look at the market, large

```bash
I chart -o <tmp>/chart                          # today's US top free apps
I chart -o <tmp>/rivals --search "translate"    # the apps people will see next to it (--mac for Mac apps)
```

Open both `sheet.png` files. From the rivals, name what everyone does (the same glyph, the same blue): that is
what to leave. From the chart, take the level of craft, never a shape. Use this year's charts; older icons
teach an older style. If the user names references or rules some out, theirs win.

## 3. First round: four different forms

Write one scene file with `VARIANT` 1–4. The four differ in **idea and silhouette**, not in colour. For each,
be able to finish the sentence "it is a … because the app …". Read [references/scene.md](references/scene.md)
for the functions, and start from the files in `examples/`.

```bash
I draft icon.glsl -o <tmp>/r1 --beside <tmp>/rivals --keep <current icon.png>
```

Aim for **one large, simple form in clean, light colour**: something a person could draw from memory. Most weak
rounds are small, dark, or assembled from several parts. A form the user has passed over before, for any app,
does not come back in a new colour.

Draft more than you show. Look at the sheet yourself before the user does, fix or replace what fails, and show
only what you would ship, even if that is one or two:

- **Says something else.** Name the first thing each looks like. A tofu block, a burger, a play button, another
  company's mark: change it.
- **Dies small.** At 32 pixels the silhouette and the main colour must survive. Fewer parts, thicker parts.
- **Shouts.** Saturated colour over most of the tile, several hues at full strength, or nested rings tire the
  eye. One of colour, contrast or complexity may be loud, not all three.
- **Is a button.** Neat overlapping squares are "copy", a paperclip is "attach". Turning the form in space,
  giving it thickness and uneven spacing makes it an object again.
- **Drowns in its backdrop** (pale on white) or in the strip of rivals.

Show the sheet with one line per variant (what it is, its weakness) and one recommendation with the reason.

## 4. Follow the answer

- **"4 is okay" is a lead.** Before touching it, write down what makes it good (its looseness, its thin glowing
  edges), and keep exactly that. The usual failure is to tidy the charm away.
- Keep the picture the user liked in every later sheet with `--keep`, so that both of you can see whether the
  new one is better. If it is not, go back to the old one and say so.
- Change one thing per variant: form, or material, or colour, or backdrop.
- "None of them" means the ideas are wrong, not the finish. Put the sheet beside the chart and any icon the user
  did like, say what is missing, and return to step 3 with other forms.
- "Which do you like?" gets one answer with reasons, and its faults.

## 5. Finish

```bash
I final icon.glsl --variant 4 -o <tmp>/final                       # light.png and dark.png, 1024 px
I package <tmp>/final --icon <tmp>/AppIcon.icon                    # Icon Composer document and previews
```

- `DARK` is true for the dark picture. Give it a dark backdrop, not a black one; glass is lit from behind on
  its own. Look at both pictures and at the clear and tinted previews.
- Apple's format takes one picture for every size, so small sizes are fixed in the form itself.
- Projects with an asset catalog use the two PNGs directly (1024, light and dark appearance).
- Put the scene file in the project beside the icon, so the next change starts from it.
- Install it only when the user has chosen. Then build the app and look at the icon the system shows.

## When to use something else

A character, an animal with an expression, a hand-drawn look: image generation. A wordmark or a flat line mark:
SVG. Say so early; do not bend the renderer to it.
