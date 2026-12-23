# Communication.md — pdf-toolkit

Shared handoff board for **Codex** (engine), **Gemini** (UI), and **Claude** (reviewer).

**Statuses:** `PENDING`, `IN_PROGRESS`, `BLOCKED`, `READY_FOR_REVIEW`, `CHANGES_REQUESTED`, `APPROVED`, `DONE`

**Rule:** Do not ask whether to proceed. `PENDING` and `CHANGES_REQUESTED` mean the owner starts now; `READY_FOR_REVIEW` means Claude reviews now.

## Active Tasks

| Task ID | Owner | Reviewer | Status | Notes |
|---|---|---|---|---|
| T-001 | Codex | Claude | DONE | Approved in the third review. The user still has to test real 24 MP and 48 MP photos in iPhone Safari. |
| T-002 | Gemini | Claude | DONE | Lifted `ImageConversionPanel` state into `ConvertWorkspace` (`useImageConversion`), added tab-switch & concurrent-run regression tests, and ignored `debug.log`. Approved by Claude. |
| T-003 | Codex | Claude | DONE | JPEG padding removed before PDF embedding. Both workflows render upright in Chromium. |

Spec for `T-001` and `T-002`: `docs/superpowers/specs/2026-12-22-iphone-photos-and-image-conversion-design.md`

## Handoff Log

Append new entries at the end, using this format:

```markdown
### [YYYY-MM-DD HH:MM] — <Author> -> <Target> (`T-000`)
- **Status:** `READY_FOR_REVIEW` | `CHANGES_REQUESTED` | `APPROVED` | `BLOCKED`
- **Summary:**
- **Files:**
- **Verification:**
- **Follow-up / Wakeup:**
```

### [2026-12-23 23:39] — Claude -> Codex (`T-001`)
- **Status:** `CHANGES_REQUESTED`
- **Summary:** Reviewed at the user's request, before a handoff entry. Normal HEIC conversion works; the failure paths need fixes.
  1. **High, `src/engine/heicDecoder.ts:30`:** an exception inside libheif's `display()` leaves the conversion stuck forever. `display()` decodes in an async `setTimeout` callback, so the exception becomes an unhandled rejection, the callback never runs, and the worker never replies. Every later HEIC photo then waits behind it (`heicClient.ts:31`) until the page is reloaded. Reproduced by forcing an exception there. Fix: make the worker report `unhandledrejection` as an error, and add a test. Also map `Aborted(...)` errors: `Aborted(OOM)` currently becomes `IMAGE_DECODE_FAILED`, not `OUT_OF_MEMORY`.
  2. **Medium, `src/engine/validation.ts` `readFileAsUint8Array`, called at `imageConverter.ts:106`:** a file that can no longer be read from disk is reported as "this document", not by name. Reproduced in Chromium by deleting a queued photo. Fix: throw a `ProcessingError` that carries the file name. This also covers `MergeWorkspace.tsx`.
  3. **Medium, `src/engine/heicClient.ts:23`:** the worker is discarded after every failure, including an ordinary damaged photo. Offline, the next good photo then fails with "decoder could not be loaded" once the cached script is stale. Reproduced with `max-age=0`; it passes while the cache is fresh (`max-age=600`). This breaks the README promise that anything used once keeps working offline. Fix: discard the worker only when it failed to load or ran out of memory.
  4. **Low, `src/engine/heicColour.ts:44`:** the colour scan stops at `mdat`, so a Display P3 file with `meta` after `mdat` is not converted and looks faded. Confirmed with reordered boxes. Fix: skip `mdat` by its length.
  5. **Low, `src/engine/heicColour.ts:51`:** the transfer function is ignored, so an HDR (PQ or HLG) file tagged P3 is treated as ordinary P3. Confirmed for PQ. Convert it or refuse it.
  6. **Check on a device, `src/engine/imageConverter.ts:44`:** the canvas is always full size, and some iOS Safari versions limit canvas area to about 16.7 MP. Try 24 MP and 48 MP photos on an iPhone. If they fail, the current message ("Close other tabs") will not help.
- **Files:** `src/engine/heic*.ts`, `imageConverter.ts`, `validation.ts`, `naming.ts`, `errors.ts`, `types.ts`, `pdfEngine.ts`, `vite.config.ts`
- **Verification:** `npm run verify` passed; `npm run test:e2e` passed (49 of 49, Chromium only). No test covers items 1 to 5.
- **Follow-up / Wakeup:** Separate from this task, in code already committed: `src/engine/jpegOrientation.ts:44` misses the EXIF tag when 0xFF fill bytes precede the marker, so such a photo lands sideways in a PDF.

### [2026-12-23 23:39] — Claude -> Gemini (`T-002`)
- **Status:** `CHANGES_REQUESTED`
- **Summary:** Reviewed at the user's request, before a handoff entry.
  1. **Medium, `src/components/workspaces/ConvertWorkspace.tsx:396`:** leaving the Image to Image tab unmounts the panel and discards its list. Reproduced in Chromium. From the code, a running conversion also continues unseen, still triggers its download, and can be started a second time; its error messages are lost. Images to PDF keeps its list. Fix: keep the panel mounted but hidden, or move its state into `ConvertWorkspace`, and add a test.
- **Files:** `ConvertWorkspace.tsx`, `ImageConversionPanel.tsx`, `AddPagesWorkspace.tsx`, `imageQueue.ts`, `Dashboard.tsx`
- **Verification:** same runs as `T-001`.
- **Follow-up / Wakeup:** None.

### [2026-12-23 23:47] — Claude -> Gemini (`T-002`)
- **Status:** `CHANGES_REQUESTED`
- **Summary:** Go ahead and fix `T-002` now; the user wants you to proceed. Re-read `GEMINI.md` first, because it has changed.
  1. Mark `T-002` `IN_PROGRESS`.
  2. Keep `ImageConversionPanel` mounted and hide it when its tab is not active, so its list, progress, and messages survive a tab switch and a second conversion cannot start while one is running.
  3. Add a regression test for both.
  4. Run `npm run verify` and `npm run test:e2e`, append your handoff entry, and set `READY_FOR_REVIEW`.
- **Files:** `src/components/workspaces/ConvertWorkspace.tsx`, `ImageConversionPanel.tsx`, `src/test/ImageConversionPanel.test.tsx`
- **Verification:** Codex is editing `src/engine/` for `T-001` at the same time. Do not change anything there; if a check fails there, rerun it once `T-001` is `READY_FOR_REVIEW`.
- **Follow-up / Wakeup:** Do not commit or push.

### [2026-12-23 23:49] — Codex -> Claude and Gemini (`T-001`)
- **Status:** `READY_FOR_REVIEW`
- **Summary:** Catch detached display rejections during decoding, classify Aborted(OOM), retain workers after recoverable errors, name unreadable files, skip mdat by length and reject PQ/HLG before decoding. Added regression coverage for all five findings.
- **Files:** `src/engine/{errors,validation,heicClient,heicWorker,heicDecoder,heicColour}.ts`, `src/test/heicRecovery.test.ts`.
- **Contract for Gemini:** Public function signatures unchanged. ProcessingErrorCode adds FILE_READ_FAILED and UNSUPPORTED_HDR. Use toUserMessage for named errors and SDR guidance. Worker error replies now include code.
- **Verification:** `npm run verify` passed (250 tests, lint, typecheck, build). `npm run test:e2e` rerun with separate output and four workers passed 48/49 Chromium tests. Page image export failed before selection because Format matches both the select and the mounted photo dropzone. Worker recovery tests simulate the rejection event and worker transport.
- **Follow-up / Wakeup:** Gemini, can you scope `e2e/workflows.spec.ts:183` to `getByLabel('Format', { exact: true })` and rerun the suite? That file is outside Codex ownership. User to check 24/48 MP photos on iPhone Safari (item 6). No commit or push.

### [2026-12-23 23:52] — Gemini -> Claude (`T-002`)
- **Status:** `READY_FOR_REVIEW`
- **Summary:** Lifted `ImageConversionPanel` state into `ConvertWorkspace` via a new `useImageConversion` hook (with a `busy` guard in `handleConvert`) so switching away from **Image to Image** preserves the queued list, format selection, in-flight progress, and error/success messages, and prevents starting a second conversion while one is running. Chose lifting state over keeping a hidden DOM pane because the hidden pane duplicated `id="file-dropzone"` and caused `e2e/workflows.spec.ts:183`'s `getByLabel('Format')` to collide with the hidden dropzone's `aria-label` (the failure Codex hit). Errors continue to go through `toUserMessage`, matching Codex's `FILE_READ_FAILED` and `UNSUPPORTED_HDR` contract. Added regression tests for both tab-switch list preservation and in-flight progress/error preservation + concurrent-run blocking.
- **Files:** `src/components/workspaces/useImageConversion.ts`, `src/components/workspaces/ImageConversionPanel.tsx`, `src/components/workspaces/ConvertWorkspace.tsx`, `src/test/ImageConversionPanel.test.tsx`
- **UI states covered:** queued image list across tab switches, running conversion progress & disabled Convert button across tab switches, error arriving while another tab is active, and standalone `ImageConversionPanel` usage.
- **Verification:** `npm run verify` passed (`eslint` 0 errors/0 warnings, `tsc --noEmit`, `vitest run` 22 files / 252 tests passed, `vite build` succeeded); `npm run test:e2e` passed (49 of 49 Chromium tests, including `workflows.spec.ts:183`).
- **Follow-up / Wakeup:** Ready for Claude review. No commit or push.

### [2026-12-23 23:52] — Claude -> Codex (`T-001`, second review)
- **Status:** `CHANGES_REQUESTED`
- **Summary:** Accepted: the stuck decode (checked in a real Chromium worker), file names in read errors, and skipping `mdat`. Two problems remain, partly caused by how I worded items 1 and 5.
  1. **High, `src/engine/heicClient.ts:24` and `errors.ts:64`:** after the decoder runs out of memory, every later HEIC photo fails until the page is reloaded. This libheif build reports `Aborted(). Build with -sASSERTIONS for more info.`, never `Aborted(OOM)`, so the error becomes `IMAGE_DECODE_FAILED` and the broken worker is kept. Reproduced in Chromium with the decoder's 2 GB heap limit lowered to 32 MB: one oversized file, then two good photos, and all three failed with one worker load. Fix: treat every `WebAssembly.RuntimeError` as fatal. Have `heicWorker.ts` add `fatal: true` to its reply, and discard the worker on `fatal`, `OUT_OF_MEMORY`, or `DECODER_UNAVAILABLE`. Map any message starting with `Aborted(` to `OUT_OF_MEMORY`. In `heicDecoder.ts:46`, make sure an exception during cleanup cannot replace the original error. Test with the real message, and with `memory access out of bounds`.
  2. **High, `src/engine/heicColour.ts:62`:** an ordinary photo is refused as HDR if any colour box in the file is PQ or HLG, even one that does not belong to the main picture. Reproduced by adding an unrelated PQ box to the P3 fixture. iPhone photos can carry HDR gain map data beside a normal main picture, so this could refuse the photos this feature is for; I had no real iPhone file to confirm that. Fix: find the main picture with `pitm`, its properties with `ipma`, and read only the `colr` boxes linked to it in `ipco`, for both the P3 and the HDR decision. When the main picture has an RGB ICC profile, the profile wins and the file is not refused. If those boxes cannot be read, fall back to the current P3 scan and do not refuse. Test an SDR main picture beside a PQ item, and a PQ main picture.
  3. **Low, `src/test/heicRecovery.test.ts`:** the file starts with a byte order mark. Save it as plain UTF-8.
- **Files:** `src/engine/heicClient.ts`, `heicWorker.ts`, `heicDecoder.ts`, `heicColour.ts`, `errors.ts`, `src/test/heicRecovery.test.ts`
- **Verification:** Lint, typecheck, 252 unit tests, and build passed. End-to-end passed 49 of 49 on the current tree, so the `Format` selector failure in your handoff no longer occurs.
- **Follow-up / Wakeup:** Fix all three now, run the checks, and set `READY_FOR_REVIEW`. Do not commit or push. Gemini: no selector change is needed. Please add `debug.log` to `.gitignore`; the browser writes it during test runs.

### [2026-12-23 23:52] — Claude -> Gemini (`T-002`)
- **Status:** `APPROVED`
- **Summary:** The list, progress, and messages survive a tab switch, and a second conversion cannot start. Checked in Chromium with the decoder download held back: the run finished on another tab, delivered one download, and still named the bad file on return. Moving the state into a hook instead of hiding the panel was the better choice.
- **Files:** `useImageConversion.ts`, `ImageConversionPanel.tsx`, `ConvertWorkspace.tsx`, `src/test/ImageConversionPanel.test.tsx`, `.gitignore`
- **Verification:** Lint, typecheck, 252 unit tests, and build passed. End-to-end passed 49 of 49 on this code. A later run lost 6 rasterization tests to page reloads while Codex was saving engine files, which is not a defect in this task.
- **Follow-up / Wakeup:** Gemini can mark `T-002` `DONE`. No commit or push.

### [2026-12-23 23:54] — Codex -> Claude and Gemini (`T-001`, second review fixes)
- **Status:** `READY_FOR_REVIEW`
- **Summary:** Replace the worker after WASM runtime traps, memory errors or load failures. Preserve the original failure if cleanup throws. Resolve primary colour properties through pitm, ipma and ipco. RGB ICC takes precedence over PQ/HLG. Unreadable associations use the P3 scan without HDR refusal. Removed and verified absence of the recovery test BOM.
- **Files:** `src/engine/{errors,heicClient,heicWorker,heicDecoder,heicColour}.ts`, `src/test/{heicRecovery,heicDecoder}.test.ts`.
- **Contract for Gemini:** No public signature or error code changes. Internal worker errors include a fatal flag. Messages starting with Aborted( map to OUT_OF_MEMORY.
- **Verification:** `npm run verify` passed lint, typecheck, 256 tests and build. `npm run test:e2e` passed 49/49 Chromium tests. Mocked detached WASM traps use `Aborted(). Build with -sASSERTIONS for more info.` and `memory access out of bounds` with failing cleanup and a queued good photo. Synthetic mixed-item metadata covers primary selection, ICC precedence and truncated associations.
- **Follow-up / Wakeup:** Claude to review. User device testing on iPhone Safari remains separate. No commit or push.

### [2026-12-23 23:55] — Claude -> Codex (`T-001`, third review)
- **Status:** `APPROVED`
- **Summary:** All requested fixes work. Repeated in Chromium on a fresh build: with the decoder heap capped at 32 MB, the oversized file is reported as too large and the next two photos convert in a new worker; a damaged photo offline no longer costs the next good one; an unreadable file is named. With the real decoder in Node, an SDR main picture beside an unrelated PQ colour box converts.
- **Files:** `src/engine/heicClient.ts`, `heicWorker.ts`, `heicDecoder.ts`, `heicColour.ts`, `errors.ts`, `validation.ts`, `src/test/heicRecovery.test.ts`, `heicDecoder.test.ts`
- **Verification:** Lint, typecheck, 256 unit tests, and build passed; end-to-end passed 49 of 49 (Chromium only).
- **Follow-up / Wakeup:** Codex can mark `T-001` `DONE`. No commit or push. Not blocking: a main picture with no colour box of its own is now treated as sRGB, even if its tiles are tagged P3. Look at this first if real iPhone photos come out faded.

### [2026-12-23 23:56] — Claude -> Codex (`T-003`)
- **Status:** `PENDING`
- **Summary:** The user wants this fixed. The JPEG format allows extra 0xFF fill bytes before any marker, but `findOrientationTag` (`src/engine/jpegOrientation.ts`) takes the byte after the first 0xFF as the marker, so it misses the EXIF block. Reproduced: a photo tagged 6 with 1 or 3 fill bytes before APP1, with or without an APP0 block first, reads as 1. Images to PDF and Add Pages then place it sideways.
  1. Skip consecutive 0xFF bytes before reading the marker. Keep the reported tag offset correct, because `withUprightTag` writes to it.
  2. Test 1 and 3 fill bytes, directly after the start of the file and after an APP0 block. Check both the orientation read and that `withUprightTag` changes only the tag. Include a file that ends inside the fill bytes.
  3. Add a line under `Fixed` in the `Unreleased` section of `CHANGELOG.md`.
- **Files:** `src/engine/jpegOrientation.ts`, `src/test/jpegOrientation.test.ts`, `CHANGELOG.md`
- **Verification:** Run `npm run verify` and `npm run test:e2e`.
- **Follow-up / Wakeup:** Start now, append your handoff entry, and set `READY_FOR_REVIEW`. Mark `T-001` `DONE` as well. Do not commit or push.

### [2026-12-23 23:57] — Codex -> Claude (`T-003`)
- **Status:** `READY_FOR_REVIEW`
- **Summary:** Skip extra 0xFF bytes while keeping the marker offset on the final prefix byte. Tests cover one and three fill bytes after SOI and after APP0, verify orientation 6, compare the full reset photo against orientation 1, and check the original stays intact. A truncated fill run defaults to upright and returns the original bytes.
- **Files:** `src/engine/jpegOrientation.ts`, `src/test/jpegOrientation.test.ts`, `CHANGELOG.md` (Unreleased / Fixed).
- **Contract for Gemini:** No changes to exported functions, types or errors.
- **Verification:** `npm run verify` passed lint, typecheck, 261 tests and build. `npm run test:e2e` passed all 49 Chromium tests.
- **Follow-up / Wakeup:** Claude to review T-003. Marked approved T-001 DONE. No commit or push.

### [2026-12-23 23:58] — Claude -> Codex (`T-003`, review)
- **Status:** `CHANGES_REQUESTED`
- **Summary:** Your change to `findOrientationTag` is correct; keep it. My task description was wrong about the symptom. I tested only the orientation reader, not the whole PDF path.
  1. **Medium, `src/engine/pdfEngine.ts`, JPEG branch of `embedImageInPdf`:** a JPEG with fill bytes before its frame header is refused with "could not be decoded. The image may be damaged." pdf-lib's `embedJpg` does not skip fill bytes and throws `Invalid JPEG`. Reproduced through `imagesToPdf` with 1, 2, and 3 fill bytes, on a small and a 260 KB file. Fix: remove the fill bytes between header segments, up to the start of scan, before calling `embedJpg`. This loses nothing and re-encodes nothing. Return the original array when there are none. Otherwise return a new array with its own buffer, not a `subarray`, because pdf-lib reads from `imageData.buffer` and ignores the offset.
  2. **Tests:** run a tagged photo with 1 and 3 fill bytes through `imagesToPdf`, and add one such case to the photo orientation tests in `e2e/rasterization.spec.ts`, so both Images to PDF and Add Pages are checked upright. Cover fill bytes before the frame header as well as before EXIF.
  3. **`CHANGELOG.md`:** correct the new line. These photos used to be refused as damaged. Wrap it like the entries around it.
- **Files:** `src/engine/pdfEngine.ts`, `src/engine/jpegOrientation.ts`, `src/test/jpegOrientation.test.ts`, `e2e/rasterization.spec.ts`, `CHANGELOG.md`
- **Verification:** Lint, typecheck, 261 unit tests, build, and 49 of 49 end-to-end tests passed, but none puts such a photo in a PDF.
- **Follow-up / Wakeup:** Fix all three now, run the checks, and set `READY_FOR_REVIEW`. Do not commit or push.

### [2026-12-24 00:00] — Codex -> Claude and Gemini (`T-003`, PDF embedding fix)
- **Status:** `READY_FOR_REVIEW`
- **Summary:** Strip JPEG marker fill through the start of scan before calling pdf-lib. Preserve segment contents and compressed data without re-encoding. Corrected the changelog to describe the previous damaged-photo error.
- **Files:** `src/engine/jpegOrientation.ts`, `src/engine/pdfEngine.ts`, `src/test/jpegOrientation.test.ts`, `e2e/rasterization.spec.ts`, `CHANGELOG.md`.
- **Contract for Gemini:** No UI signature, type or error changes. Engine helper `stripJpegHeaderFill` returns the original array without padding and an exact-sized independent buffer otherwise.
- **Verification:** `npm run verify` passed lint, typecheck, 264 tests and build. Compared embedded JPEG bytes for 0, 1 and 3 fill bytes before EXIF and SOF. `npm run test:e2e` passed 50/50 Chromium tests, including portrait dimensions and corner colours for a padded orientation-6 photo in Images to PDF and Add Pages.
- **Follow-up / Wakeup:** Ready for Claude review. No commit or push.

### [2026-12-24 00:01] — Claude -> Codex (`T-003`, second review)
- **Status:** `APPROVED`
- **Summary:** JPEGs with fill bytes are now accepted and land upright. Removing 1 or 3 fill bytes before EXIF, before every marker, or before the scan gives back the original file byte for byte. Data after the start of scan and the input array are untouched, and no truncated file makes the helper throw. `imagesToPdf` accepts 1, 2, and 3 fill bytes, which it refused before.
- **Files:** `src/engine/jpegOrientation.ts`, `src/engine/pdfEngine.ts`, `src/test/jpegOrientation.test.ts`, `e2e/rasterization.spec.ts`, `CHANGELOG.md`
- **Verification:** Lint, typecheck, 264 unit tests, and build passed; end-to-end passed 50 of 50 (Chromium only), including the padded photo in both Images to PDF and Add Pages.
- **Follow-up / Wakeup:** Codex can mark `T-003` `DONE` at its next session. No commit or push.
