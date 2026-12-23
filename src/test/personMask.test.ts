import { expect, it } from 'vitest';
import { paintMask, replaceBackground, resizeMatte } from '../engine/personMask';

function mask(width: number, height: number, alpha = new Uint8ClampedArray(width * height)) {
  return { width, height, alpha, crop: { x: 0, y: 0, width, height } };
}

it('keeps opaque pixels and removes green spill from a half-covered black edge', () => {
  const data = Uint8ClampedArray.of(0,255,0,255, 0,127,0,255, 0,0,0,255);
  replaceBackground({ width: 3, height: 1, data } as ImageData,
    mask(3, 1, Uint8ClampedArray.of(0, 128, 255)), '#ffffff');
  expect([...data.slice(0, 4)]).toEqual([255,255,255,255]);
  expect([...data.slice(8)]).toEqual([0,0,0,255]);
  for (const channel of data.slice(4, 7)) expect(Math.abs(channel - 127)).toBeLessThanOrEqual(6);
});

it.each([100, 600])('removes green across a soft edge at width %i', width => {
  const alpha = Uint8ClampedArray.from({ length: 100 }, (_, x) => (x - 40) * 255 / 20);
  const stretched = resizeMatte(Float32Array.from(alpha, a => a / 255), 100, 1, width, 1);
  const data = new Uint8ClampedArray(width * 4);
  stretched.forEach((a, x) => data.set([0, 255 - a, 0, 255], x * 4));
  replaceBackground({ width, height: 1, data } as ImageData, mask(100, 1, alpha), '#ffffff');
  let worst = 0;
  for (let i = 0; i < data.length; i += 4) {
    const rgb = data.subarray(i, i + 3);
    worst = Math.max(worst, Math.max(...rgb) - Math.min(...rgb));
  }
  expect(worst).toBeLessThanOrEqual(12);
});

it('samples the original background across strip boundaries', () => {
  const data = new Uint8ClampedArray(260 * 4);
  const alpha = new Uint8ClampedArray(260).fill(255);
  for (const row of [127, 255]) {
    data.set([0, 255, 0, 255, 0, 127, 0, 255], row * 4);
    alpha.set([0, 128], row);
  }
  replaceBackground({ width: 1, height: 260, data } as ImageData, mask(1, 260, alpha), '#ffffff');
  for (const row of [128, 256]) {
    expect([...data.slice(row * 4, row * 4 + 4)]).toEqual([127, 127, 127, 255]);
  }
});

it('smoothly scales detector probabilities and stretches a mask over the frame', () => {
  expect([...resizeMatte(Float32Array.of(0, 1), 1, 2, 1, 4)]).toEqual([0,64,191,255]);
  const data = new Uint8ClampedArray(16).fill(255);
  replaceBackground({ width: 4, height: 1, data } as ImageData,
    mask(2, 1, Uint8ClampedArray.of(0, 255)), '#000000');
  expect([data[0], data[4], data[8], data[12]]).toEqual([0,64,191,255]);
});

it('joins brush points within the radius, clips at edges and preserves undo snapshots', () => {
  const original = mask(9, 6);
  const kept = paintMask(original, { mode: 'keep', radius: 1, points: [{ x: -2, y: 2 }, { x: 8, y: 2 }] });
  expect(original.alpha.every(a => a === 0)).toBe(true);
  for (let i = 0; i < 54; i++) expect(kept.alpha[i]).toBe(i >= 9 && i < 36 ? 255 : 0);
  const erased = paintMask(kept, { mode: 'remove', radius: 1, points: [{ x: 8, y: 2 }] });
  expect(kept.alpha[26]).toBe(255);
  expect(erased.alpha[26]).toBe(0);
  expect(erased.alpha[27]).toBe(255);
  expect(erased.alpha[16]).toBe(255);
});
