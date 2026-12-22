import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { readJpegOrientation, withUprightTag } from '../engine/jpegOrientation';
import { imagesToPdf } from '../engine/pdfEngine';
import { asFile, createJpegBytes, withExifOrientation } from './fixtures';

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

  it('resets the tag to upright, changing nothing else', () => {
    for (const byteOrder of ['big', 'little'] as const) {
      const tagged = withExifOrientation(createJpegBytes(), 6, byteOrder);
      const upright = withExifOrientation(createJpegBytes(), 1, byteOrder);
      expect([...withUprightTag(tagged)]).toEqual([...upright]);
      // The caller's file is left alone.
      expect(readJpegOrientation(tagged)).toBe(6);
    }
  });

  it('embeds photos marked upright, so a viewer that obeys the tag cannot turn them again', async () => {
    const photo = asFile(withExifOrientation(createJpegBytes(), 6), 'photo.jpg', 'image/jpeg');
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
