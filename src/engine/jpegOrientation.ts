/**
 * Reads the EXIF orientation of a JPEG.
 *
 * Phones store photos as the sensor saw them and record how to turn them.
 * Browsers apply that; PDF viewers do not, so whoever places the image on a
 * page has to.
 */

/** 1 is upright; 2-8 are the turns and mirrors the EXIF standard defines. */
export type JpegOrientation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

const ORIENTATION_TAG = 0x0112;
const TYPE_SHORT = 3;
const APP1 = 0xe1;
const START_OF_SCAN = 0xda;

function orientationFromTiff(tiff: DataView): JpegOrientation {
  const byteOrder = tiff.getUint16(0);
  if (byteOrder !== 0x4949 && byteOrder !== 0x4d4d) return 1;
  const little = byteOrder === 0x4949;

  const directory = tiff.getUint32(4, little);
  const entries = tiff.getUint16(directory, little);
  for (let index = 0; index < entries; index++) {
    const entry = directory + 2 + index * 12;
    if (tiff.getUint16(entry, little) !== ORIENTATION_TAG) continue;
    const value = tiff.getUint16(entry + 8, little);
    const valid = tiff.getUint16(entry + 2, little) === TYPE_SHORT && value >= 1 && value <= 8;
    return valid ? (value as JpegOrientation) : 1;
  }
  return 1;
}

/** Returns 1 (upright) when the tag is absent, malformed, or cut off. */
export function readJpegOrientation(bytes: Uint8Array): JpegOrientation {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    let offset = 2; // past the start-of-image marker
    while (view.getUint8(offset) === 0xff) {
      const marker = view.getUint8(offset + 1);
      if (marker === START_OF_SCAN) return 1;
      const length = view.getUint16(offset + 2);
      const isExif =
        marker === APP1 &&
        view.getUint32(offset + 4) === 0x45786966 && // "Exif"
        view.getUint16(offset + 8) === 0;
      if (isExif) {
        const start = bytes.byteOffset + offset + 10;
        return orientationFromTiff(new DataView(bytes.buffer, start, length - 8));
      }
      offset += 2 + length;
    }
  } catch (error) {
    // DataView throws RangeError on any read past the end, which is what a
    // truncated or lying block comes down to. The photo itself may be fine.
    if (!(error instanceof RangeError)) throw error;
  }
  return 1;
}
