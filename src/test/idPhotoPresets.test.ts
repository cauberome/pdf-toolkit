import { expect, it } from 'vitest';
import { CANADA_PASSPORT, ID_PHOTO_PRESETS } from '../engine/idPhotoPresets';

it('matches the document table and keeps Canada information-only', () => {
  expect(ID_PHOTO_PRESETS.map(p => [
    p.id, p.size.width, p.size.height, p.sizeEditable, p.headMm.min, p.headMm.max,
    p.chinFromTopMm, p.background.policy, p.background.required, p.minPixels, p.minDpi, p.maxBytes,
  ])).toEqual([
    ...['taiwan-passport', 'taiwan-id-card'].map(id =>
      [id, 35, 45, false, 32, 36, 38.5, 'banned', 'white', { width: 413, height: 531 }, undefined, 5000000]),
    ['vietnam-passport', 40, 60, false, 42, 48, 48.5, 'check-first', 'white', undefined, 300, 3999999],
    ['europe-35x45', 35, 45, false, 32, 36, 38.5, 'check-first', 'light', undefined, undefined, undefined],
    ['general', 35, 45, true, 32, 36, 38.5, 'free', 'any', undefined, undefined, undefined],
  ]);
  for (const preset of [...ID_PHOTO_PRESETS, CANADA_PASSPORT]) {
    expect(preset.checkedOn).toBe('2026-12-24');
    expect(preset.sources.some(s => s.url.startsWith('https://'))).toBe(true);
  }
});
