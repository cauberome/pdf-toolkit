# The Desk: UI Redesign

## Why

The owner's words: they do not like the black theme or the way the blocks repeat, want a lighter theme with animated blocks, and want the site to stop looking like every other PDF tool.

Today the home page is eight identical dark boxes, followed by three more in the footer. On a phone it is 3,676 px tall. Privacy is mentioned about six times.

## The idea

The site is a desk. Each tool is an object you would really use on paper: a stapler merges, scissors split, a trimmer crops. The objects lie on a pale green cutting mat, at different sizes and with no boxes around them, and **each one's animation shows what the tool does**.

## Approaches

| Approach | For | Against |
|---|---|---|
| **The desk (chosen)** | Unlike other PDF sites, and the animation explains the tool. Changes the look only. | Needs eight drawings. |
| File first: drop a file, then see what you can do with it | Fewest steps | Every tool would need to accept a file from the home page. A possible later project. |
| Fill in a sentence: "Turn [three PDFs] into [one PDF]" | Striking | Hides the tools, and is slow for people who come back. |

Claude chose the desk. The owner can change direction when the home page is ready to look at (T-012).

## Goals

- Light on every page, with readable text everywhere.
- Eight drawings in one style, laid out at different sizes on a computer and compactly on a phone.
- Motion that shows what a tool does, then stops.
- The same objects on the tool pages, so the whole site feels like one place.

## Not changing

- The engine, routes, tool behaviour, headings, and button names.
- System fonts. No font files, no new packages, and no requests to other hosts.
- There is no dark mode or theme switch.

## Colour

Text colours reach at least 4.5:1 on the mat, on white, and on every tint. `--border-strong` reaches 3:1 on the mat and on white, so inputs use it.

| Token | Value | Token | Value |
|---|---|---|---|
| `--bg-primary` (mat) | `#e2efe7` | `--text-primary` | `#14231b` |
| `--mat-line` (new) | `#d3e5da` | `--text-secondary` | `#34443b` |
| `--bg-secondary` | `#eef4f0` | `--text-muted` | `#4d5e54` |
| `--bg-tertiary` | `#c9dbd0` | `--text-dim` | `#586a5f` |
| `--bg-card`, `--bg-glass`, `--bg-glass-heavy` | `#ffffff` | `--border-subtle` | `#dbe6df` |
| `--bg-card-hover` | `#f7faf8` | `--border-medium` | `#b9cbc0` |
| `--surface-sunken` (new) | `#eef4f0` | `--border-strong` | `#6b8075` |
| `--surface-field` (new) | `#ffffff` | `--border-accent` | `#1d56c4` |
| `--on-accent` (new) | `#ffffff` | `--overlay` (new) | `rgba(20, 35, 27, 0.55)` |

| Accent | Text and icons | `-light` (tint) | `-border` (new) |
|---|---|---|---|
| `--accent-primary` | `#1d56c4`, hover `#17469f` | `#e3ecfd` | `#a9c3f5` |
| `--accent-cyan` | `#0b6673` | `#ddf1f3` | `#9bd3da` |
| `--accent-emerald` | `#13693f` | `#dcf3e6` | `#97d3b2` |
| `--accent-amber` | `#7d5200` | `#fdf0cf` | `#e8c879` |
| `--accent-rose` | `#b3261e` | `#fde6e4` | `#f0b1ac` |

Drawings use their own colours: `--desk-red #d93a2b`, `--desk-yellow #f5b82e`, `--desk-blue #2d6cdf`, `--desk-green #1f8a5b`, `--desk-pink #f2a0b5`, `--desk-steel #9fb0a7`, `--desk-ink #14231b`, `--desk-paper #ffffff`, `--desk-rule #c9d6cf`.

Marks drawn on top of a photo or a page (crop guides, the brush ring, frame labels, the page zoom layer) keep today's colours, because they have to show on any picture. They become `--on-photo-*` tokens.

The brand gradient, glow shadows, blur, and page background gradients are removed. Shadows are soft and green-black: `sm 0 1px 2px rgba(20,35,27,.10)`, `md 0 4px 14px rgba(20,35,27,.10)`, `lg 0 14px 34px rgba(20,35,27,.16)`.

## Home page

- Heading: **What does your file need?**
- Line below: **Everything runs in this browser. Your files are never uploaded.** This is the only place the home page says it.
- Then the desk. Each object has its tool name and one short line under it. No box, badge, or "Launch workspace".

At 1000 px and wider, a 12-column grid:

```
merge  merge  merge  merge  merge | split split split split | photo photo photo
merge  merge  merge  merge  merge | edit  edit  edit | conv conv conv conv
comp   comp   comp   | crop crop crop crop crop | add  add  add  add
```

From 600 to 999 px: two columns, with Merge and Add Pages across both. Below 600 px: the same two columns with smaller drawings, and at most 1,900 px tall in total at 390 px wide.

| Tool | Name (unchanged) | Line under it |
|---|---|---|
| `merge` | Merge PDFs | Staple several files into one, in your order. |
| `split` | Split PDF | Cut a document into separate files. |
| `id-photo` | ID Photo | Passport and ID sizes, with background changes where allowed. |
| `edit` | Delete & Reorder | Take pages out or move them around. |
| `convert` | Convert | iPhone photos, images, PDF, Word, and Markdown. |
| `compress` | Compress PDF | Press a file down to a smaller size. |
| `crop` | Crop PDF | Trim the margins off your pages. |
| `add-pages` | Add Pages | Slip in blank pages, images, or another PDF. |

## The drawings

Flat shapes, no outlines or gradients, white paper with grey-green rules. Every drawing uses `viewBox="0 0 240 180"`, and its resting pose must already look finished and make the tool clear.

| Tool | Resting pose | What happens |
|---|---|---|
| `merge` | Two sheets apart, slightly turned; an open red stapler over their top corner | Sheets slide together, the stapler presses once, a staple is left behind |
| `split` | One sheet with a dashed line across it; scissors with red handles at its right edge | Scissors snip along the line, and the two halves move apart |
| `id-photo` | A portrait print, drawn as a simple head and shoulders, on a yellow patterned background; a small camera | The camera flashes and a plain light blue background wipes across |
| `edit` | Three cards numbered 1, 3, 2 | 3 and 2 swap in an arc |
| `convert` | A blue machine with a photo going in at the top and a sheet coming out below | The photo goes in, the sheet comes out |
| `compress` | A green screw press over a thick stack of paper | The plate comes down and the stack gets thinner |
| `crop` | A sheet on a yellow trimmer with its arm raised | The arm comes down and a strip falls away |
| `add-pages` | An open blue ring binder with a pink sheet held above it | The sheet drops onto the rings |

## Motion

- Each object plays **once**, for 1.4 s or less, when it first comes into view. Objects that appear together start 250 ms apart, so a full desk finishes in under 5 s. Nothing loops.
- It plays again when a mouse points at it or the keyboard reaches it. Nothing waits for an animation: a click or tap opens the tool at once.
- An object returns to its resting pose at the end.
- Only `transform` and `opacity` are animated.
- With `prefers-reduced-motion: reduce`, nothing moves anywhere on the site. The resting pose is shown.

## Tool pages

- The tool's own drawing, 96 px wide (72 px on a phone), replaces the tinted icon square beside the page title. It plays once when the page opens.
- The drop area looks like a sheet of paper with a folded corner lying on the mat. While a file is held over it, the sheet lifts and its corner opens further.
- Files and page thumbnails settle into place when added: 220 ms each, 30 ms apart, for the first 12 only.
- Panels are plain white paper on the mat.

## Header and footer

- Header: white, all nine tabs, blue text on a blue tint for the current one. The privacy pill goes. The logo is a white sheet with a folded corner and "PDF" in `--desk-red`.
- Footer: one line. **PDF Toolkit runs in your browser. No account, no uploads, no tracking.** The three boxes go.
