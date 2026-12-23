import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { readJpegOrientation, stripJpegHeaderFill, withUprightTag } from '../engine/jpegOrientation';
import { imagesToPdf } from '../engine/pdfEngine';
import { asFile, createJpegBytes, withExifOrientation } from './fixtures';

describe('JPEG orientation', () => {
  it.each([
    [1, false], [3, false], [1, true], [3, true],
  ] as const)('handles %i fill bytes before EXIF (preceding APP0: %s)', (count, afterApp0) => {
    const app0 = afterApp0 ? [0xff, 0xe0, 0, 4, 0, 0] : [];
    const fill = new Uint8Array(count).fill(0xff);
    const padded = (value: number) => {
      const jpeg = withExifOrientation(createJpegBytes(), value);
      return Uint8Array.of(...jpeg.slice(0, 2), ...app0, ...fill, ...jpeg.slice(2));
    };
    const photo = padded(6);
    expect(readJpegOrientation(photo)).toBe(6);
    expect(withUprightTag(photo)).toEqual(padded(1));
    expect(photo).toEqual(padded(6));
  });

  it('leaves a JPEG ending inside fill bytes untouched', () => {
    const photo = Uint8Array.of(0xff, 0xd8, 0xff, 0xff, 0xff);
    expect(readJpegOrientation(photo)).toBe(1);
    expect(withUprightTag(photo)).toBe(photo);
  });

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

  it('resets the tag to upright, changing nothing else', () => {
    for (const byteOrder of ['big', 'little'] as const) {
      const tagged = withExifOrientation(createJpegBytes(), 6, byteOrder);
      const upright = withExifOrientation(createJpegBytes(), 1, byteOrder);
      expect([...withUprightTag(tagged)]).toEqual([...upright]);
      // The caller's file is left alone.
      expect(readJpegOrientation(tagged)).toBe(6);
    }
  });

  it('preserves marker-like bytes inside segments and scan data', () => {
    const header = [0xff, 0xd8, 0xff, 0xe0, 0, 5, 0xff, 0xff, 0xc0];
    const scan = [0xff, 0xda, 0, 2, 0xff, 0xff, 0, 0xff, 0xd9];
    const clean = Uint8Array.of(...header, ...scan);
    expect(stripJpegHeaderFill(clean)).toBe(clean);
    const padded = Uint8Array.of(0, ...header, 0xff, ...scan).subarray(1);
    const result = stripJpegHeaderFill(padded);
    expect(result).toEqual(clean);
    expect(result.buffer.byteLength).toBe(clean.length);
    expect(result.buffer).not.toBe(padded.buffer);
  });

  it.each([0, 1, 3])('embeds an upright JPEG with %i fill bytes before EXIF and SOF', async (count) => {
    const tagged = withExifOrientation(createJpegBytes(), 6);
    const frame = tagged.findIndex((byte, i) => byte === 0xff && tagged[i + 1] === 0xc0);
    expect(frame).toBeGreaterThan(2);
    const fill = new Uint8Array(count).fill(0xff);
    const padded = Uint8Array.of(
      ...tagged.slice(0, 2), ...fill, ...tagged.slice(2, frame), ...fill, ...tagged.slice(frame),
    );
    const photo = asFile(padded, 'photo.jpg', 'image/jpeg');
    const doc = await PDFDocument.load(await imagesToPdf([photo]));

    const embedded = doc.context
      .enumerateIndirectObjects()
      .map(([, object]) => object)
      .filter((object) => object instanceof PDFRawStream)
      .filter((stream) => stream.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'));
    expect(embedded).toHaveLength(1);
    expect([...embedded[0].getContents()]).toEqual([...withExifOrientation(createJpegBytes(), 1)]);
  });
});
