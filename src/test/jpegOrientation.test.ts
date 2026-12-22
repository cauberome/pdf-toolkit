import { describe, it, expect } from 'vitest';
import { readJpegOrientation } from '../engine/jpegOrientation';
import { createJpegBytes, withExifOrientation } from './fixtures';

describe('JPEG orientation', () => {
  it('reads every valid value in either byte order', () => {
    for (let value = 1; value <= 8; value++) {
      expect(readJpegOrientation(withExifOrientation(createJpegBytes(), value))).toBe(value);
      expect(readJpegOrientation(withExifOrientation(createJpegBytes(), value, 'little'))).toBe(value);
    }
  });

  it('treats a missing or out-of-range tag as upright', () => {
    expect(readJpegOrientation(createJpegBytes())).toBe(1);
    expect(readJpegOrientation(withExifOrientation(createJpegBytes(), 0))).toBe(1);
    expect(readJpegOrientation(withExifOrientation(createJpegBytes(), 9))).toBe(1);
  });

  it('treats a file cut off anywhere inside the tag block as upright', () => {
    const tagged = withExifOrientation(createJpegBytes(), 6);
    // The orientation value ends at byte 32; every shorter file is incomplete.
    for (let length = 0; length < 32; length++) {
      expect(readJpegOrientation(tagged.slice(0, length))).toBe(1);
    }
  });

  it('survives a tag directory that points outside the file', () => {
    const tagged = withExifOrientation(createJpegBytes(), 6);
    tagged.set([0x7f, 0xff, 0xff, 0xff], 16);
    expect(readJpegOrientation(tagged)).toBe(1);
  });
});
