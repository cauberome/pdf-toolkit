import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const crop = { x: 0, y: 0, width: 512, height: 512 };
const replies: unknown[] = [];
const start = vi.fn();
const sent = vi.fn();
const draw = vi.fn();
const fill = vi.fn();
const success = { alpha: new Uint8ClampedArray(512 * 512).fill(255) };
let detect: () => ReturnType<typeof import('../engine/personClient').findPerson>;

beforeEach(async () => {
  vi.resetModules();
  start.mockClear();
  sent.mockClear();
  draw.mockClear();
  fill.mockClear();
  replies.length = 0;
  vi.stubGlobal('Worker', class {
    constructor() { start(); }
    onerror!: () => void;
    onmessage!: (event: { data: unknown }) => void;
    terminate() {}
    postMessage(input: unknown) {
      sent(input);
      const data = replies.shift();
      if (!data) this.onerror();
      else this.onmessage({ data });
    }
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: draw,
    fillRect(this: CanvasRenderingContext2D, ...args: number[]) { fill(this.fillStyle, ...args); },
    getImageData: (_x: number, _y: number, w: number, h: number) => {
      const data = new Uint8ClampedArray(w * h * 4);
      if (w === 16) {
        for (let i = 0; i < 256; i++) {
          if (i < 16) data[i * 4] = 230;
          else if (i % 16 === 0) data[i * 4 + 1] = 230;
          else if (i % 16 === 15) data[i * 4 + 2] = 184;
          else data[i * 4] = 255;
        }
      }
      return { data };
    },
  } as unknown as CanvasRenderingContext2D);
  const { findPerson } = await import('../engine/personClient');
  const source = document.createElement('canvas');
  source.width = source.height = 512;
  detect = () => findPerson(source, crop, 'portrait.jpg');
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  [null, 'DETECTOR_UNAVAILABLE', 2],
  [{ error: 'memory access out of bounds', fatal: true }, 'UNKNOWN', 2],
  [{ error: 'bad input', fatal: false }, 'UNKNOWN', 1],
] as const)('recovers from %j on either pass', async (failure, code, starts) => {
  for (const pass of [1, 2]) {
    if (pass === 2) replies.push(success);
    replies.push(failure, success, success);
    await expect(detect()).rejects.toMatchObject({ code, fileName: 'portrait.jpg' });
    await expect(detect()).resolves.toMatchObject({ width: 512, height: 512, crop });
    expect(start).toHaveBeenCalledTimes(1 + (starts - 1) * pass);
  }
});

it('rejects a mean below five percent', async () => {
  replies.push({ alpha: new Uint8ClampedArray(512 * 512).fill(12) }, empty);
  await expect(detect()).rejects.toMatchObject({ code: 'NO_PERSON_FOUND' });
});

function photo(width: number, height: number) {
  const source = document.createElement('canvas');
  source.width = width;
  source.height = height;
  return source;
}

const empty = { alpha: new Uint8ClampedArray(512 ** 2) };

it('uses one real 2x region when there is room and ignores foreground outside the crop', async () => {
  const { findPerson } = await import('../engine/personClient');
  const source = photo(1600, 1600);
  const alpha = new Uint8ClampedArray(512 ** 2);
  alpha.fill(255, 0, 120 * 512);
  replies.push({ alpha });
  await expect(findPerson(source, { ...crop, x: 400, y: 500 }, 'a.png'))
    .rejects.toMatchObject({ code: 'NO_PERSON_FOUND' });
  expect(sent).toHaveBeenCalledTimes(1);
  expect(draw).toHaveBeenCalledWith(source, 144, 244, 1024, 1024, 0, 0, 512, 512);
  expect(fill).not.toHaveBeenCalled();
});

it('pads the top and sides only and keeps foreground unique to either pass', async () => {
  const first = new Uint8ClampedArray(512 ** 2);
  const second = first.slice();
  first.fill(255, 0, 256 * 512);
  second.fill(255, 384 * 512);
  replies.push({ alpha: first }, { alpha: second });
  const result = await detect();
  expect(sent).toHaveBeenCalledTimes(2);
  expect(draw.mock.calls.map(call => call.slice(1))).toEqual([
    [0, 0, 512, 512, 0, 0, 512, 512],
    [0, 0, 512, 256, 0, 0, 16, 16],
    [-128, -256, 768, 768, 0, 0, 512, 512],
  ]);
  expect(fill).toHaveBeenCalledWith('rgb(80, 75, 60)', 0, 0, 512, 512);
  expect(result.alpha[0]).toBe(255);
  expect(result.alpha[290 * 512]).toBe(0);
  expect(result.alpha[400 * 512]).toBe(255);
});

it.each([1, 2])('aligns the gradient of pass %i near the bottom right', async pass => {
  const { findPerson } = await import('../engine/personClient');
  const requested = { ...crop, x: 650, y: 672 };
  const gradient = { alpha: Uint8ClampedArray.from({ length: 512 ** 2 }, (_, i) =>
    ((i % 512) + 2 * Math.floor(i / 512)) / 6) };
  replies.push(pass === 1 ? gradient : empty, pass === 2 ? gradient : empty);
  const result = await findPerson(photo(1200, 1200), requested, 'face.png');
  expect(result.crop).toEqual(requested);
  expect(sent).toHaveBeenCalledTimes(2);
  const [left, top, size] = pass === 1 ? [176, 176, 1024] : [522, 432, 768];
  for (const x of [0, 215, 511]) for (const y of [0, 196, 511]) {
    const u = (requested.x + x + .5 - left) * 512 / size - .5;
    const v = (requested.y + y + .5 - top) * 512 / size - .5;
    expect(Math.abs(result.alpha[y * 512 + x] - (u + 2 * v) / 6)).toBeLessThanOrEqual(1);
  }
});

it('caps a 10 x 200 crop and both network passes at 1024', async () => {
  const { findPerson } = await import('../engine/personClient');
  replies.push(success, success);
  const result = await findPerson(photo(100, 2000), { ...crop, width: 100, height: 2000 }, 'a.png');
  expect([result.width, result.height, result.alpha.length]).toEqual([51, 1024, 51 * 1024]);
  expect(sent.mock.calls.map(([input]) => [input.w, input.h])).toEqual([[64, 1024], [64, 1024]]);
});

it('does not add a padded pass when only the bottom margin runs out', async () => {
  const { findPerson } = await import('../engine/personClient');
  replies.push(success);
  await findPerson(photo(1024, 1024), { ...crop, x: 256, y: 512 }, 'a.png');
  expect(sent).toHaveBeenCalledTimes(1);
});
