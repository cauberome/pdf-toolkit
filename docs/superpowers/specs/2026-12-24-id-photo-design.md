# ID Photo

Status: approved by the owner on 2026-12-24, who chose approach 1.

## Intent

Turn an ordinary photo into a portrait for a passport, an ID card, or general
use, without a studio and without uploading it. The owner needs Vietnam, Taiwan,
Europe, and Canada, and wants to change the background colour where possible.

Several of these authorities reject edited photos. The tool must help people meet
the rules, and must never quietly produce a photo that breaks them.

## Goals

1. Crop a photo to the exact size and head height of the chosen document.
2. Warn when the background is likely to be refused, so the photo can be retaken.
3. Change the background colour, but only where no ban is known.
4. State each rule's source, and what the tool cannot promise.

## Non-goals

Retouching the face, body, or clothes; straightening a tilted head; automatic face
detection; sheets of several copies for printing; visa photos; a Canadian passport
photo; output other than JPG.

## What would make this a failure

- Someone's application is refused because the tool offered an edit the authority
  bans.
- The tool claims or implies that a photo is officially approved.
- A photo, or anything about it, leaves the device.

## The documents

| Document | Size (mm) | Head, chin to crown | Background | Changing it | File |
|---|---|---|---|---|---|
| Taiwan passport | 35 x 45 | 32-36 mm | White | Off: banned | JPG, at least 413 x 531 px, at most 5 MB |
| Taiwan ID card | 35 x 45 | 32-36 mm | White | Off: banned | JPG, at least 413 x 531 px, at most 5 MB |
| Vietnam passport | 40 x 60 | 42-48 mm | White | On, with a warning | JPG, under 4 MB, at least 300 DPI |
| Europe, 35 x 45 | 35 x 45 | 32-36 mm | Light and plain | On, with a warning | JPG |
| General photo | 35 x 45, editable from 10 to 200 mm | Guide only | Any | On | JPG |
| Canada passport | none | none | none | none | Explanation only |

Notes shown with each document:

- **Taiwan:** software, app, and AI editing is banned, as are composite and
  mirrored photos. The passport rules also require the camera to be at least
  1.2 m from the face, which rules out close selfies. They are strict enough that
  cropping in an app might be questioned. A passport photo must be under 6 months
  old, an ID card photo under 2 years.
- **Vietnam:** these rules come from a 2023 news article, because the official
  site did not load. The article says the face takes about 75% of the photo; the
  head range above is our reading of that. The eyes sit two fifths of the way down.
- **Europe:** rules differ by country, so check yours. Germany does not accept
  this photo for its passports and ID cards: it takes only photos sent by a
  certified provider or its own terminals.
- **Canada:** the photo must be taken by a commercial photographer and not altered
  in any way, so the tool explains this and links to the rules. It accepts no photo.

Sources, all read on 2026-12-24:

- Taiwan passport: <https://www.boca.gov.tw/cp-16-4123-c2932-1.html>. The file
  limits come from a search summary of the same office's rules, not from this page.
- Taiwan ID card: <https://www.ris.gov.tw/documents/html/5/3/187.html>
- Vietnam: <https://baoquocte.vn/huong-dan-cach-chup-anh-de-lam-ho-chieu-pho-thong-online-231375.html>
- Europe, head height: <https://www.exteriores.gob.es/Consulados/chicago/en/ServiciosConsulares/Documents/foto.pdf>
- Europe, size and background: <https://mos.cudzoziemcy.gov.pl/media/dahpu5z1/fotografie-wymagania-en.pdf>
- Germany: <https://stadt.muenchen.de/en-old/info/digital-passport-photos.html>
- Canada: <https://www.canada.ca/en/immigration-refugees-citizenship/services/canadian-passports/photos.html>

The tool shows the link and the date the rule was checked. Rules live in one data
file, so correcting one is a small change.

## What the person sees

A new **ID Photo** tool on the home page, at `#/id-photo`.

```
Document   [ Taiwan passport            v ]   Rules checked 2026-12-24 - official page
+---------------------------+   Size         35 x 45 mm
|        - - crown - -      |   Head         32-36 mm: keep the crown between the lines
|       (    outline  )     |   Background   ! Uneven: darker on the left.
|        - - chin  - -      |                Retake against a plain white wall.
|                           |   Change background
+---------------------------+   Off: Taiwan does not accept edited photos.
 Zoom [-----o------]            [ Download JPG ]
```

1. **Choose the document.** Its rules and warnings appear at once.
2. **Add one photo:** JPG, PNG, WebP, or HEIC.
3. **Position it.** Drag and zoom under a head outline, or use the arrow keys and
   the zoom slider. The crop can never go outside the photo.
4. **Read the background check.** It is advice and never blocks the download.
5. **Change the background, where allowed.** Choose white, light grey, blue, or a
   custom colour. For Vietnam and Europe a warning says to confirm that edited
   photos are accepted. A Keep/Remove brush with undo fixes rough edges.
6. **Download** `<name>-id-photo.jpg`. The result states its size in millimetres,
   pixels, and DPI, and any limit it misses.

Switching to a document that bans changes restores the original background. The
page always says: "This helps you meet the rules. It cannot guarantee that a photo
will be accepted."

## Constraints

- Everything runs in the browser, from this site only. Nothing is stored.
- **No resampling.** The output keeps the photo's own pixels, so nothing is
  enlarged. DPI is worked out from the pixels and the print size. A photo too small
  for the document's minimum gets a warning naming the shortfall.
- JPEG quality starts at 0.95 and drops no lower than 0.8 to meet a size limit.
- The output carries no EXIF data.
- The site cannot set the headers that multithreaded WebAssembly needs, because
  GitHub Pages does not allow it. Person detection must run on one thread.
- The detector and its model download only when someone first changes a background.

## Approaches

1. **Crop and check, with background changes only where they are not banned.**
   Chosen by the owner: keeps the requested background change without putting
   Taiwanese applications at risk.
2. *Crop and check only.* Simplest and safest, but drops what the owner asked for.
3. *Background changes for every document.* Does the most, but could get an
   application rejected.

For finding the person:

- **MODNet, run by `onnxruntime-web`** - chosen. Made for portraits, with soft
  edges for hair. The model is 6.6 MB (Apache-2.0) and the runtime about 15 MB
  before compression (MIT). Both can be served from this site.
- *MediaPipe* - its model is far smaller, but its code contains a Google logging
  address and Google's terms say it sends usage metrics to Google. That breaks this
  site's no-third-party-request promise.
- *`@imgly/background-removal`* - its licence needs review, and it fetches models
  from another host by default.
- *Colour matching alone* - no download, but fails on ordinary rooms.

## The parts

**Engine (Codex)**

- `idPhotoPresets.ts`: the document table above, with sources, check dates, notes,
  and a background policy of `banned`, `check-first`, or `free`.
- `idPhoto.ts`: loads a photo through the existing `imageToCanvas`, crops, checks
  the background, blends a new one, and encodes using the existing `withDpi`. It
  refuses to change the background of a `banned` document, whatever the UI asks.
- `personClient.ts` and `personWorker.ts`: run the model in a worker and return a
  mask, with the same recovery rules as the HEIC worker.
- The model is committed under `public/models/`, pinned to revision
  `fa2fa546052fba4c08921230a26cc69a333fca12` of `Xenova/modnet`
  (`onnx/model_quantized.onnx`). Licences ship under `licenses/`.
- New errors: the detector could not be loaded, and no person was found.

**UI (Gemini)**

- `IdPhotoWorkspace.tsx`, its route, a dashboard card, and a header entry if the
  other tools have one.
- README and changelog entries, including the limits above.

## Order of work

1. **Prove the detector first.** Run MODNet in a single-threaded worker in Chromium
   on a 12 MP photo. It should finish within about 10 seconds and make no outside
   request. If it does not, stop and report; steps 2 and 3 do not depend on it.
2. Presets, crop, background check, and export, with their UI.
3. Background change and brush.

## Testing

- Unit: every preset's crop ratio, head range, limits, and policy; no enlarging;
  recorded DPI; the background check on plain, dark, tinted, uneven, and shadowed
  examples; the engine refusing a change for Taiwan.
- End to end: the full flow for Taiwan and Vietnam, with the saved file's size,
  DPI, and missing EXIF checked; Canada accepting no photo; the detector loading
  only on first use and only from this site.
- By the owner: background edges on real portraits, especially hair, and the whole
  flow on an iPhone. No real person's photo goes into the repository.

## Left to the builder

The background check's thresholds and wording, the outline's exact shape, brush
sizes, how edge colours are cleaned up after blending, and the visual styling.
