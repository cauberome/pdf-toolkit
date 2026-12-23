import { expect, it, vi } from 'vitest';
import { findNeck, fitOutfit, fullyVisible, loadOutfit, drawWithOutfit } from '../engine/outfitLayer';
import { OUTFITS } from '../engine/outfits';

const outfit = { id: 'test', label: 'Test', file: 'outfits/test.webp', width: 100, height: 80,
  collarLeft: { x: 40, y: 5 }, collarRight: { x: 60, y: 5 } };
const guide = { crownHighest: .1, crownLowest: .2, chin: .8 };
function portrait() {
  const alpha = new Uint8ClampedArray(10000);
  for (let y = 10; y < 100; y++) {
    const half = y < 70 ? 28 : y < 81 ? 12 : 44;
    alpha.fill(255, y * 100 + 54 - half, y * 100 + 54 + half);
  }
  return { alpha, width: 100, height: 100, crop: { x: 0, y: 0, width: 100, height: 100 } };
}

it.each([100, 75])('fits the collar from the chin estimate for a crop %i pixels wide', width => {
  const mask = portrait();
  mask.crop.width = width;
  const neck = findNeck(mask)!;
  expect(Math.abs(neck.y - .75)).toBeLessThan(.02);
  expect(neck.left).toBeCloseTo(.42);
  expect(neck.right).toBeCloseTo(.66);
  const fit = fitOutfit(outfit, mask, guide);
  expect(fit.x).toBeCloseTo(.54);
  const head = width * .24 / .48;
  expect(neck.head).toBeCloseTo(head / 100);
  expect(neck.chin).toBeCloseTo(.1 + head / 100);
  expect(fit.y).toBeCloseTo(.1 + .95 * head / 100);
  expect(fit.scale * width * 20 / outfit.width).toBeCloseTo(.56 * head);
  expect(fit.degrees).toBe(0);
  expect(fullyVisible(mask).alpha.every(a => a === 255)).toBe(true);
  expect(mask.alpha[0]).toBe(0);
});

function silhouette(height: number, sections: [number, number][]) {
  const width = 100;
  const alpha = new Uint8ClampedArray(width * height);
  let y = 0;
  for (const [end, span] of sections) {
    const left = Math.floor((width - span) / 2);
    for (; y < end; y++) alpha.fill(255, y * width + left, y * width + left + span);
  }
  return { width, height, alpha, crop: { x: 0, y: 0, width, height } };
}

it('keeps the same chin when a half-length crop includes narrower waist and hands', () => {
  // The head is 60 of 200 rows. Both crops start at the same photo row.
  const upper: [number, number][] = [[4, 0], [60, 46], [66, 29], [90, 88]];
  const close = findNeck(silhouette(90, upper))!;
  const half = findNeck(silhouette(200, [
    ...upper, [120, 52], [140, 22], [160, 40], [172, 12], [200, 36],
  ]))!;
  expect(Math.abs(half.chin * 200 - close.chin * 90)).toBeLessThan(60 * .03);
  expect(half.y * 200).toBeCloseTo(63);
});

it('skips a small bun and its narrow base above the head', () => {
  const mask = silhouette(100, [
    [30, 0], [40, 16], [44, 8], [78, 40], [84, 24], [100, 88],
  ]);
  const neck = findNeck(mask)!;
  expect(neck.y).toBeCloseTo(.81);
  expect(neck.head).toBeCloseTo(.5);
});

it('ignores a disconnected blob next to the jaw', () => {
  const mask = portrait();
  const neck = findNeck(mask);
  const fit = fitOutfit(outfit, mask, guide);
  for (let y = 65; y < 81; y++) mask.alpha.fill(255, y * 100, y * 100 + 14);
  expect(findNeck(mask)).toEqual(neck);
  expect(fitOutfit(outfit, mask, guide)).toEqual(fit);
});

it('limits the head estimate using the widest head row', () => {
  const mask = portrait();
  for (let y = 70; y < 81; y++) mask.alpha.fill(255, y * 100 + 32, y * 100 + 76);
  expect(findNeck(mask)?.head).toBeCloseTo(.56 / .75);
});

it.each([0, 255])('uses the guide for an empty or solid mask (%i)', value => {
  const mask = portrait();
  mask.alpha.fill(value);
  expect(findNeck(mask)).toBeNull();
  const fit = fitOutfit(outfit, mask, guide);
  expect(fit).toMatchObject({ x: .5, scale: 1.1, degrees: 0 });
  expect(fit.y).toBeCloseTo(.84);
});

it('keeps the catalogue empty and refuses off-site pictures before fetching', async () => {
  expect(OUTFITS).toHaveLength(0);
  const fetch = vi.spyOn(globalThis, 'fetch');
  try {
    await expect(loadOutfit({ ...outfit, file: 'https://example.org/x.webp' }))
      .rejects.toMatchObject({ code: 'OUTFIT_UNAVAILABLE' });
    expect(fetch).not.toHaveBeenCalled();
  } finally { fetch.mockRestore(); }
});

it.each([[10, 90, 2.8, 15], [.01, -90, .7, -15]])('clamps scale %s and tilt %s when drawing',
  (scale, degrees, expectedScale, angle) => {
    const mask = portrait();
    const picture = document.createElement('canvas');
    const calls = vi.fn();
    const ctx = {
      canvas: { width: 100, height: 100 },
      getImageData: () => ({ data: new Uint8ClampedArray(40000) }),
      putImageData: vi.fn(), clearRect: vi.fn(), setTransform: calls, drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    vi.stubGlobal('ImageData', class {});
    try {
      drawWithOutfit(ctx, { mask, colour: '#ffffff' }, {
        picture, outfit, neck: findNeck(mask), visible: fullyVisible(mask), placement: { x: .5, y: .75, scale, degrees },
      });
      const [a, b] = calls.mock.calls[0];
      expect(Math.hypot(a, b)).toBeCloseTo(expectedScale);
      expect(Math.atan2(b, a) * 180 / Math.PI).toBeCloseTo(angle);
    } finally { context.mockRestore(); vi.unstubAllGlobals(); }
  });
