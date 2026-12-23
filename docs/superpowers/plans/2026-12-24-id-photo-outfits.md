# ID Photo Outfits Implementation Plan

> **For agentic workers:** Codex and Gemini implement this through `Communication.md`, one task at a time, and Claude reviews each one. Follow `AGENTS.md` or `GEMINI.md`. Work test-first: write the listed tests, see them fail, then implement. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let someone place a ready-made formal outfit on a General photo, for CVs, school cards, and work cards.

**Architecture:** A data file lists the outfits. A pure engine module finds the neck, positions the outfit, and draws it over the background result. The preview and the export call the same drawing function. The page adds one section and three pointer modes.

**Tech Stack:** TypeScript, Canvas 2D, React 18. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-24-id-photo-outfits-design.md`. Read it first; it holds the wording, limits, and picture rules this plan refers to.

## Global Constraints

- Outfits work only when `preset.id === 'general'`. The engine refuses anything else, whatever the UI asks.
- Files never leave the browser. Nothing is fetched from another host, and nothing is stored.
- The photo's own pixels are never resampled.
- No real person's photo and no unlicensed picture goes into the repository. Tests draw their own outfit on a canvas.
- With `OUTFITS` empty, the page looks and behaves exactly as it does today.
- Before handoff: `npm run verify` and `npm run test:e2e`. Nobody commits; Claude does that after the owner agrees.

## Review Focus

Each has a test in the task named.

1. Switching from General to a passport removes the outfit from the preview **and** the exported file (Tasks 1 and 2).
2. Long hair hides the neck: the outfit still lands in a sensible place (Task 1).
3. A tilted outfit clears the person's own shoulders at the same tilt (Task 1).
4. The exported file matches the preview at a different size (Task 1).
5. An outfit picture that fails to load gives a clear message, and keeps the photo, the background, and the previous outfit (Tasks 1 and 2).

---

### Task 1: Outfit engine (T-014, Codex)

**Files:**
- Create: `src/engine/outfits.ts`, `src/engine/outfitLayer.ts`, `src/test/outfitLayer.test.ts`
- Modify: `src/engine/idPhoto.ts`, `src/engine/errors.ts`, `src/test/idPhoto.test.ts`, `e2e/harness/`, `e2e/rasterization.spec.ts`

**Interfaces:**
- Consumes: `PersonMask`, `paintMask`, `replaceCanvasBackground`, `headGuide`.
- Produces:

```ts
// outfits.ts. Points are in the picture's own pixels.
export type Outfit = {
  id: string; label: string;
  /** Relative to the site root, such as 'outfits/dark-suit-wide.webp'. Resolve against the document base, as the person detector does. */
  file: string;
  width: number; height: number;
  /** Where the collar meets the neck, as seen in the picture. */
  collarLeft: { x: number; y: number }; collarRight: { x: number; y: number };
};
export const OUTFITS: readonly Outfit[] = [];

// outfitLayer.ts
/** x and y: middle of the collar, as fractions of the frame. scale: outfit width divided by frame width. */
export type OutfitPlacement = { x: number; y: number; scale: number; degrees: number };
export type OutfitLayer = {
  outfit: Outfit; picture: CanvasImageSource; placement: OutfitPlacement;
  /** Same crop as the person mask. 255 shows the outfit, 0 shows the photo. Painted with paintMask. */
  visible: PersonMask;
  /** findNeck() of the mask as detected, before any brush stroke, so that painting never moves the outfit or its clearing. */
  neck: Neck | null;
};
export function loadOutfit(outfit: Outfit): Promise<HTMLCanvasElement>;
export function fullyVisible(mask: PersonMask): PersonMask;
/** y, left, right: the narrowest row and its edges (often the jaw). chin: row of the chin. head: crown to chin.
 *  left and right are fractions of the frame's width; y, chin and head are fractions of its height. */
export type Neck = { y: number; left: number; right: number; chin: number; head: number };
/** null when there is no clear narrow part. */
export function findNeck(mask: PersonMask): Neck | null;
export function fitOutfit(outfit: Outfit, mask: PersonMask, guide: ReturnType<typeof headGuide>): OutfitPlacement;
/** Draws steps 1 to 4 of the spec on a canvas that already holds the cropped photo, at any size. */
export function drawWithOutfit(ctx: CanvasRenderingContext2D, background: { colour: string; mask: PersonMask }, layer: OutfitLayer): void;

// idPhoto.ts: IdPhotoRequest gains
outfit?: OutfitLayer;
```

- **Placement and clearing** (corrected 2026-12-24 after a trial on four portraits; the first version of this plan put the collar on the narrowest row, which is the jaw on anyone wearing a collar). `W` and `H` are the crop's width and height, and lengths below are in crop pixels:
  - *Row spans:* use one continuous run per row, not the outermost edges. The centre column is the middle of the widest run in the first row that has a run of at least 6% of the width. In each row take the run that contains that column, or the first run if none does.
  - *Narrowest row:* walk down from the crown and stop at the shoulders. A search of the whole frame finds the waist, arms or hands when more of the body is in the picture. Keep `widest`, the widest span so far including this row, and `best`, the narrowest accepted span with the `widest` it had then.
    - Stop when a row was accepted and this span is at least `1.3 × best` and at least `1.1 ×` the `widest` stored with it.
    - Accept a row only if its span is at least 6% of the width and at most `0.85 × widest`; it is at least `0.5 × widest` below the crown, in crop pixels; `widest` is at least a quarter of the widest span from here down (this skips a bun or a tuft of hair); and the widest span from here down is at least `1.3 ×` this span.
    - There is no limit tied to the height of the frame.
  - *Head height* = the smaller of `narrowest width / 0.48` and `widest run from the crown down to that row / 0.75`. *Chin* = first mask row + head height.
  - *Collar:* middle at the middle of the narrowest row, `0.05 × head height` above the chin. Distance between the collar points = `0.56 × head height`.
  - *Extra clearing,* only when there is a neck: from the narrowest row down, clear the person outside two lines. They start at that row's left and right edges and run straight to `0.22 × head height` either side of the collar's fitted middle at the collar's fitted row, then go straight down. They never move outward. Fade over `0.02 × head height` outside each line. These lines belong to the person, so dragging, resizing or tilting the outfit does not move them. The rule in Step 4 still applies as well.
- New `ProcessingErrorCode`s and messages:
  - `OUTFIT_NOT_ALLOWED`: `Outfits can only be added to a General photo.`
  - `OUTFIT_UNAVAILABLE`: `That outfit could not be loaded. Check your connection, then try again.`

- [ ] **Step 1: Write the failing unit tests**, with drawn masks and a drawn outfit:
  - `findNeck` returns the narrow part of a head-neck-shoulders shape within 2% of the frame height
  - `findNeck` returns `null` when the head and shoulders are one block, as with long hair, and when the mask is empty
  - `fitOutfit` with a neck follows the placement rule above, for a square crop and for a 3:4 crop
  - a separate blob beside the neck (a chair or a flag) changes neither `findNeck` nor the fit
  - when the narrowest row is too wide, the head-width limit decides the head height
  - a half-length figure (head 30% of the frame's height, with a waist and hands narrower than the neck) gives the same `chin` as the same figure cropped close, within 3% of the head height
  - a small bun above the head is not taken for the head
  - `fitOutfit` without a neck puts the collar 4% of the frame height below `guide.chin`, with scale 1.1 and 0 degrees
  - scale stays within 0.5 to 2 times the fitted value, and degrees within -15 to 15, when `drawWithOutfit` is given more
  - `renderIdPhoto` rejects with `OUTFIT_NOT_ALLOWED` for each of the four other presets, and with `INVALID_SELECTION` when there is an outfit but no background, or when `visible` belongs to another crop
- [ ] **Step 2: Write the failing browser tests** through the harness, on a drawn portrait with green clothes:
  - no green pixel is left outside the outfit below the collar points, at 0 and at 12 degrees
  - everything above the narrowest row, and everything between the two clearing lines and above the outfit, is identical, pixel for pixel, to the same photo without an outfit
  - with shoulders that start well above the fitted collar, no green is left beside the neck beyond the fade
  - painting `remove` on the background mask at the jaw changes only the painted area
  - an area painted `remove` on `visible` shows the photo, green included
  - drawn at 320 px and at full size, then compared at 320 px, the average difference is under 3 levels
- [ ] **Step 3: Run them.** Expected: all fail.
- [ ] **Step 4: Implement.** For the clearing in step 2 of the spec, turn each frame pixel back into outfit coordinates. A pixel is cleared when it is left of and below `collarLeft`, or right of and below `collarRight`. Work in strips like `replaceCanvasBackground`, so that a 48 MP photo does not need several full-size buffers. Reuse the edge handling already in `personMask.ts`; do not write a second one.
- [ ] **Step 5: Run the checks** and hand off. Give the time and memory for a 12 MP crop.

### Task 2: Outfit controls (T-015, Gemini)

**Files:**
- Create: `src/components/workspaces/IdPhotoOutfits.tsx`
- Modify: `IdPhotoWorkspace.tsx`, `IdPhotoFrame.tsx`, `IdPhotoBackground.tsx`, `src/test/IdPhotoWorkspace.test.tsx`, `e2e/workflows.spec.ts`

**Interfaces:**
- Consumes: everything Task 1 produces. The preview calls `drawWithOutfit`, never its own version. Keep the mask as it was detected: `fitOutfit`, **Fit again** and `neck` use it, not the brushed one.
- Produces: `BrushToolMode` gains `'outfit'`, `'show-photo'` and `'show-outfit'`. Undo history covers both masks, in the order the strokes were made.

- [ ] **Step 1: Write the failing tests**, with `OUTFITS` mocked to two outfits:
  - with `OUTFITS` empty, nothing about outfits is on the page
  - the section shows for General only, with the two notes from the spec word for word
  - picking an outfit with no background colour applies White first, then the outfit; the person detector runs once
  - changing to Taiwan, Vietnam, or Europe removes the outfit, shows the spec's notice, and the export request has no `outfit`
  - moving the photo hides the outfit with today's "apply again" notice; choosing a colour again brings the same outfit back, fitted again
  - a failed load shows the `OUTFIT_UNAVAILABLE` message and keeps the previous outfit
  - picking a second outfit while the first is still loading ends on the second
  - Undo after one background stroke and one outfit stroke takes back the outfit stroke first
  - End to end, on a phone screen: pick, drag, resize, tilt, download, with no sideways scroll and no request to another host
- [ ] **Step 2: Run them.** Expected: all fail.
- [ ] **Step 3: Build the section** below the background controls: pictures at least 72 px high as a radio group named "Outfit", with **No outfit** first. The sliders for size and tilt, **Fit again**, and the three modes go directly under the photo, with the brush controls, so the photo stays in view on a phone. In `outfit` mode, dragging and the arrow keys move the outfit and not the photo. Controls are at least 44 px, and use the theme tokens.
- [ ] **Step 4: Run the checks** and hand off.

### Task 3: The pictures (T-016, Codex, after the owner supplies them)

**Files:**
- Create: `public/outfits/*.webp`, `public/licenses/outfits.txt`
- Modify: `src/engine/outfits.ts`, `src/test/outfitLayer.test.ts`

- [ ] **Step 1: Write the failing test** `every outfit picture meets the rules`: each file exists, is a WebP with transparency, has the listed width and height, is 1,600 px wide and at most 250 KB, has collar points inside the picture with left before right, and has an entry in `outfits.txt`.
- [ ] **Step 2: Prepare the pictures** the owner supplied: cut out the clothes, remove the hanger or label, and empty the inside of the collar. Save them to the spec's limits, and measure the collar points.
- [ ] **Step 3: Add them to `OUTFITS`** in the order of the spec, run the checks, and hand off. Claude tries each one on the four test portraits before approving.
