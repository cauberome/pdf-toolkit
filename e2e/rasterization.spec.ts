/**
 * Real-canvas coverage for the raster path, and confirmation of the five
 * defects found in the pre-release review of BE-08/09/10.
 *
 * Every assertion here was previously out of reach: jsdom has no canvas, so
 * `pdfToImages` and everything downstream of it could only be tested through
 * their sizing rules. These tests run the actual code — pdf.js worker, canvas,
 * JPEG/PNG encoders — and read the pixels back.
 */

import { test, expect, type Page } from '@playwright/test';
import { createCjkPdf, withExifOrientation } from '../src/test/fixtures';
import {
  BANDED_HEIGHT,
  BANDED_WIDTH,
  createBandedRotatedPdf,
  createHeavyPdf,
  createMislabeledBytes,
  createRotatedPdf,
  createSolidPdf,
  cropBoxes,
  fromBase64,
  pageSizes,
  toBase64,
} from './support/fixtures';

async function openHarness(page: Page): Promise<void> {
  await page.goto('/e2e/harness/index.html');
  await page.waitForFunction(() => Boolean(window.engineApi));
}

test.beforeEach(async ({ page }) => {
  await openHarness(page);
});

test.describe('real canvas rasterisation', () => {
  test('renders a page to actual pixels at the documented dimensions', async ({ page }) => {
    const pdf = await createSolidPdf(200, 600);

    const result = await page.evaluate(async (b64: string) => {
      const api = window.engineApi!;
      const source = { id: 'solid', name: 'solid.pdf', bytes: api.fromBase64(b64) };
      const blobs = await api.renderer.pdfToImages(source, 'png', [0], 1);

      const bitmap = await createImageBitmap(blobs[0]);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);

      let coloured = 0;
      for (let i = 0; i < data.length; i += 4) {
        // The fixture is solid blue; anything non-white proves real drawing.
        if (data[i] < 200 && data[i + 2] > 150) coloured += 1;
      }
      return { width: bitmap.width, height: bitmap.height, coloured, blobSize: blobs[0].size };
    }, toBase64(pdf));

    // renderDimensions(200, 600, 1) — the 1x preset renders at a 1.5 viewport scale.
    expect(result.width).toBe(300);
    expect(result.height).toBe(900);
    expect(result.blobSize).toBeGreaterThan(0);
    // A blank canvas would score zero here; this is the check jsdom cannot make.
    expect(result.coloured).toBeGreaterThan(result.width * result.height * 0.9);
  });

  test('honours the 2x scale preset', async ({ page }) => {
    const pdf = await createSolidPdf(200, 600);

    const size = await page.evaluate(async (b64: string) => {
      const api = window.engineApi!;
      const source = { id: 'solid', name: 'solid.pdf', bytes: api.fromBase64(b64) };
      const blobs = await api.renderer.pdfToImages(source, 'png', [0], 2);
      const bitmap = await createImageBitmap(blobs[0]);
      return { width: bitmap.width, height: bitmap.height };
    }, toBase64(pdf));

    expect(size).toEqual({ width: 600, height: 1800 });
  });
});

test.describe('BE-08 — compression preserves page shape', () => {
  test('a rotated page keeps the shape a viewer draws, not its media box', async ({ page }) => {
    // Portrait 200x600 media box with /Rotate 90 — displayed as 600x200.
    const pdf = await createHeavyPdf(200, 600, { rotation: 90 });

    const out = await page.evaluate(async (b64: string) => {
      const api = window.engineApi!;
      const source = { id: 'rot', name: 'rotated.pdf', bytes: api.fromBase64(b64) };
      const result = await api.advanced.compressPdf(source, { mode: 'auto', preset: 'balanced' });
      return { bytes: api.toBase64(result.bytes), rasterized: result.rasterized };
    }, toBase64(pdf));

    // Guard: `compressPdf` returns the source untouched when rasterising would
    // enlarge it, which would leave the assertion below testing nothing.
    expect(out.rasterized).toBe(true);
    // Before the fix this came back [200, 600] and the content was stretched
    // into a page of the wrong aspect ratio.
    expect(await pageSizes(fromBase64(out.bytes))).toEqual([[600, 200]]);
  });

  test('a cropped page compresses to its cropped shape', async ({ page }) => {
    const pdf = await createHeavyPdf(400, 400);

    const out = await page.evaluate(async (b64: string) => {
      const api = window.engineApi!;
      const source = { id: 'sq', name: 'square.pdf', bytes: api.fromBase64(b64) };
      // Crop half the width away, leaving a 200x400 visible box.
      const cropped = await api.advanced.cropPdf(source, [0], {
        top: 0,
        right: 25,
        bottom: 0,
        left: 25,
      });
      const result = await api.advanced.compressPdf(
        { id: 'cropped', name: 'cropped.pdf', bytes: cropped },
        { mode: 'auto', preset: 'balanced' },
      );
      return { bytes: api.toBase64(result.bytes), rasterized: result.rasterized };
    }, toBase64(pdf));

    expect(out.rasterized).toBe(true);
    // Crop-then-compress is exactly the case the media-box sizing broke: the
    // raster page must follow the crop box, not the untouched 400x400 media box.
    expect(await pageSizes(fromBase64(out.bytes))).toEqual([[200, 400]]);
  });

  test('target mode validates a file that is already under the target', async ({ page }) => {
    const bytes = createMislabeledBytes();

    const failure = await page.evaluate(async (b64: string) => {
      const api = window.engineApi!;
      const source = { id: 'bad', name: 'not-really.pdf', bytes: api.fromBase64(b64) };
      try {
        await api.advanced.compressPdf(source, { mode: 'target', targetBytes: 10_000_000 });
        return { threw: false, code: null as string | null, message: '' };
      } catch (error) {
        const code = api.errors.isProcessingError(error) ? error.code : 'NOT_TYPED';
        return { threw: true, code, message: api.errors.toUserMessage(error) };
      }
    }, toBase64(bytes));

    // The early return used to hand this straight back as a successful result.
    expect(failure.threw).toBe(true);
    expect(failure.code).toBe('NOT_A_PDF');
    expect(failure.message).toContain('not-really.pdf');
  });
});

test.describe('BE-09 — crop follows the displayed orientation', () => {
  test('trimming the visual top removes the band shown at the top', async ({ page }) => {
    const pdf = await createBandedRotatedPdf(90);

    const counts = await page.evaluate(
      async ({ b64, band }: { b64: string; band: number }) => {
        const api = window.engineApi!;
        const bytes = api.fromBase64(b64);

        async function redFraction(pdfBytes: Uint8Array, name: string) {
          const blobs = await api.renderer.pdfToImages({ id: name, name, bytes: pdfBytes }, 'png', [0], 1);
          const bitmap = await createImageBitmap(blobs[0]);
          const canvas = document.createElement('canvas');
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(bitmap, 0, 0);
          const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
          let red = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (data[i] > 180 && data[i + 1] < 80 && data[i + 2] < 80) red += 1;
          }
          return red / (bitmap.width * bitmap.height);
        }

        const before = await redFraction(bytes, 'before.pdf');
        // Trim 30% off the top as the person sees it; the band occupies the
        // first `band`% of that edge, so it must disappear entirely.
        const cropped = await api.advanced.cropPdf({ id: 'r', name: 'rotated.pdf', bytes }, [0], {
          top: 30,
          right: 0,
          bottom: 0,
          left: 0,
        });
        const after = await redFraction(cropped, 'after.pdf');
        return { before, after, band };
      },
      { b64: toBase64(pdf), band: (40 / BANDED_WIDTH) * 100 },
    );

    // Control: the band really is on screen before cropping, so a zero
    // afterwards means the crop removed it rather than it never being drawn.
    expect(counts.before).toBeGreaterThan(0.1);
    // Before the fix the unrotated top was trimmed and the band survived.
    expect(counts.after).toBeLessThan(0.01);
  });

  test('crops only the selected page, and only its crop box', async ({ page }) => {
    const pdf = await createSolidPdf(300, 500, 3);

    const out = await page.evaluate(async (b64: string) => {
      const api = window.engineApi!;
      const source = { id: 'multi', name: 'multi.pdf', bytes: api.fromBase64(b64) };
      const cropped = await api.advanced.cropPdf(source, [1], {
        top: 10,
        right: 10,
        bottom: 10,
        left: 10,
      });
      return api.toBase64(cropped);
    }, toBase64(pdf));

    const bytes = fromBase64(out);
    const boxes = await cropBoxes(bytes);
    expect(boxes[0]).toEqual([300, 500]);
    expect(boxes[2]).toEqual([300, 500]);
    expect(boxes[1]).toEqual([240, 400]);

    // Crop is vector-preserving: it narrows the crop box and leaves every
    // media box — and therefore the page content itself — alone.
    expect(await pageSizes(bytes)).toEqual([
      [300, 500],
      [300, 500],
      [300, 500],
    ]);
  });
});

test.describe('BE-10 — page insertion', () => {
  test('a "match" blank page copies the size the neighbour displays at', async ({ page }) => {
    const pdf = await createRotatedPdf(90, 200, 600);

    const out = await page.evaluate(async (b64: string) => {
      const api = window.engineApi!;
      const source = { id: 'rot', name: 'rotated.pdf', bytes: api.fromBase64(b64) };
      const result = await api.advanced.addPagesToPdf(source, 1, {
        kind: 'blank',
        count: 1,
        size: 'match',
      });
      return api.toBase64(result);
    }, toBase64(pdf));

    const sizes = await pageSizes(fromBase64(out));
    // The neighbour displays as 600x200, so a portrait blank page beside it
    // would be the defect this replaced.
    expect(sizes[1]).toEqual([600, 200]);
  });

  test('an empty image selection reports a recoverable error naming the file', async ({ page }) => {
    const pdf = await createSolidPdf(200, 600);

    const failure = await page.evaluate(async (b64: string) => {
      const api = window.engineApi!;
      const source = { id: 'base', name: 'base-document.pdf', bytes: api.fromBase64(b64) };
      try {
        await api.advanced.addPagesToPdf(source, 0, { kind: 'images', files: [] });
        return { threw: false, code: null as string | null, message: '', recoverable: false };
      } catch (error) {
        const typed = api.errors.isProcessingError(error);
        return {
          threw: true,
          code: typed ? error.code : 'NOT_TYPED',
          message: api.errors.toUserMessage(error),
          recoverable: typed ? error.recoverable : false,
        };
      }
    }, toBase64(pdf));

    expect(failure.threw).toBe(true);
    expect(failure.code).toBe('INVALID_SELECTION');
    expect(failure.recoverable).toBe(true);
    // The name used to be missing, leaving the message about "this document".
    expect(failure.message).toContain('base-document.pdf');
  });
});

test('draws Chinese text that depends on a predefined character map', async ({ page }) => {
  const dark = await page.evaluate(async (b64: string) => {
    const api = window.engineApi!;
    const source = { id: 'cjk', name: 'cjk.pdf', bytes: api.fromBase64(b64) };
    const bitmap = await createImageBitmap((await api.renderer.pdfToImages(source, 'jpeg', [0], 2))[0]);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    // One count per 24-point character cell, at 3 pixels per point.
    return [0, 1, 2, 3].map((cell) => {
      const { data } = ctx.getImageData(120 + cell * 72, 200, 72, 120);
      let count = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] < 128) count += 1;
      return count;
    });
  }, toBase64(createCjkPdf()));

  // Every character leaves ink, and they are not all the same fallback box.
  expect(Math.min(...dark)).toBeGreaterThan(50);
  expect(new Set(dark).size).toBeGreaterThan(1);
});

test('local person detector on a 12 MP drawing', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => requests.push(request.url()));
  const result = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 4000;
    canvas.height = 3000;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#eee';
    ctx.fillRect(0, 0, 4000, 3000);
    ctx.translate(750, 650);
    ctx.scale(.625, .625);
    function oval(x: number, y: number, w: number, h: number, colour: string) {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
      ctx.fill();
      const shadow = ctx.createLinearGradient(x - w, y, x + w, y);
      shadow.addColorStop(0, '#0001');
      shadow.addColorStop(.4, '#0000');
      shadow.addColorStop(1, '#0006');
      ctx.fillStyle = shadow;
      ctx.fill();
    }
    oval(2000, 3800, 1500, 1600, '#234577');
    oval(2000, 2060, 340, 510, '#d89467');
    oval(2000, 1100, 730, 910, '#382621');
    for (const x of [1360, 2640]) oval(x, 1300, 104, 190, '#d89467');
    oval(2000, 1300, 660, 850, '#efb589');
    oval(1900, 470, 525, 174, '#382621');
    for (const x of [1760, 2240]) {
      oval(x, 1030, 155, 32, '#50352a');
      oval(x, 1160, 115, 48, '#fffbea');
      oval(x, 1160, 48, 48, '#382621');
      oval(x - 12, 1140, 10, 10, '#ffffff');
    }
    oval(2000, 1400, 75, 160, '#e3a57c');
    oval(2000, 1510, 100, 40, '#c48762');
    oval(2000, 1740, 180, 40, '#a45a52');
    // Crown at 769 and chin at 1994 span about 45 mm of the 60 mm frame.
    const crops = [{ x: 0, y: 0, width: 4000, height: 3000 },
      { x: 1271, y: 650, width: 1458, height: 1875 },
      { x: 1450, y: 660, width: 1100, height: 1650 }];
    const before = ctx.getImageData(0, 0, 4000, 3000);
    // Deterministic grain on the portrait to approximate camera texture.
    let seed = 123;
    for (let i = 0; i < before.data.length; i += 4) {
      if (before.data[i] === 238 && before.data[i + 1] === 238) continue;
      seed = Math.imul(1664525, seed) + 1013904223 | 0;
      const noise = (seed >>> 27) - 16;
      for (let c = 0; c < 3; c++) before.data[i + c] += noise;
    }
    ctx.putImageData(before, 0, 0);
    const masks = [];
    for (const crop of crops) {
      const { width, height, alpha } = await window.engineApi!.personClient.findPerson(canvas, crop, 'drawing.png');
      let lost = 0;
      for (let y = 0; y < height; y++) {
        const sy = crop.y + (y + .5) * crop.height / height;
        for (let x = 0; x < width; x++) {
          const sx = crop.x + (x + .5) * crop.width / width;
          const face = crop.width === 4000
            ? Math.abs(sx - 2000) < 160 && sy > 1200 && sy < 1650
            : x >= Math.floor(width * .4) && x < width * .6 && y >= Math.floor(height * .35) && y < height * .6;
          const torso = sy > 2450 && sy < 2850 && Math.abs(sx - 2000) < 350;
          if ((face || torso) && alpha[y * width + x] < 230) lost++;
        }
      }
      masks.push({ lost, width, height, length: alpha.length, crop });
    }
    const after = ctx.getImageData(0, 0, 4000, 3000);
    if (after.data.some((value, i) => before.data[i] !== value)) throw new Error('Source changed');
    return masks;
  });
  expect(requests.some(url => url.includes('modnet.onnx'))).toBe(true);
  for (const url of requests) expect(new URL(url).origin).toBe(new URL(page.url()).origin);
  for (const { width, height, length, crop, lost } of result) {
    expect(lost, `Subject coverage for ${crop.width} x ${crop.height}`).toBe(0);
    expect(Math.min(width, height)).toBe(512);
    expect(length).toBe(width * height);
    expect(Math.abs(height - width * crop.height / crop.width)).toBeLessThanOrEqual(1);
  }
});

test('ID photos preserve crop pixels, record DPI and flatten transparent PNGs on white', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { idPhoto, presets } = window.engineApi!;
    const preset = presets[0];
    const canvas = document.createElement('canvas');
    canvas.width = 700;
    canvas.height = 900;
    const png = await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!)));
    const source = await idPhoto.loadIdPhoto(new File([png], 'clear.png', { type: 'image/png' }));
    const frame = source.getContext('2d')!.getImageData(0, 0, 700, 900);
    const request = { preset, size: preset.size, source, fileName: 'clear.png' };
    const crop = { x: 0, y: 0, width: 700, height: 900 };
    const encode = async (width: number, height: number) => {
      const { data, warnings } = await idPhoto.renderIdPhoto({ ...request, crop: { ...crop, width, height } });
      const image = await createImageBitmap(new Blob([data], { type: 'image/jpeg' }));
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      const view = new DataView(data.buffer, data.byteOffset, data.length);
      return { width: image.width, height: image.height, warnings,
        dpi: [data[13], view.getUint16(14), view.getUint16(16)],
        exif: new TextDecoder().decode(data).includes('Exif'),
        corner: [...ctx.getImageData(0, 0, 1, 1).data] };
    };
    const mask = { width: 1, height: 1, alpha: new Uint8ClampedArray(1), crop };
    const banned = await idPhoto.renderIdPhoto({ ...request, crop, background: { colour: '#ffffff', mask } })
      .then(() => 'allowed', error => error.code);
    return { banned, issues: idPhoto.checkBackground(frame, 'white'), full: await encode(700, 900),
      small: await encode(200, 257) };
  });
  expect(result.banned).toBe('BACKGROUND_EDIT_BANNED');
  expect(result.issues).toEqual([]);
  expect(result.full).toEqual({ width: 700, height: 900, warnings: [], dpi: [1, 508, 508],
    exif: false, corner: [255, 255, 255, 255] });
  expect(result.small).toMatchObject({ width: 200, height: 257,
    warnings: [{ kind: 'too-few-pixels', width: 200, height: 257, minWidth: 413, minHeight: 531 }] });
});

test('12 MP background export keeps the subject and the original canvas', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { presets, idPhoto } = window.engineApi!;
    const source = document.createElement('canvas');
    const width = source.width = 3000;
    const height = source.height = 4000;
    const ctx = source.getContext('2d')!;
    ctx.fillStyle = '#00ff00';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#000';
    ctx.fillRect(1000, 0, 1000, height);
    const crop = { x: 0, y: 0, width, height };
    const alpha = new Uint8ClampedArray(600).fill(255, 200, 400);
    const mask = { crop, width: 600, height: 1, alpha };
    const start = performance.now();
    const { data } = await idPhoto.renderIdPhoto({
      preset: presets[4], size: { width: 30, height: 40 }, crop, source, fileName: 'test.png',
      background: { colour: '#ffffff', mask },
    });
    const ms = performance.now() - start;
    const image = await createImageBitmap(new Blob([data], { type: 'image/jpeg' }));
    const sample = document.createElement('canvas').getContext('2d')!;
    sample.drawImage(image, 0, 2048, width, 1, 0, 0, 3, 1);
    return { ms, original: [...ctx.getImageData(0, 0, 1, 1).data],
      row: [...sample.getImageData(0, 0, 3, 1).data] };
  });
  test.info().annotations.push({ type: '12 MP export', description: String(result.ms) });
  expect(result.original).toEqual([0,255,0,255]);
  expect(result.row).toEqual([255,255,255,255, 0,0,0,255, 255,255,255,255]);
});

test('General outfit follows tilt, restores painted pixels and matches the 12 MP export', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { outfits, masks, presets, idPhoto } = window.engineApi!;
    const { drawWithOutfit, fullyVisible, loadOutfit } = await outfits();
    function surface(width: number, height: number) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      return canvas.getContext('2d', { willReadFrequently: true })!;
    }
    const jacket = surface(200, 200);
    jacket.fillStyle = '#223366';
    jacket.fillRect(42, 0, 116, 200);
    const outfit = { id: 'test', label: 'Test', file: 'missing.webp', width: 200, height: 200,
      collarLeft: { x: 80, y: 0 }, collarRight: { x: 120, y: 0 } };
    const failed = await loadOutfit(outfit).then(() => 'loaded', e => e.code);
    const crop = { x: 0, y: 0, width: 3000, height: 4000 };
    const mask = { crop, width: 300, height: 400, alpha: new Uint8ClampedArray(120000).fill(255) };
    const background = { mask, colour: '#ffffff' };
    const layer = { outfit, picture: jacket.canvas, visible: fullyVisible(mask), neck: null,
      placement: { x: .5, y: .65, scale: 1, degrees: 0 } };
    function portrait(width: number, height: number) {
      const ctx = surface(width, height);
      ctx.fillStyle = '#ffd090';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#00ff00';
      ctx.fillRect(0, height * .65, width, height);
      return ctx;
    }
    let green = 0, changed = 0;
    for (const degrees of [0, 12]) {
      layer.placement.degrees = degrees;
      const ctx = portrait(300, 400);
      const before = ctx.getImageData(0, 0, 300, 400).data;
      drawWithOutfit(ctx, background, layer);
      const after = ctx.getImageData(0, 0, 300, 400).data;
      for (let i = 0; i < 120000; i++) {
        const dy = Math.floor(i / 300) + .5 - 260 - (i % 300 + .5 - 150) * Math.tan(degrees * Math.PI / 180);
        if (dy > 1 && after[i * 4 + 1] === 255 && after[i * 4] === 0) green++;
        if (dy < -1 && before.subarray(i * 4, i * 4 + 4).some((v, c) => v !== after[i * 4 + c])) changed++;
      }
    }
    const visible = masks.paintMask(layer.visible, { mode: 'remove', radius: 15,
      points: [{ x: 15, y: 350 }, { x: 150, y: 350 }] });
    const restored = portrait(300, 400);
    drawWithOutfit(restored, background, { ...layer, visible });
    const samples = [15, 150].map(x => [...restored.getImageData(x, 350, 1, 1).data]);
    const preview = portrait(320, 427);
    drawWithOutfit(preview, background, layer);
    const source = portrait(3000, 4000).canvas;
    const startedAt = Date.now();
    const start = performance.now();
    const { data } = await idPhoto.renderIdPhoto({ preset: presets[4], size: { width: 30, height: 40 },
      source, crop, fileName: 'test.png', background, outfit: layer });
    const ms = performance.now() - start;
    const jpeg = await createImageBitmap(new Blob([data], { type: 'image/jpeg' }));
    const decoded = surface(320, 427);
    decoded.drawImage(jpeg, 0, 0, 320, 427);
    const a = preview.getImageData(0, 0, 320, 427).data;
    const b = decoded.getImageData(0, 0, 320, 427).data;
    let diff = 0;
    for (let i = 0; i < a.length; i++) if (i % 4 !== 3) diff += Math.abs(a[i] - b[i]);
    return { ms, startedAt, failed, green, changed, samples, diff: diff / (320 * 427 * 3),
      jacket: [...preview.getImageData(160, 350, 1, 1).data] };
  });
  test.info().annotations.push({ type: '12 MP outfit', description: JSON.stringify(result) });
  expect(result.failed).toBe('OUTFIT_UNAVAILABLE');
  expect(result.green).toBe(0);
  expect(result.changed).toBe(0);
  expect(result.jacket).toEqual([34, 51, 102, 255]);
  expect(result.samples).toEqual([[0,255,0,255], [0,255,0,255]]);
  expect(result.diff).toBeLessThan(3);
});

test('shoulders clear below the jaw without moving when the mask is brushed', async ({ page }) => {
  const counts = await page.evaluate(async () => {
    const { outfits, masks } = window.engineApi!;
    const { drawWithOutfit, fullyVisible, findNeck, fitOutfit } = await outfits();
    const surface = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 300;
      canvas.height = 400;
      return canvas.getContext('2d')!;
    };
    const alpha = new Uint8ClampedArray(300 * 400);
    for (let y = 20; y < 400; y++) {
      const half = y < 155 ? 90 : y === 155 ? 48 : 145;
      alpha.fill(255, y * 300 + 150 - half, y * 300 + 150 + half);
    }
    const mask = { width: 300, height: 400, alpha, crop: { x: 0, y: 0, width: 300, height: 400 } };
    const outfit = { id: 'shirt', label: 'Shirt', file: 'test.webp', width: 300, height: 400,
      collarLeft: { x: 94, y: 0 }, collarRight: { x: 206, y: 0 } };
    const shirt = surface();
    shirt.fillStyle = '#254178';
    shirt.fillRect(50, 0, 200, 400);
    const guide = { chin: .8, crownLowest: .2, crownHighest: .1 };
    const neck = findNeck(mask);
    const placement = fitOutfit(outfit, mask, guide);
    const layer = { outfit, neck, placement, picture: shirt.canvas, visible: fullyVisible(mask) };
    function draw(person: typeof mask, dressed: boolean) {
      const ctx = surface();
      ctx.fillStyle = '#f0b090';
      ctx.fillRect(0, 0, 300, 400);
      ctx.fillStyle = '#00ff00';
      ctx.fillRect(0, 156, 300, 244);
      if (dressed) drawWithOutfit(ctx, { mask: person, colour: '#ffffff' }, layer);
      else masks.replaceCanvasBackground(ctx, person, '#ffffff');
      return ctx.getImageData(0, 0, 300, 400).data;
    }
    const original = draw(mask, false);
    const dressed = draw(mask, true);
    const edited = masks.paintMask(mask, { mode: 'remove', radius: 9, points: [{ x: 104, y: 155 }] });
    const brushed = draw(edited, true);
    // Moving the clothing away exposes the person-anchored clearing lines.
    layer.placement = { x: .7, y: .85, scale: 1.3, degrees: 12 };
    const moved = draw(mask, true);
    let cut = 0, green = 0, paintLeak = 0, painted = 0, fade = 0;
    for (let i = 0; i < alpha.length; i++) {
      const x = i % 300, y = Math.floor(i / 300);
      const radius = 48 - 4 * Math.max(0, Math.min(1, (y - 155) / 55));
      const distance = Math.abs(x + .5 - 150) - radius;
      const differs = (a: Uint8ClampedArray, b: Uint8ClampedArray) =>
        a.subarray(i * 4, i * 4 + 4).some((v, c) => v !== b[i * 4 + c]);
      if ((y < 155 || (y < 210 && distance < -.1)) && differs(dressed, original)) cut++;
      if (y >= 156 && y < 210 && distance > 4.1 &&
          (dressed[i * 4] !== 255 || moved[i * 4] !== 255)) green++;
      if (y === 180 && distance > 1 && distance < 3 && dressed[i * 4] > 0 && dressed[i * 4] < 255) fade++;
      if (differs(brushed, dressed)) {
        if (edited.alpha[i] === alpha[i]) paintLeak++;
        else painted++;
      }
    }
    return { cut, green, paintLeak, painted, fade };
  });
  expect(counts.cut).toBe(0);
  expect(counts.green).toBe(0);
  expect(counts.fade).toBeGreaterThan(0);
  expect(counts.paintLeak).toBe(0);
  expect(counts.painted).toBeGreaterThan(0);
});

test.describe('photo orientation', () => {
  const cases = [1, 2, 3, 4, 5, 6, 7, 8].map((orientation) => ({ orientation, padded: false }));
  cases.push({ orientation: 6, padded: true });
  for (const { orientation, padded } of cases) {
    const label = padded ? '6 with fill bytes' : String(orientation);
    test(`a photo tagged ${label} lands the way the browser shows it`, async ({ page }) => {
      const plain = await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 80;
        const ctx = canvas.getContext('2d')!;
        // One colour per corner, so any turn or mirror is distinguishable.
        ['#f00', '#0f0', '#00f', '#ff0'].forEach((colour, index) => {
          ctx.fillStyle = colour;
          ctx.fillRect((index % 2) * 80, Math.floor(index / 2) * 40, 80, 40);
        });
        return canvas.toDataURL('image/jpeg', 0.95).split(',')[1];
      });
      let tagged = withExifOrientation(fromBase64(plain), orientation);
      if (padded) {
        const frame = tagged.findIndex((byte, i) => byte === 0xff && tagged[i + 1] === 0xc0);
        expect(frame).toBeGreaterThan(2);
        tagged = Uint8Array.of(
          ...tagged.slice(0, 2), 0xff, ...tagged.slice(2, frame), 0xff, 0xff, 0xff, ...tagged.slice(frame),
        );
      }
      const base = await createSolidPdf(200, 300);

      const result = await page.evaluate(
        async ([photo, basePdf]) => {
          const api = window.engineApi!;
          const file = new File([api.fromBase64(photo)], 'photo.jpg', { type: 'image/jpeg' });

          const corners = async (blob: Blob) => {
            const image = new Image();
            image.src = URL.createObjectURL(blob);
            await image.decode();
            const canvas = document.createElement('canvas');
            canvas.width = image.naturalWidth;
            canvas.height = image.naturalHeight;
            const ctx = canvas.getContext('2d')!;
            ctx.drawImage(image, 0, 0);
            const points = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
            return {
              landscape: canvas.width > canvas.height,
              colours: points.map(([x, y]) =>
                [...ctx.getImageData(canvas.width * x, canvas.height * y, 1, 1).data.slice(0, 3)]
                  .map((channel) => (channel > 128 ? 1 : 0))
                  .join(''),
              ),
            };
          };
          const rendered = async (bytes: Uint8Array, index: number) =>
            corners(
              (await api.renderer.pdfToImages({ id: 'x', name: 'x.pdf', bytes }, 'png', [index], 1))[0],
            );

          return {
            browser: await corners(file),
            converted: await rendered(await api.core.imagesToPdf([file]), 0),
            inserted: await rendered(
              await api.advanced.addPagesToPdf(
                { id: 'base', name: 'base.pdf', bytes: api.fromBase64(basePdf) },
                1,
                { kind: 'images', files: [file] },
              ),
              1,
            ),
          };
        },
        [toBase64(tagged), toBase64(base)],
      );

      expect(new Set(result.browser.colours).size).toBe(4);
      expect(result.browser.landscape).toBe(orientation < 5);
      expect(result.converted).toEqual(result.browser);
      expect(result.inserted).toEqual(result.browser);
    });
  }
});

test.describe('privacy', () => {
  test('processing a document sends no network request', async ({ page }) => {
    const pdf = await createSolidPdf(200, 600, 2);
    const external: string[] = [];
    page.on('request', (request) => {
      const url = request.url();
      if (!url.startsWith('http://localhost:') && !url.startsWith('blob:') && !url.startsWith('data:')) {
        external.push(url);
      }
    });

    await page.evaluate(async (b64: string) => {
      const api = window.engineApi!;
      const source = { id: 'p', name: 'private.pdf', bytes: api.fromBase64(b64) };
      await api.advanced.compressPdf(source, { mode: 'auto', preset: 'balanced' });
      await api.renderer.pdfToImages(source, 'png', [0, 1], 1);
    }, toBase64(pdf));

    expect(external).toEqual([]);
  });
});

test.describe('fixture sanity', () => {
  test('the banded fixture is built as the crop test assumes', async () => {
    const pdf = await createBandedRotatedPdf(90);
    // Media box stays portrait; only /Rotate makes it display landscape.
    expect(await pageSizes(pdf)).toEqual([[BANDED_WIDTH, BANDED_HEIGHT]]);
  });
});
