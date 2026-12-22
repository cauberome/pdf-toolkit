# Bug Fixes and Export DPI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix four wrong-output bugs and give image export real 150 and 300 DPI choices.

**Architecture:** Each fix stays inside the existing engine/workspace split. New
byte-level logic goes in small pure modules under `src/engine/`; the pdf.js
character maps are copied from `pdfjs-dist` by a Vite plugin, not vendored.

**Tech Stack:** TypeScript, React 18, pdf-lib, pdf.js 4.10, Vite 6, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-22-bug-fixes-and-export-dpi-design.md`

## Global Constraints

- No third-party request; assets come from the site's own origin and work from a subpath.
- No new dependency.
- Compression output does not change (`RenderScale` 1 and 2 stay at 1.5 and 3).
- Every bug has a test that fails before its fix.

## Review Focus

- Mirrored photos (orientations 2, 4, 5, 7): drawn as a browser shows them. (Task 2)
- A truncated or malformed EXIF block: treated as upright, never an error. (Task 2)
- A PDF that opens but forbids editing: refused in Merge when added, not at merge time. (Task 4)
- A non-PDF dropped alongside PDFs: named, not silently skipped. (Task 4)
- A JPEG with no JFIF header: still gets its DPI recorded. (Task 5)

---

### Task 1: Same-named images stay separate

**Files:** Create `src/components/workspaces/imageQueue.ts`; modify
`ConvertWorkspace.tsx`, `AddPagesWorkspace.tsx`; test `src/test/imageQueue.test.tsx`.

**Interfaces:** `type QueuedImage = { id: string; file: File }`;
`queueImages(files: File[]): QueuedImage[]`;
`reorderById<T extends { id: string }>(items: T[], order: { id: string }[]): T[]`.

- [x] Test, in each workspace: add two `image.png` files of different sizes,
  move the first down, expect both sizes listed in swapped order; remove one,
  expect exactly the other to remain.
- [x] Run, see it fail; implement; run, see it pass.

### Task 2: Photos land upright

**Files:** Create `src/engine/jpegOrientation.ts`; modify `pdfEngine.ts`,
`advancedPdfEngine.ts`; test `src/test/jpegOrientation.test.ts`, `e2e/rasterization.spec.ts`.

**Interfaces:** `type JpegOrientation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8`;
`readJpegOrientation(bytes: Uint8Array): JpegOrientation` (1 when absent or invalid);
`EmbeddedImage` gains `orientation`, and its `width`/`height` are as displayed;
`drawEmbeddedImage(page: PDFPage, embedded: EmbeddedImage): void`.

- [x] Unit tests: big- and little-endian tags, no tag, value 9, truncated block.
- [x] Browser test: for orientations 1–8, a JPEG with four coloured corners goes
  through `imagesToPdf` and `addPagesToPdf`; the rendered page's corners match
  what the browser itself draws for that JPEG.
- [x] Run, see failures; implement with a transformation matrix; run, see passes.

### Task 3: Character maps

**Files:** Create `src/engine/cMapUrl.ts`, `src/test/cMapUrl.ts`; modify
`vite.config.ts`, `src/engine/pdfDocument.ts`; test
`src/test/pdfTextExtractor.test.ts`, `e2e/workflows.spec.ts`.

**Interfaces:** `cMapUrl.ts` default-exports an absolute URL ending in `/`.
Vite plugin `pdfCMaps()` serves `/cmaps/` in dev and emits `dist/cmaps/`.

- [x] Fixture `createCjkPdf()`: Type0 font, `/UniCNS-UCS2-H`, nothing embedded, text 中文測試.
- [x] Unit test: `extractPdfDocument` returns 中文測試. Browser test: the Markdown
  download contains it, and every request stays on the site's origin.
- [x] Run, see failures; implement; run, see passes. Build; expect 168 `.bcmap` files.

### Task 4: Merge refuses unreadable files on arrival

**Files:** Modify `MergeWorkspace.tsx`, `pdfEngine.ts`; test `failureRecovery.test.tsx`.

- [x] Tests: a damaged PDF, a locked PDF, and a text file added with one good PDF
  leave only the good one queued and one alert naming all three.
- [x] Run, see failure; validate with `loadPdfDocument` (the library that merges)
  and classify a page-tree failure as `CORRUPT_PDF`; run, see pass.

### Task 5: 150 and 300 DPI export

**Files:** Create `src/engine/imageDpi.ts`; modify `pdfRenderer.ts`,
`ConvertWorkspace.tsx`; test `src/test/imageDpi.test.ts`, `e2e/workflows.spec.ts`.

**Interfaces:** `type ExportDpi = 150 | 300`;
`withDpi(bytes: Uint8Array, format: ImageFormat, dpi: number): Uint8Array`;
`exportPageImages(source, format, pages, dpi: ExportDpi): Promise<Blob[]>`.

- [x] Unit tests: PNG gains one valid `pHYs` (5906 and 11811 px/m); JFIF density
  is rewritten in place; a JPEG without JFIF gains a header.
- [x] Browser test: a 612×792 page exports at 1275×1650 (default) and 2550×3300.
- [x] Run, see failures; implement; run, see passes. Menu: "Screen (150 DPI)", "Print (300 DPI)".

### Task 6: Documentation and full verification

- [x] README: export sizes, network and offline claims, `TASKS.md` reference,
  project layout. Remove `TASKS.md` from `playwright.config.ts` and `workflows.spec.ts`.
- [x] CHANGELOG `[Unreleased]` entry; no version or date until release.
- [x] `npm run verify`, the full browser suite, and `dist/` served from a subpath.
