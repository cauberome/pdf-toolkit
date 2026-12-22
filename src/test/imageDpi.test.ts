import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { withDpi } from '../engine/imageDpi';
import { createJpegBytes, createPngBytes, pngChunk } from './fixtures';

function chunks(png: Uint8Array): Array<{ type: string; raw: Uint8Array }> {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const found = [];
  for (let offset = 8; offset < png.length; ) {
    const size = 12 + view.getUint32(offset);
    found.push({
      type: String.fromCharCode(...png.subarray(offset + 4, offset + 8)),
      raw: png.slice(offset, offset + size),
    });
    offset += size;
  }
  return found;
}

function physicalChunk(pixelsPerMetre: number): Uint8Array {
  const data = new Uint8Array(9);
  const view = new DataView(data.buffer);
  view.setUint32(0, pixelsPerMetre);
  view.setUint32(4, pixelsPerMetre);
  data[8] = 1;
  return pngChunk('pHYs', data);
}

describe('recorded image DPI', () => {
  it.each([
    [150, 5906],
    [300, 11811],
  ])('writes one valid pHYs chunk before the PNG pixels at %i DPI', async (dpi, perMetre) => {
    const png = withDpi(createPngBytes(8, 8), 'png', dpi);
    const found = chunks(png);

    expect(found.map((chunk) => chunk.type)).toEqual(['IHDR', 'pHYs', 'IDAT', 'IEND']);
    // Compared whole, so the checksum is covered as well as the value.
    expect([...found[1].raw]).toEqual([...physicalChunk(perMetre)]);

    const doc = await PDFDocument.create();
    expect((await doc.embedPng(png)).width).toBe(8);
  });

  it('replaces a DPI the PNG already carries', () => {
    const twice = withDpi(withDpi(createPngBytes(8, 8), 'png', 150), 'png', 300);
    const physical = chunks(twice).filter((chunk) => chunk.type === 'pHYs');
    expect(physical).toHaveLength(1);
    expect([...physical[0].raw]).toEqual([...physicalChunk(11811)]);
  });

  it('rewrites the JFIF density in place', () => {
    const original = createJpegBytes();
    const jpeg = withDpi(original, 'jpeg', 300);
    expect(jpeg.length).toBe(original.length);
    expect([...jpeg.slice(13, 18)]).toEqual([1, 300 >> 8, 300 & 0xff, 300 >> 8, 300 & 0xff]);
  });

  it('adds a JFIF header to a JPEG that has none', async () => {
    const original = createJpegBytes();
    const bare = new Uint8Array([...original.slice(0, 2), ...original.slice(20)]);
    const jpeg = withDpi(bare, 'jpeg', 150);

    expect(jpeg.length).toBe(original.length);
    expect(String.fromCharCode(...jpeg.slice(6, 10))).toBe('JFIF');
    expect([...jpeg.slice(13, 18)]).toEqual([1, 0, 150, 0, 150]);
    const doc = await PDFDocument.create();
    expect((await doc.embedJpg(jpeg)).width).toBe(1);
  });
});
