// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { decodeHeic, DecodedImage } from '../engine/heicDecoder';
import { displayP3ToSrgb, isDisplayP3 } from '../engine/heicColour';
import { createDisplayP3HeicBytes, createHeicBytes, createTurnedHeicBytes } from './heicFixtures';

/** The middle of each quarter, in reading order. */
function quarters({ width, height, data }: DecodedImage): number[][] {
  return [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]].map(([x, y]) => {
    const offset = (Math.floor(height * y) * width + Math.floor(width * x)) * 4;
    return [...data.slice(offset, offset + 3)];
  });
}

const RED = [255, 0, 0];
const GREEN = [0, 255, 0];
const BLUE = [0, 0, 255];
const YELLOW = [255, 255, 0];

function expectColours(actual: number[][], expected: number[][]): void {
  actual.forEach((colour, i) =>
    colour.forEach((channel, j) => expect(Math.abs(channel - expected[i][j])).toBeLessThan(6)),
  );
}

/** A colour box holding just enough of an ICC profile to name its red. */
function iccColourBox(red: [number, number, number]): Uint8Array {
  const bytes = new Uint8Array(8 + 4 + 164);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string) =>
    [...value].forEach((character, i) => view.setUint8(offset + i, character.charCodeAt(0)));
  view.setUint32(0, bytes.length);
  text(4, 'colrprof');
  const profile = 12;
  text(profile + 16, 'RGB ');
  view.setUint32(profile + 128, 1);
  text(profile + 132, 'rXYZ');
  view.setUint32(profile + 136, 144);
  view.setUint32(profile + 140, 20);
  text(profile + 144, 'XYZ ');
  red.forEach((value, i) => view.setInt32(profile + 152 + i * 4, Math.round(value * 65536)));
  return bytes;
}

describe('HEIC decoding', () => {
  it('returns the pixels of an upright photo', async () => {
    const image = await decodeHeic(createHeicBytes());
    expect([image.width, image.height]).toEqual([160, 80]);
    expect(image.data).toHaveLength(160 * 80 * 4);
    expectColours(quarters(image), [RED, GREEN, BLUE, YELLOW]);
  });

  it('turns a photo that was stored sideways', async () => {
    const image = await decodeHeic(createTurnedHeicBytes());
    expect([image.width, image.height]).toEqual([80, 160]);
    expectColours(quarters(image), [BLUE, RED, YELLOW, GREEN]);
  });

  it('converts Display P3 colours instead of passing them off as sRGB', async () => {
    const source = createHeicBytes();
    const plain = await decodeHeic(source);
    const p3 = await decodeHeic(createDisplayP3HeicBytes());

    const expected = plain.data.slice();
    displayP3ToSrgb(expected);
    expect(Buffer.compare(Buffer.from(p3.data), Buffer.from(expected))).toBe(0);
    expect(Buffer.compare(Buffer.from(p3.data), Buffer.from(plain.data))).not.toBe(0);
  });

  it('refuses damaged data, and still works afterwards', async () => {
    await expect(decodeHeic(createHeicBytes().subarray(0, 300))).rejects.toThrow();
    await expect(decodeHeic(new Uint8Array(64))).rejects.toThrow();
    expect((await decodeHeic(createHeicBytes())).width).toBe(160);
  });
});

function box(type: string, ...parts: Uint8Array[]) {
  const bytes = Buffer.concat([Buffer.alloc(4), Buffer.from(type), ...parts]);
  bytes.writeUInt32BE(bytes.length);
  return bytes;
}

function mixedPhoto(primary: number, profile?: Uint8Array) {
  const pq = box('colr', Buffer.from('nclx'), Buffer.from([0, 12, 0, 16, 0, 1, 0]));
  const sdr = box('colr', Buffer.from('nclx'), Buffer.from([0, 1, 0, 13, 0, 1, 0]));
  const properties = box('ipco', pq, sdr, ...(profile ? [profile] : []));
  const links = box('ipma', Buffer.from([
    0, 0, 0, 0, 0, 0, 0, 2,
    0, 1, 1, 0x82,
    0, 2, profile ? 2 : 1, 1, ...(profile ? [3] : []),
  ]));
  return box('meta', Buffer.alloc(4), box('pitm', Buffer.from([0, 0, 0, 0, 0, primary])),
    box('iprp', properties, links));
}

describe('Display P3', () => {
  it('ignores PQ and P3 on a secondary item but refuses a PQ primary', () => {
    expect(isDisplayP3(mixedPhoto(1))).toBe(false);
    expect(() => isDisplayP3(mixedPhoto(2))).toThrow(/PQ or HLG/);
  });

  it('prefers the primary RGB profile over its PQ property', () => {
    expect(isDisplayP3(mixedPhoto(2, iccColourBox([0.4361, 0.2225, 0.0139])))).toBe(false);
  });

  it('falls back to P3 without refusing HDR when associations are truncated', () => {
    expect(isDisplayP3(mixedPhoto(2).subarray(0, -1))).toBe(true);
  });
  it('is recognised from an ICC profile or a colour code', () => {
    expect(isDisplayP3(iccColourBox([0.5151, 0.2412, -0.0011]))).toBe(true);
    expect(isDisplayP3(iccColourBox([0.4361, 0.2225, 0.0139]))).toBe(false); // sRGB
    expect(isDisplayP3(createDisplayP3HeicBytes())).toBe(true);
    expect(isDisplayP3(createHeicBytes())).toBe(false);
  });

  it('survives a profile cut off at any point', () => {
    const box = iccColourBox([0.5151, 0.2412, -0.0011]);
    for (let length = 0; length < box.length - 12; length++) {
      expect(isDisplayP3(box.slice(0, length))).toBe(false);
    }
  });

  it('maps known colours, and leaves greys and transparency alone', () => {
    // sRGB red, green and blue written in Display P3 terms, then two greys.
    const pixels = new Uint8ClampedArray([
      234, 51, 35, 255, 117, 251, 76, 200, 0, 0, 245, 255, 128, 128, 128, 0, 3, 3, 3, 9,
    ]);
    displayP3ToSrgb(pixels);
    const expected = [255, 0, 0, 255, 0, 255, 0, 200, 0, 0, 255, 255, 128, 128, 128, 0, 3, 3, 3, 9];
    pixels.forEach((value, i) => expect(Math.abs(value - expected[i])).toBeLessThanOrEqual(4));
    expect([...pixels.slice(12)]).toEqual(expected.slice(12));
  });
});
