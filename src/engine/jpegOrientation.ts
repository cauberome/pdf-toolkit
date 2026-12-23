/**
 * Reads the EXIF orientation of a JPEG.
 *
 * Phones store photos as the sensor saw them and record how to turn them.
 * Browsers apply that. PDF viewers disagree: most ignore it, but pdf.js obeys
 * it where it uses the browser's own decoder, as in Firefox. So whoever places
 * the image on a page has to turn it, then mark it upright.
 */

/** 1 is upright; 2-8 are the turns and mirrors the EXIF standard defines. */
export type JpegOrientation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

const ORIENTATION_TAG = 0x0112;
const TYPE_SHORT = 3;
const APP1 = 0xe1;
const START_OF_SCAN = 0xda;

/** pdf-lib expects exactly one FF prefix per JPEG header marker. */
export function stripJpegHeaderFill(bytes: Uint8Array): Uint8Array {
  const chunks: Uint8Array[] = [];
  let start = 0;
  let removed = 0;
  let offset = 2;
  while (bytes[offset] === 0xff) {
    const first = offset;
    while (bytes[offset + 1] === 0xff) offset++;
    if (offset + 1 >= bytes.length) break;
    if (offset !== first) {
      chunks.push(bytes.subarray(start, first));
      removed += offset - first;
      start = offset;
    }
    const marker = bytes[offset + 1];
    if (marker === START_OF_SCAN || marker === 0xd9 || offset + 3 >= bytes.length) break;
    const length = bytes[offset + 2] * 256 + bytes[offset + 3];
    if (length < 2) break;
    offset += 2 + length;
  }
  if (!removed) return bytes;

  // pdf-lib reads the entire backing buffer, ignoring the view's offset.
  const result = new Uint8Array(bytes.length - removed);
  let written = 0;
  for (const chunk of chunks) {
    result.set(chunk, written);
    written += chunk.length;
  }
  result.set(bytes.subarray(start), written);
  return result;
}

/** A valid tag, and where its two-byte value sits in the data searched. */
type OrientationTag = { value: JpegOrientation; offset: number; little: boolean };

function findInTiff(tiff: DataView): OrientationTag | null {
  const byteOrder = tiff.getUint16(0);
  if (byteOrder !== 0x4949 && byteOrder !== 0x4d4d) return null;
  const little = byteOrder === 0x4949;

  const directory = tiff.getUint32(4, little);
  const entries = tiff.getUint16(directory, little);
  for (let index = 0; index < entries; index++) {
    const entry = directory + 2 + index * 12;
    if (tiff.getUint16(entry, little) !== ORIENTATION_TAG) continue;
    const value = tiff.getUint16(entry + 8, little);
    const valid = tiff.getUint16(entry + 2, little) === TYPE_SHORT && value >= 1 && value <= 8;
    return valid ? { value: value as JpegOrientation, offset: entry + 8, little } : null;
  }
  return null;
}

/** Returns `null` when the tag is absent, malformed, or cut off. */
function findOrientationTag(bytes: Uint8Array): OrientationTag | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    let offset = 2; // past the start-of-image marker
    while (view.getUint8(offset) === 0xff) {
      // Keep offset on the marker prefix, past any preceding fill bytes.
      while (bytes[offset + 1] === 0xff) offset++;
      const marker = view.getUint8(offset + 1);
      if (marker === START_OF_SCAN) return null;
      const length = view.getUint16(offset + 2);
      const isExif =
        marker === APP1 &&
        view.getUint32(offset + 4) === 0x45786966 && // "Exif"
        view.getUint16(offset + 8) === 0;
      if (isExif) {
        const start = offset + 10;
        const tiff = new DataView(bytes.buffer, bytes.byteOffset + start, length - 8);
        const found = findInTiff(tiff);
        return found && { ...found, offset: start + found.offset };
      }
      offset += 2 + length;
    }
  } catch (error) {
    // DataView throws RangeError on any read past the end, which is what a
    // truncated or lying block comes down to. The photo itself may be fine.
    if (!(error instanceof RangeError)) throw error;
  }
  return null;
}

/** Returns 1 (upright) when there is no usable tag. */
export function readJpegOrientation(bytes: Uint8Array): JpegOrientation {
  return findOrientationTag(bytes)?.value ?? 1;
}

/**
 * Returns the photo with its tag reset to upright, for a caller that applies
 * the turn itself. Only the tag's two bytes change, so nothing is re-encoded.
 */
export function withUprightTag(bytes: Uint8Array): Uint8Array {
  const tag = findOrientationTag(bytes);
  if (!tag || tag.value === 1) return bytes;
  const out = bytes.slice();
  new DataView(out.buffer).setUint16(tag.offset, 1, tag.little);
  return out;
}
