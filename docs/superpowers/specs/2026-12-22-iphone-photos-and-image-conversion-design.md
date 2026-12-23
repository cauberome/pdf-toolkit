# iPhone photos and image conversion

Status: scope set by the owner on 2026-12-22: "iPhone photos to different image
format, PDF. image to image, that's all".

## Intent

iPhones save photos as HEIC, which the toolkit refuses and most programs outside
Apple's cannot open. Accept them, and let people change an image's format.

## Goals

1. HEIC photos work wherever images are accepted: Images to PDF and Add Pages.
2. A new Convert tab, **Image to Image**, turns JPG, PNG, WebP, and HEIC files
   into JPG, PNG, or WebP. One file downloads directly, several as a ZIP.
3. Photos keep their colours and land upright.
4. One bad file does not cost the rest of the batch: it is named, and the
   others are delivered.
5. Two files that share a name both survive in the ZIP.

## Non-goals

GIF, BMP, and AVIF input; table, text, and web page export (dropped by the
owner); resizing; a quality setting; keeping EXIF data such as location.

## Constraints

Files never leave the device and nothing is fetched from another host. People
who never open a HEIC photo never download the decoder.

## Approaches

- *`libheif-js` in a web worker* — chosen. Maintained, self-hosted, works in
  every browser, and the page stays responsive during a decode. About 720 KB
  compressed, fetched on first use. LGPL-3.0, so its licence ships with the site.
- *`heic2any`* — simpler, but unmaintained since 2023.
- *The browser's own decoder* — free, but only Safari has one.

## Decisions

- iPhone photos use the Display P3 colour space and the decoder returns those
  values unconverted, which looks faded. They are converted to sRGB in plain
  arithmetic, so the result does not depend on browser canvas support.
- The decoder already applies a photo's rotation, so its EXIF tag is ignored.
- HEIC becomes JPEG at quality 0.92 inside a PDF; PNG would be many times larger.
- Transparent areas become white in JPG, which has no transparency.
- A file already in the chosen format is passed through untouched.
- Safari cannot write WebP, so the option is disabled where it will not work.
