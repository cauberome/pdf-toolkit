import { expect, it } from 'vitest';
import { cropFor, headGuide, checkBackground, renderIdPhoto } from '../engine/idPhoto';
import { ID_PHOTO_PRESETS } from '../engine/idPhotoPresets';
import { idPhotoFilename } from '../engine/naming';

const size = { width: 35, height: 45 };
it.each(ID_PHOTO_PRESETS)('checks outfit permission and crop before drawing for $id', async preset => {
  const crop = { x: 0, y: 0, width: 35, height: 45 };
  const source = document.createElement('canvas');
  const mask = { width: 1, height: 1, alpha: Uint8ClampedArray.of(255), crop };
  const outfit = {
    outfit: { id: 'test', label: 'Test', file: 'test.webp', width: 10, height: 10,
      collarLeft: { x: 4, y: 0 }, collarRight: { x: 6, y: 0 } },
    picture: source, placement: { x: .5, y: .8, scale: 1, degrees: 0 }, visible: mask, neck: null,
  };
  const request = { source, preset, crop, size, outfit, fileName: 'id.png' };
  const background = { mask, colour: '#ffffff' };
  if (preset.id !== 'general') {
    await expect(renderIdPhoto({ ...request, background })).rejects.toMatchObject({ code: 'OUTFIT_NOT_ALLOWED' });
  } else {
    await expect(renderIdPhoto(request)).rejects.toMatchObject({ code: 'INVALID_SELECTION' });
    const visible = { ...mask, crop: { ...crop, y: 1 } };
    await expect(renderIdPhoto({ ...request, background, outfit: { ...outfit, visible } }))
      .rejects.toMatchObject({ code: 'INVALID_SELECTION' });
  }
});
it.each(ID_PHOTO_PRESETS)('guards background edits for $id', async preset => {
  const crop = { x: 2, y: 3, width: 35, height: 45 };
  const banned = preset.background.policy === 'banned';
  const mask = { width: 1, height: 1, alpha: Uint8ClampedArray.of(0),
    crop: banned ? crop : { ...crop, x: 1 } };
  await expect(renderIdPhoto({
    preset, size, source: document.createElement('canvas'), crop, fileName: 'id.png',
    background: { mask, colour: '#ffffff' },
  })).rejects.toMatchObject({ code: banned ? 'BACKGROUND_EDIT_BANNED' : 'INVALID_SELECTION' });
});
it('uses the largest centred whole-pixel crop', () => {
  const crop = cropFor({ width: 4000, height: 3000 }, size, { centreX: .5, centreY: .5, zoom: 1 });
  expect(crop).toMatchObject({ width: 2333, height: 3000, y: 0 });
  expect(Math.abs(crop.x - 833.5)).toBe(.5);
  expect(idPhotoFilename('me.heic')).toBe('me-id-photo.jpg');
});

it('clamps drags and zoom without losing the ratio', () => {
  for (const photo of [{ width: 6000, height: 400 }, { width: 4000, height: 3000 }, { width: 400, height: 6000 }]) {
    for (const centre of [0, 1, -5]) for (const zoom of [1, 3, 8]) {
      const { x, y, width, height } = cropFor(photo, size, { centreX: centre, centreY: centre, zoom });
      expect([x, y, width, height].every(Number.isInteger)).toBe(true);
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(photo.width);
      expect(y + height).toBeLessThanOrEqual(photo.height);
      expect(Math.abs(width - height * 35 / 45)).toBeLessThanOrEqual(1);
      expect(Math.max(width, height)).toBeCloseTo(Math.min(photo.height, photo.width * 45 / 35) / zoom, 0);
    }
  }
});

it('scales the head guide with print size', () => {
  for (const guide of [headGuide(ID_PHOTO_PRESETS[0], size), headGuide(ID_PHOTO_PRESETS[4], { width: 70, height: 90 })]) {
    expect(guide.chin).toBeCloseTo(.8556, 3);
    expect(guide.crownHighest).toBeCloseTo(.0556, 3);
    expect(guide.crownLowest).toBeCloseTo(.1444, 3);
  }
});

it('checks only the background beside the head', () => {
  function check(pixel: (x: number, y: number) => number | number[], required: 'white' | 'light' = 'white') {
    const data = new Uint8ClampedArray(100 * 120 * 4);
    for (let i = 0; i < 12000; i++) {
      const c = pixel(i % 100, Math.floor(i / 100));
      data.set(typeof c === 'number' ? [c, c, c, 255] : [...c, 255], i * 4);
    }
    const frame = { width: 100, height: 120, data } as ImageData;
    expect(checkBackground(frame, 'any')).toEqual([]);
    return checkBackground(frame, required);
  }
  expect(check(() => 245)).toEqual([]);
  expect(check(() => 120)).toEqual(['dark']);
  expect(check(() => [200, 215, 245])).toContain('tinted');
  expect(check(x => x < 50 ? 245 : 205)).toContain('uneven');
  expect(check((x, y) => ((x >> 3) + (y >> 3)) % 2 ? 255 : 180)).toContain('busy');
  expect(check(() => 210, 'light')).toEqual([]);
  expect(check((x, y) => (x > 15 && x < 85) || y > 90 ? 20 : 245)).toEqual([]);
  // Hair covers 13 of the 46 sampled rows on both sides. Shoulders reach
  // the edges lower down, where the old strips picked them up.
  expect(check((x, y) => {
    const head = x >= 12 && x < 88 && y >= 6;
    const hair = y >= 35 && y < 65;
    return head || hair || y >= 74 ? [60, 20, 10] : 255;
  })).toEqual([]);
  expect(check((x, y) => (x + y) % 2 ? 255 : 203)).toContain('busy');
  expect(check((x, y) => (x + y) % 2 ? 255 : 205)).toEqual([]);
});
