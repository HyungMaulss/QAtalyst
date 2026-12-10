# QAtalyst design system (Taman)

Locked on 2026-12-10. Replaced the dark Console theme the same day, because the user found it too colourless and stiff. Every page reads this file. Pages share theme, type and accent; only their composition differs.

## Identity

A light, cheerful workbench for QA engineers. The theme is **Taman** (custom, light only):
- **Surfaces:** warm cream ground, white cards, deep green ink (Bugi's colour).
- **Orange:** a person. That is the primary action, recording in progress, and the step being replayed.
- **Blue:** an instrument. That is a score, a measured value, or a locator the tool produced.
- **Green and red:** status only.
- **Cheerful extras:** sun, leaf, sky and berry, used for background shapes, section bands and source cards.

Cards carry a soft shadow and lift on hover. Buttons bounce a little. Background shapes sit behind every page.

## Sources of truth

- `apps/web/app/tokens.css` holds every colour, space, type size, radius, duration and shadow.
  - Never write a colour literal, a font-family or a raw px for spacing outside it.
  - Use `var(--color-*)`, `var(--space-*)`, `var(--text-*)`, `var(--radius-*)`, `var(--dur-*)`, `var(--ease-*)` and `var(--shadow-*)`.
- `apps/web/app/base.css` holds the base rules: focus ring, overflow clip, reduced motion.
- `apps/web/app/globals.css` holds the shared components, plus the background shapes and the page entrance. Read it before styling a page and reuse its classes.
  - Controls: buttons, inputs, segmented control, chips, copy button.
  - Containers: notices, cards, modal, loader, toast.
  - Page frame: header, menus, page head.
  - Bugi.
- `apps/web/src/themes/console/consoleTheme.ts` is the same palette as an Astryx theme.
  - Its slug is still `console`, so the Astryx registration stays unchanged.
  - Rebuild it with `npx astryx theme build ./src/themes/console/consoleTheme.ts` after editing.
- Legacy aliases exist only so old SVG and inline styles still read. New CSS uses the `--color-*` names. The aliases are:
  - `--forest`, `--mint`, `--leaf`, `--orange`
  - `--card`, `--line`, `--edge`, `--muted`
  - `--font`, `--mono`, `--r-card`, `--r-btn`
- `components/LandingDemos.tsx` writes colour literals in the demo iframe, because srcdoc cannot read tokens. Keep them equal to tokens.css.

## Tokens (values in tokens.css)

| Role | Token |
| --- | --- |
| Ground, card, inset (fields, code) | `--color-paper`, `--color-paper-2`, `--color-paper-3` |
| Ink, secondary ink, muted text | `--color-ink`, `--color-ink-2`, `--color-muted` |
| Hairline, stronger edge, field edge (3:1) | `--color-rule`, `--color-rule-2`, `--color-rule-field` |
| Person or primary action | `--color-accent`. Text on it: `--color-accent-ink`. Tint: `--color-accent-soft`. Orange as text: `--color-accent-text` |
| Instrument or measured value | `--color-cool`, tint `--color-cool-soft` |
| Status | `--color-ok`, `--color-ok-soft`, `--color-bad`, `--color-bad-soft` |
| Cheerful extras | `--color-sun`, `--color-leaf`, `--color-sky`, `--color-berry` |
| Shadows | `--shadow-card` (resting), `--shadow-lift` (hover), `--shadow-pop` (menus, dialogs, toasts) |
| Faces | body and heads: `var(--font)` (Plus Jakarta Sans). Measured values: `var(--mono)` (IBM Plex Mono) |

`--color-accent` is never used for text on cream or white, because it only reaches 2.8:1. Use `--color-accent-text` instead.

## Type

- **App screens** use a fixed 1.2 scale:
  - h1 is `--text-2xl` at weight 800; h2 and h3 are at weight 700.
  - Body is `--text-md` (16px), small is `--text-sm`, captions are `--text-xs`.
- **The landing page** alone uses the display scale.
- **Mono** is only for what an instrument or the system wrote: locators, code, URLs being recorded, timings, ids, timestamps. Never use it for a label, a heading or a button.
- **Never use:**
  - eyebrows, or uppercase tracked labels
  - meta strings joined with middle dots
  - dashes in copy
  - emoji

## Surfaces

- **Cards:** `--color-paper-2` inside a 1px `--color-rule` border, radius `--radius-card` (20px), with `--shadow-card`.
- **Other radii:** controls use `--radius-pill` (12px); chips and nav links are fully rounded.
- **Inset:** inputs and code sit on `--color-paper-3`.
- **Terminal:** the load-test terminal stays dark (ink) inside the light page.
- **Landing bands** are tinted per section:
  - Coba is leaf.
  - Load test is sky.
  - The footer mast is sun.
  - The source cards are sun, sky and berry.
- **Offset shadow:** a showcase panel gets a hard 12px offset shadow in one Taman colour instead of a blur. The panels and colours are:
  - recorder panel: sun
  - Coba slot: leaf
  - code block: berry
  - load plan: sky
- **Heading tile:** each app screen's h1 starts with a 44px `.h-ico` icon tile, which has a 3px offset shadow and a per-page tint:
  - recorder: accent
  - load: sky
  - tersimpan: leaf
  - akun: sun
  - admin: berry
- **Step badge:** numbered steps use `.step-n`, a 30px ink circle. A visually hidden `. ` keeps the screen-reader text as "1. Request".
- **Score bars:** colour follows the score, never the rank: 80 and up is ok, 60 and up is cool, 40 and up is accent, lower is bad.

## Navigation

- **At the top of the page:** the bar is static and full width, with a bottom rule.
- **After 24px of scroll:** `.top.float` turns it into a centred pill:
  - It is at most 1120px wide, fully rounded, with paper-2 at 88% and a 14px blur, a hairline edge and `--shadow-lift`.
  - It drops in once with `pill-in`.
  - Its negative bottom margin keeps the content from moving.
- **Below 760px:** the menu opens as a card under the pill.

## Controls

- **One primary style:** `.btn.go` / `.btn.dark` (orange fill, ink text).
- **The rest:**
  - `.btn` (white) and `.btn.ghost` (transparent)
  - `.btn.soft` (leaf tint)
  - `.btn.danger`
  - `.btn.sm` is the 40px app size, 44px on touch screens.
- **States:** every control has hover, active and disabled, plus an instant `:focus-visible` (2px blue outline).
  - Buttons rise 2px on hover with a soft shadow, and press down on click.
  - The primary button gets an orange glow on hover.
- **Selection:**
  - Tabs and segmented items become a white card with a shadow.
  - The current nav link is an orange-tint pill.
- **Chips** (`.tag`) carry state only: `.tag.ok`, `.tag.bad`, `.tag.warn`, `.tag.cool`.

## Motion

- **Page entrance:** `main` rises in once on load.
- **Background shapes** fade in once.
- **Hover:**
  - Buttons and clickable cards lift, using `--ease-spring`.
  - The logo tilts.
- **State changes** use `--ease-out` with transform and opacity only.
- **No endless loops,** except:
  - progress spinners, the recording indicator and the terminal caret
  - the slow drift of the background shapes (10 to 18s)
  - Bugi's blink
- **Landing scroll reveal:** sections rise as they enter, via `animation-timeline: view()`. It is used only where the browser supports it and motion is allowed; otherwise the content simply shows.
- **Hairline figures:** `@lucasmarkes/hairline` line drawings (`components/Motion.tsx` `Figure`) follow the pointer. They appear only in empty states and beside landing section heads, never as a hero.
  - The figures in use are loupe, drawer, plot, exploded, slow and padlock.
  - `Tilt` gives the hero recorder panel a mouse-only 3D tilt.
- **Reduced motion:** `prefers-reduced-motion` turns all of it off, in base.css.

## Astryx

The project is hybrid by decision.
- Simple standard controls in a screen may be Astryx components.
  - Read a component's props with `npx astryx component <Name>`.
  - Its text goes in `label`, and its booleans are named `is*` or `has*`.
- Screens whose logic depends on custom markup keep their markup and use the tokens above. These are the recorder browser and its iframes, and the load-test editor, terminal and charts.
- Never break wiring to adopt a component.

## Bugi

The mascot keeps its original colours, scoped in globals.css on `svg.bugi`:
- ink strokes
- leaf body
- cream fill
- orange accents

It speaks through `bugiSay` and the `.buddy` bubble.
