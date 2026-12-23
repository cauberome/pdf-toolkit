/**
 * Colour handling for HEIC photos.
 *
 * iPhones save photos in the Display P3 colour space, and the decoder hands
 * those values back as they are. Shown as ordinary sRGB they look faded, so
 * they are converted here.
 */

import { ProcessingError } from './errors';

const P3_COLOUR_CODE = 12;
/** The red primary of Display P3 as ICC profiles record it, adapted to D50. */
const P3_RED = [0.5151, 0.2412, -0.0011];
const RED_TOLERANCE = 0.01;

function tagAt(view: DataView, offset: number): string {
  return String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(offset + i)));
}

/** `null` when the profile does not describe an RGB colour space. */
function profileIsP3(view: DataView, profile: number): boolean | null {
  if (tagAt(view, profile + 16) !== 'RGB ') return null;
  const tags = view.getUint32(profile + 128);
  for (let index = 0; index < tags; index++) {
    const entry = profile + 132 + index * 12;
    if (tagAt(view, entry) !== 'rXYZ') continue;
    const red = profile + view.getUint32(entry + 4) + 8;
    return P3_RED.every(
      (value, i) => Math.abs(view.getInt32(red + i * 4) / 65536 - value) < RED_TOLERANCE,
    );
  }
  return false;
}

/** Bound every read to its parent box, including extended-size boxes. */
function* boxes(parent: DataView, offset = 0) {
  while (offset < parent.byteLength) {
    const size = parent.getUint32(offset);
    const type = tagAt(parent, offset + 4);
    const header = size === 1 ? 16 : 8;
    const length = size === 1 ? Number(parent.getBigUint64(offset + 8)) : size || parent.byteLength - offset;
    if (length < header || length > parent.byteLength - offset) throw new RangeError();
    const data = new DataView(parent.buffer, parent.byteOffset + offset + header, length - header);
    yield { type, data };
    offset += length;
  }
}

function child(parent: DataView, name: string, start = 0): DataView {
  for (const box of boxes(parent, start)) {
    if (box.type === name) return box.data;
  }
  throw new RangeError();
}

function primaryColour(file: DataView): boolean {
  const meta = child(file, 'meta');
  const pitm = child(meta, 'pitm', 4);
  const primary = pitm.getUint8(0) ? pitm.getUint32(4) : pitm.getUint16(4);
  const iprp = child(meta, 'iprp', 4);
  const properties = [...boxes(child(iprp, 'ipco'))];
  let found = false;
  let p3 = false;
  let hdr = false;
  for (const { type, data } of boxes(iprp)) {
    if (type !== 'ipma') continue;
    const longId = data.getUint8(0) !== 0;
    const wide = (data.getUint8(3) & 1) !== 0;
    const entries = data.getUint32(4);
    let pos = 8;
    for (let i = 0; i < entries; i++) {
      const id = longId ? data.getUint32(pos) : data.getUint16(pos);
      pos += longId ? 4 : 2;
      const count = data.getUint8(pos++);
      if (id === primary) found = true;
      for (let j = 0; j < count; j++) {
        // The high bit is the essential flag. Property indices start at one.
        const index = wide ? data.getUint16(pos) & 0x7fff : data.getUint8(pos) & 0x7f;
        pos += wide ? 2 : 1;
        if (id !== primary || !index) continue;
        const property = properties[index - 1];
        if (!property) throw new RangeError();
        if (property.type !== 'colr') continue;
        const colour = property.data;
        const kind = tagAt(colour, 0);
        if (kind === 'prof' || kind === 'rICC') {
          const profile = profileIsP3(colour, 4);
          if (profile !== null) return profile;
        } else if (kind === 'nclx') {
          p3 ||= colour.getUint16(4) === P3_COLOUR_CODE;
          const transfer = colour.getUint16(6);
          hdr ||= transfer === 16 || transfer === 18;
        }
      }
    }
    if (pos > data.byteLength) throw new RangeError();
  }
  if (!found) throw new RangeError();
  if (hdr) throw new ProcessingError('UNSUPPORTED_HDR', 'PQ or HLG transfer characteristics');
  return p3;
}

export function isDisplayP3(bytes: Uint8Array): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    return primaryColour(view);
  } catch (error) {
    // Without reliable item associations, guess P3 but never infer HDR.
    if (!(error instanceof RangeError)) throw error;
  }
  let code: number | null = null;
  let profile: boolean | null = null;
  try {
    for (let offset = 0; offset < bytes.length - 8; offset++) {
      if (bytes[offset] !== 0x63 && bytes[offset] !== 0x6d) continue; // "c" or "m"
      const box = tagAt(view, offset);
      if (box === 'mdat' && offset >= 4) {
        const size = view.getUint32(offset - 4);
        if (size === 0) break; // extends to EOF
        const length = size === 1 ? Number(view.getBigUint64(offset + 4)) : size;
        if (length < (size === 1 ? 16 : 8)) break;
        offset += length - 5; // loop resumes at the next box's size field
        continue;
      }
      if (box !== 'colr') continue;
      const kind = tagAt(view, offset + 4);
      if (kind === 'prof' || kind === 'rICC') {
        profile ??= profileIsP3(view, offset + 8);
      } else if (kind === 'nclx') {
        code ??= view.getUint16(offset + 8);
      }
    }
  } catch (error) {
    // A read past the end: a damaged profile, which says nothing usable.
    if (!(error instanceof RangeError)) throw error;
  }
  return profile ?? (code === P3_COLOUR_CODE);
}

const ENCODE_STEPS = 16384;

/** Converts RGBA pixels in place. Both spaces share one transfer curve. */
export function displayP3ToSrgb(pixels: Uint8ClampedArray): void {
  const linear = Float32Array.from({ length: 256 }, (_, value) => {
    const v = value / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const encoded = Uint8ClampedArray.from({ length: ENCODE_STEPS + 1 }, (_, step) => {
    const v = step / ENCODE_STEPS;
    return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  });
  const encode = (v: number) => encoded[Math.round(Math.min(1, Math.max(0, v)) * ENCODE_STEPS)];

  for (let i = 0; i < pixels.length; i += 4) {
    // Greys are the same in both spaces; skipping them keeps them exact.
    if (pixels[i] === pixels[i + 1] && pixels[i] === pixels[i + 2]) continue;
    const r = linear[pixels[i]];
    const g = linear[pixels[i + 1]];
    const b = linear[pixels[i + 2]];
    pixels[i] = encode(1.22494 * r - 0.22494 * g);
    pixels[i + 1] = encode(-0.042057 * r + 1.042057 * g);
    pixels[i + 2] = encode(-0.019638 * r - 0.078636 * g + 1.098274 * b);
  }
}
