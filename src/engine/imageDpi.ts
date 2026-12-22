/**
 * Records a resolution inside an encoded image.
 *
 * Canvas encoders leave it out, so Word and print programs have to guess and a
 * page image opens at the wrong physical size. Only the header changes; the
 * pixels are untouched.
 */

import { ImageFormat } from './types';

const METRES_PER_INCH = 0.0254;

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function pngWithDpi(bytes: Uint8Array, dpi: number): Uint8Array {
  const physical = new Uint8Array(21);
  const chunk = new DataView(physical.buffer);
  const pixelsPerMetre = Math.round(dpi / METRES_PER_INCH);
  chunk.setUint32(0, 9);
  physical.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  chunk.setUint32(8, pixelsPerMetre);
  chunk.setUint32(12, pixelsPerMetre);
  physical[16] = 1; // unit: metre
  chunk.setUint32(17, crc32(physical.subarray(4, 17)));

  // Signature (8 bytes) and IHDR (25) are fixed in size and always first.
  const headerEnd = 33;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept: Uint8Array[] = [];
  for (let offset = headerEnd; offset + 12 <= bytes.length; ) {
    const type = view.getUint32(offset + 4);
    if (type === 0x49444154) {
      // "IDAT": pHYs may only appear before it, so the rest is copied whole.
      kept.push(bytes.subarray(offset));
      break;
    }
    const end = offset + 12 + view.getUint32(offset);
    if (type !== 0x70485973) kept.push(bytes.subarray(offset, end));
    offset = end;
  }
  return concat(bytes.subarray(0, headerEnd), physical, ...kept);
}

function jpegWithDpi(bytes: Uint8Array, dpi: number): Uint8Array {
  const density = [1, dpi >> 8, dpi & 0xff, dpi >> 8, dpi & 0xff]; // unit: inch
  const hasJfif = bytes[3] === 0xe0 && String.fromCharCode(...bytes.subarray(6, 10)) === 'JFIF';
  if (hasJfif) {
    const out = bytes.slice();
    out.set(density, 13);
    return out;
  }

  const header = new Uint8Array([
    0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, ...density, 0, 0,
  ]);
  return concat(bytes.subarray(0, 2), header, bytes.subarray(2));
}

/** Returns a copy of a complete PNG or JPEG that states its resolution. */
export function withDpi(bytes: Uint8Array, format: ImageFormat, dpi: number): Uint8Array {
  return format === 'png' ? pngWithDpi(bytes, dpi) : jpegWithDpi(bytes, dpi);
}
