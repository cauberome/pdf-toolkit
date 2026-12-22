# 1.1.1 — bug fixes and image export DPI

Status: approved 2026-12-22.

## Intent

The toolkit is for everyday PDFs: combining files, sending scans, turning
photos into a document. Four defects can silently hand back the wrong output,
and exported page images are softer than they need to be. Fix those before any
new tool is added.

## Goals

1. **Same-named images stay separate.** In Convert and Add Pages, moving or
   removing one image never duplicates, drops, or removes another.
2. **Photos land upright.** A JPEG with an orientation tag becomes a page that
   looks the way a browser shows the photo. The image is turned on the page,
   not re-encoded, so there is no quality loss.
3. **Chinese, Japanese, and Korean PDFs without embedded character maps can be
   read.** This covers text conversion, thumbnails, image export, and
   compression, which share one loader.
4. **Merge refuses unreadable files when they are added.** Every refused file
   is named; the good files still load.
5. **Image export offers Screen (150 DPI, the default) and Print (300 DPI)**,
   and the DPI is recorded inside each PNG and JPEG.
6. The README and Playwright config stop pointing at the missing `TASKS.md`.

Every defect gets a test that fails before the fix.

## Non-goals

- 600 DPI export: about 35 million pixels for A4, which phones are expected to
  refuse, for little everyday benefit.
- Changing compression. Its render scales and results stay as they are; keeping
  text selectable is a separate, later piece of work.
- Dependency upgrades, OCR, passwords, and new tools.

## Constraints

- Files never leave the device, and no third-party request is made.
- Everything is served from the site's own origin and works from a subpath.

## Approaches

**Character maps**

- *Fetch one from the site's own origin when a PDF needs it* — chosen. Adds
  about 1.6 MB in 168 files to the deployment, but a visitor downloads only
  what a document calls for. The request reveals which map was needed, and such
  a PDF will not open correctly offline unless that map is cached. The README's
  network and offline claims are corrected to say so.
- *Load every map upfront* — keeps the offline claim, but every visitor pays
  1.6 MB that most never use.

**Photo orientation**

- *Turn the image when drawing it on the page* — chosen. Lossless, same size.
- *Redraw through a canvas* — simpler, but re-encodes the photo, costing
  quality or a much larger file.

**Export resolution**

- *Named presets, 150 and 300 DPI* — chosen.
- *Keep 1x/2x and only correct the labels* — honest, but leaves the default soft
  and gives no print-standard option.

## Left to the builder

File layout, naming of internal types, and how the maps are copied into the
build.
