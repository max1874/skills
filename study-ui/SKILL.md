---
name: study-ui
description: >-
  End-to-end workflow to study top commercial UI across any platform (iOS, macOS, Web, Android),
  auto-ingest clean screen recordings or captures with PII stripped, drive extract-taste and
  refine-taste to an approved canvas, map default framework controls to bespoke pieces without
  falling into AI-slop wireframes, and verify the running product side-by-side against the reference.
  Use when redesigning an app or web UI from real-world benchmarks, when existing UI looks too
  generic or stock, or when the user shares a screen recording or reference app to learn from.
---

# Study UI

Turns real-world commercial UI references into verified product screens across any stack
(SwiftUI, UIKit, AppKit, React/Web, Jetpack Compose). Composes directly with `extract-taste`
and `refine-taste` instead of duplicating their pixel measurement or canvas runtime.

## Why this workflow exists

Agents asked to "study top apps and improve our UI" fail in four predictable ways:

1. **Wrong reference surface.** Scraping App Store promo frames or capturing only an app's
   onboarding quiz, then forcing a dense product dashboard into a sparse questionnaire layout.
2. **Capture friction and PII leaks.** Asking the user to paste file paths after AirDrop, or
   copying screenshots that contain login emails, password-manager sheets, or personal notifications
   into the repository.
3. **Stock fallback or AI-slop over-styling.** Either falling back to default `List` / `Form` /
   `.sheet` / generic framework cards, or plastering uniform `1px` gray borders and muddy static
   gradients onto every element ("wireframe soup").
4. **Uncompared delivery.** Reporting a redesign done without placing the running product directly
   beside the reference core screen.

## Workflow

Work the five stages in order. Never write production UI code before Stage 3 is approved.

### 1. Discover and check domain fit

Pick **one** benchmark product whose **information density, lighting environment, and interaction
model** match the target product. A calm dark screen-time onboarding flow does not transfer onto a
dense daylight transit tracker; name the density and context match explicitly before capturing.

- **Web / Desktop:** open the live product's core workspace (not only its marketing landing page).
- **Mobile / App Store:** run the free-channel discovery script first to inspect ratings, store
  screens, and public MRR before anyone installs an app:

  ```bash
  node scripts/discover_appstore.ts 1497465230 498151501 --out /tmp/study-ui/discover
  ```

- **Pre-flight check before asking the user to record a real device:**
  - Verify the app works in the user's region (no empty/unsupported-city fallback).
  - Remind the user to **log in first and record the real core product screens** (home/dashboard,
    active state, primary detail/modal, settings/paywall — pause ~2 seconds on each screen). Do not
    record only onboarding.

### 2. Ingest captures without asking for paths, and strip PII

When the user says they AirDropped or saved a recording/screenshot, auto-discover the newest file
instead of asking for a path:

```bash
node scripts/ingest_capture.ts --out /tmp/study-ui/<slug> [--dir ~/Downloads] [--max-age-min 60]
```

What it does:
- Finds the latest `.mp4`, `.mov`, `.png`, `.jpg`, or `.webp` in `--dir`, logs filename, duration,
  pixel dimensions, and inferred display scale (`@2x` / `@3x`).
- Copies it into `<tmp>` and renders numbered `1fps` contact sheets (`sheets/s1_*.png`, ...).
- Optional `--motion START:DURATION` (e.g. `--motion 174:5`) extracts `10fps` frames and a
  millisecond-labelled motion strip (`100ms` per frame) to measure real transition timings.

**Mandatory inspection gates before extracting taste:**
1. **PII gate:** inspect every contact sheet and exclude any frame containing emails, phone numbers,
   Apple IDs, password managers, or incoming notifications. They never enter `taste/`.
2. **Core-screen gate:** verify the remaining clean frames actually include the benchmark's **core
   product screens** (dashboard, active view, real controls). If only onboarding/login screens were
   captured, stop and tell the user before building a canvas from them.

Assemble the clean reference strip (`source.png`) from approved frame seconds:

```bash
node scripts/ingest_capture.ts --compose 12,45,78,104 --from /tmp/study-ui/<slug> \
  --out taste/<slug>/source.png
```

### 3. Extract and refine taste (hard approval gate)

Hand `taste/<slug>/source.png` (or the live URL) to **`extract-taste`**:
- Run `measure.mjs` (`site` / `image` / `pick` / `check`) — never eyeball hex values or sizes when
  `measure.mjs` can measure them.
- Keep `source.*` listed in `taste/<slug>/.gitignore`.
- Make the `Application · …` piece a **realistic screen of the target product at its real content
  density**, not a toy 2-line card.
- Open the canvas and use **`refine-taste`** to iterate with the user until the `Application` piece
  genuinely looks right. **Do not start rewriting production app code until the user approves the
  direction.**

### 4. Write the component substitution map (anti-slop & anti-stock gate)

Before editing UI code, write a concise mapping (in the task notes or reply) covering every screen
to be changed:

| Default framework primitive | Replaced by (canvas piece + measured spec) |
| --- | --- |
| e.g. SwiftUI `List` / `Form` | Custom surface + spacing from `Control · …` (exact pt height, padding, radius) |
| e.g. Stock `.sheet` / React modal | Detached surface from `Sheet · …` (exact inset, radius, `300ms` spring) |
| e.g. Generic primary button | Action from `Button · …` (exact height, contrast, press scale) |

**Anti-slop checks before coding:**
- Match the reference's **whitespace and border restraint**. Never wrap every chip, row, and container
  in uniform `1px` borders.
- Never approximate a real animated Metal/WebGL shader with a muddy static radial gradient; if the
  target surface cannot reproduce a shader cleanly, substitute a crisp solid/tonal material from the
  reference palette instead.
- Preserve platform ergonomics: safe areas / notches / Dynamic Island clearance, `>= 44pt` touch
  targets on mobile, readable contrast in the product's actual lighting environment.

### 5. Runtime capture and side-by-side comparison

Build and run the real product (never judge from code or static previews alone). Capture every
changed screen in real states, inspect each screenshot for truncation, overlap, bleed-through, and
visual clutter, then assemble one labelled comparison board:

```bash
node scripts/compare_board.ts /tmp/study-ui/<slug>/comparison.png \
  --title "Before vs Reference vs Built" \
  --cols "Before,Reference,New Home,New Active" \
  old.png ref.png new_home.png new_active.png
```

Always show the comparison in one labelled image (never separate files to flip between). Keep
iterating until the built screens hold up beside the reference without looking either stock or
over-bordered.
