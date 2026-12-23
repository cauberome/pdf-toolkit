# The Desk Redesign Implementation Plan

> **For agentic workers:** Gemini implements this through `Communication.md`, one task at a time, and Claude reviews each one. Follow `GEMINI.md`. Work test-first: write the listed tests, see them fail, then implement. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the dark theme and identical boxes with a light desk where each tool is an animated object that shows what it does.

**Architecture:** All colour moves into tokens in `theme.css`. Eight SVG drawings live in one folder and are used by both the home page and the tool pages. CSS does the animation; one small hook decides when an object plays.

**Tech Stack:** React 18, TypeScript, CSS, inline SVG. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-24-desk-redesign-design.md`. Read it first. It holds every colour, line of text, drawing, and timing that this plan refers to.

## Global Constraints

- Do not touch `src/engine/`, routes, tool behaviour, page headings, or the names of buttons inside the tools.
- System fonts only. No font files, packages, image files, or requests to other hosts.
- No colour values in `.tsx` files; use tokens. The only exceptions are the ID photo background values in `IdPhotoBackground.tsx` (`#ffffff`, `#e6e6e6`, `#4a90d9`) and `IdPhotoWorkspace.tsx` (`#dbeafe`), because they are written into the user's photo.
- Animate `transform` and `opacity` only. Nothing moves under `prefers-reduced-motion: reduce`.
- Before each handoff: `npm run verify` and `npm run test:e2e`. Do not commit or push.

## Review Focus

Each has a test in the task named.

1. White text left over from the dark theme disappears on white panels, mostly in selected tabs, inputs, and alerts (Task 1).
2. Crop guides and labels drawn over a photo must stay visible on both light and dark pictures (Task 1).
3. With reduced motion on, every object is still complete and every tool still opens (Task 2).
4. On a touch screen there is no hover: objects play as they scroll into view, and the first tap opens the tool (Task 2).
5. Adding 100 pages must not make the last thumbnail wait (Task 3).

---

### Task 1: Light theme (T-011)

**Files:**
- Modify: `src/styles/theme.css`, `src/styles/index.css`, and every component that holds a colour (find them with `grep -rnE "#[0-9a-fA-F]{3,8}\b|rgba?\(" src/components`)
- Create: `src/test/theme.test.tsx`

**Interfaces:**
- Produces: the tokens in the spec's Colour section, under those exact names. Existing token names stay, except `--gradient-*` and `--shadow-glow*`, which are deleted along with every use.

- [ ] **Step 1: Write the failing tests** in `theme.test.tsx`, reading the source files with `node:fs`:
  - `has no colour values in components`: no hex, `rgb(`, `rgba(` or `hsl(` in `src/components/**/*.tsx`, apart from the four values allowed above in their own files
  - `keeps text readable`: with the WCAG contrast formula, each of `--text-primary`, `--text-secondary`, `--text-muted`, `--text-dim`, `--accent-primary`, `--accent-cyan`, `--accent-emerald`, `--accent-amber`, `--accent-rose` is at least 4.5 on `--bg-primary`, `--bg-card`, `--surface-sunken`, and all five `-light` tints; `--on-accent` is at least 4.5 on `--accent-primary` and `--accent-primary-hover`
  - `keeps input borders visible`: `--border-strong` is at least 3 on `--bg-primary` and `--surface-field`
  - `uses only defined tokens`: every `var(--name)` in `src` is defined in `theme.css`, or set in the same file
- [ ] **Step 2: Run them.** `npx vitest run src/test/theme.test.tsx`. Expected: all fail.
- [ ] **Step 3: Replace the tokens** in `theme.css` with the spec's values, and add `color-scheme: light` to `:root` so that native inputs, menus, and scrollbars are light.
- [ ] **Step 4: Update `index.css`.** The body is `--bg-primary` with 1 px `--mat-line` lines every 40 px both ways, made with two `linear-gradient`s and no `background-attachment: fixed`. `.btn-primary` is solid `--accent-primary` with `--on-accent` text. `.btn-secondary` is white with a `--border-strong` border. `.glass-panel` becomes `.panel` (rename all 15 uses): white, `--border-subtle`, `--shadow-sm`, no blur. Focus outlines use `--accent-primary`.
- [ ] **Step 5: Replace the colours in components** by what each one does:

| Now | Becomes |
|---|---|
| Dark `rgba(15,23,42,…)`, `rgba(9,13,22,…)` or `rgba(0,0,0,.2–.4)` behind an input or select | `--surface-field` with a `--border-strong` border |
| The same behind a toolbar, tab row, or inner section | `--surface-sunken` |
| `rgba(255,255,255,.02–.15)` as a fill or hover | `--surface-sunken`, or `--bg-tertiary` on hover |
| `#fff` text on a selected tab or option | the accent's text colour, on its `-light` tint, with its `-border` |
| `#fff` text on a solid colour | `--on-accent` |
| Pale text such as `#a5b4fc`, `#67e8f9`, `#6ee7b7`, `#fde68a`, `#fda4af` | the matching `--accent-*` |
| Tinted `rgba()` background or border in an accent colour | the matching `-light` or `-border` |
| Dark backdrop behind a dialog | `--overlay` |
| Marks over a photo or page: `IdPhotoFrame`, `.crop-mask`, the zoom layer on thumbnails | an `--on-photo-*` token holding **today's value** |

- [ ] **Step 6: Move the repeated styles.** The `.workspace-root`, `-header`, `-title-box`, `-icon`, `-title`, `-subtitle` and `-content` rules are repeated in the workspaces. Define them once in `index.css` and delete the copies.
- [ ] **Step 7: Look at every page** at 1280 and 390 px, both empty and with a file loaded, including a selected tab, a disabled button, all four alert types, a dialog, and the ID photo frame over one light and one dark picture. List what you looked at in the handoff.
- [ ] **Step 8: Run the checks** and hand off. Expected: all pass, with no existing test changed.

### Task 2: The desk (T-012)

**Files:**
- Create: `src/components/desk/tools.ts`, `src/components/desk/DeskArt.tsx`, `src/components/desk/desk.css`, `src/components/desk/usePlayOnce.ts`, `src/test/Desk.test.tsx`
- Modify: `src/components/dashboard/Dashboard.tsx`, `src/components/common/Header.tsx`, `src/components/common/Footer.tsx`, `src/test/components.test.tsx`, `src/test/integration.test.tsx`, `e2e/workflows.spec.ts`

**Interfaces:**
- Consumes: the tokens from Task 1.
- Produces:

```ts
// tools.ts: the one list of tools, in the order of the spec's home page table
export type ToolId = 'merge' | 'split' | 'id-photo' | 'edit' | 'convert' | 'compress' | 'crop' | 'add-pages';
export const TOOLS: ReadonlyArray<{ id: ToolId; title: string; line: string }>;

// DeskArt.tsx: decorative, so aria-hidden. Adds data-playing="true" while playing.
export function DeskArt(props: { tool: ToolId; playing: boolean; onDone: () => void }): JSX.Element;

// usePlayOnce.ts
/** Plays once when `ref` is first 60% visible, after `delayMs`. `play` replays; it is ignored while playing. */
export function usePlayOnce(ref: RefObject<Element>, delayMs?: number): { playing: boolean; play: () => void; done: () => void };
```

- [ ] **Step 1: Write the failing unit tests** in `Desk.test.tsx`:
  - `shows all eight tools`: the headings equal the eight names in the spec, in order
  - `opens a tool from its button`: clicking the button named `Merge PDFs` calls `onNavigate('merge')`, and the same for the other seven
  - `plays on hover and on focus`: `pointerenter` with `pointerType: 'mouse'`, and focus, each set `data-playing="true"`; `pointerType: 'touch'` does not
  - `opens while an object is still playing`: a click during `data-playing` still navigates
  - `never plays with reduced motion`: with `matchMedia` returning `matches: true`, no object gets `data-playing="true"` on sight, hover, or focus
  - `works without IntersectionObserver`: with it undefined, the page renders and nothing plays by itself
  - `says uploads once`: the text "never uploaded" appears exactly once on the home page
- [ ] **Step 2: Write the failing end-to-end tests** in `workflows.spec.ts`:
  - `the desk is compact on a phone`: at 390×844, `scrollHeight` of `#/` is at most 1,900, and there is no sideways scroll
  - `one tap opens a tool`: in a context with `hasTouch: true`, one `tap()` on Split PDF goes to `#/split`
  - `the desk settles`: 6 s after loading at 1280×1000, `document.getAnimations()` has nothing running
  - `reduced motion keeps the desk still`: with `reducedMotion: 'reduce'`, nothing is running 500 ms after loading, and all eight drawings are visible
- [ ] **Step 3: Run them.** Expected: all fail.
- [ ] **Step 4: Draw the eight objects** from the spec's drawings table. Put the moving parts in `<g>` elements with a class each, and their keyframes in `desk.css` under `[data-playing="true"]`. Set `transform-box: view-box` with the pivot in SVG units, so that the stapler, scissors, and trimmer turn around their hinges. The first and last keyframes are the resting pose. Call `onDone` from the `animationend` of the longest part. Start with `merge` and `split`, get those two right, and match the other six to them.
- [ ] **Step 5: Rebuild `Dashboard.tsx`** to the spec's text and grid areas. Each tool is an `<li>` holding the drawing, an `<h3>` that contains the `<button>`, and the line, linked with `aria-describedby`. The button's `::after` covers the whole `<li>`, so the drawing can be clicked too. On hover the name is underlined. Stagger `delayMs` by 250 ms among objects that come into view together.
- [ ] **Step 6: Restyle `Header.tsx` and `Footer.tsx`** to the spec. Keep the nine tabs and the `PDF Toolkit Home` name. Tab names still collapse to icons at 1160 px and below; give each tab an `aria-label` so that it keeps its name there.
- [ ] **Step 7: Update the old tests** that name what this removes: `Next-Gen Browser PDF Engine` and `Fast, Private & In-Browser` in `integration.test.tsx`, and the `Open …` labels in `components.test.tsx`. Point them at the new heading and button names; do not remove their other checks.
- [ ] **Step 8: Run the checks** and hand off.

### Task 3: Tool pages (T-013)

**Files:**
- Create: `src/components/common/WorkspaceHeader.tsx`
- Modify: all eight `*Workspace.tsx`, `Dropzone.tsx`, `OrderedFileList.tsx`, `ThumbnailGrid.tsx`, `src/styles/index.css`, `src/test/Desk.test.tsx`, `e2e/workflows.spec.ts`

**Interfaces:**
- Consumes: `DeskArt`, `usePlayOnce`, `ToolId` from Task 2.
- Produces: `WorkspaceHeader(props: { tool: ToolId; title: string; subtitle: string; children?: ReactNode })`. `children` holds the buttons some pages show on the right.

- [ ] **Step 1: Write the failing tests.**
  - Unit, `each tool page shows its own drawing`: all eight pages keep today's `<h1>` text and contain the `DeskArt` for their tool
  - Unit, `late items do not wait`: with 100 thumbnails, items 1 to 12 have delays of 0 to 330 ms, and items 13 to 100 have no animation
  - Unit, `reordering does not replay`: moving a file up does not restart the settling animation on files already in the list
  - End to end, `reduced motion keeps tool pages still`: with `reducedMotion: 'reduce'` and two files added on `#/merge`, nothing is running after 500 ms
- [ ] **Step 2: Run them.** Expected: all fail.
- [ ] **Step 3: Add `WorkspaceHeader`** and use it on all eight pages in place of the copied header markup.
- [ ] **Step 4: Restyle `Dropzone`** as the sheet with the folded corner. Make the corner with `clip-path` and a small triangle; opening it scales the triangle. Keep its ids, labels, keyboard use, and the `Choose File(s)` text.
- [ ] **Step 5: Add the settling animation** to `OrderedFileList` and `ThumbnailGrid`, for newly added items only.
- [ ] **Step 6: Add one rule in `index.css`** that sets `animation: none` and `transition: none` for everything under `prefers-reduced-motion: reduce`. Exempt `.animate-spin` and the progress bar, which show that work is still going on.
- [ ] **Step 7: Run the checks** and hand off.
