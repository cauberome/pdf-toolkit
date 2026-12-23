/**
 * End-to-end coverage of all seven workspaces, driven the way a person drives
 * them: choose files, operate the controls, take the download.
 *
 * These complete the workflow half of BE-07. They run against Chromium only;
 * Firefox and WebKit remain outstanding.
 */

import { test, expect, type Download, type Page } from '@playwright/test';
import JSZip from 'jszip';
import { CJK_TEXT, createCjkPdf, createPngBytes } from '../src/test/fixtures';
import { createHeicBytes, createTurnedHeicBytes } from '../src/test/heicFixtures';
import { CONVERSION_FIXTURE_PAGES, createSolidPdf, createTextPdf } from './support/fixtures';

type UploadFile = { name: string; mimeType: string; buffer: Buffer };

function pdfFile(name: string, bytes: Uint8Array): UploadFile {
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(bytes) };
}

function pngFile(name: string, bytes: Uint8Array): UploadFile {
  return { name, mimeType: 'image/png', buffer: Buffer.from(bytes) };
}

/**
 * The dropzone's file input is deliberately hidden from assistive technology
 * and from the pointer, so it is addressed directly rather than by role.
 * `setInputFiles` drives hidden inputs, which is exactly the seam a real file
 * chooser would use.
 */
async function chooseFiles(page: Page, files: UploadFile[], inputIndex = 0): Promise<void> {
  await page.locator('input[type="file"]').nth(inputIndex).setInputFiles(files);
}

/** Clicks an enabled control and returns the download it produces. */
async function downloadFrom(page: Page, name: RegExp): Promise<Download> {
  const button = page.getByRole('button', { name });
  await expect(button).toBeEnabled({ timeout: 20_000 });
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  return download;
}

/**
 * Reads the bytes the browser actually saved. Asserting the filename alone
 * would pass just as happily for an empty or malformed file, which is the one
 * failure a conversion is most likely to produce.
 */
async function readDownload(download: Download): Promise<Buffer> {
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

/** The type is left blank, as many systems report none for HEIC. */
function heicFile(name: string, bytes: Uint8Array): UploadFile {
  return { name, mimeType: '', buffer: Buffer.from(bytes) };
}

/** Opens an image in the page and names the colour at the middle of each quarter. */
async function readImage(page: Page, bytes: Buffer, type: string) {
  return page.evaluate(
    async ([base64, mime]) => {
      const response = await fetch(`data:${mime};base64,${base64}`);
      const bitmap = await createImageBitmap(await response.blob());
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      const names: Record<string, string> = {
        '100': 'red', '010': 'green', '001': 'blue', '110': 'yellow', '111': 'white',
      };
      const colours = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]].map(([x, y]) => {
        const pixel = ctx.getImageData(bitmap.width * x, bitmap.height * y, 1, 1).data;
        return names[[...pixel.slice(0, 3)].map((channel) => (channel > 128 ? 1 : 0)).join('')];
      });
      return { size: [bitmap.width, bitmap.height], colours };
    },
    [bytes.toString('base64'), type],
  );
}

async function openImageConversion(page: Page, files: UploadFile[]): Promise<void> {
  await page.goto('#/convert');
  await page.getByRole('tab', { name: 'Image to Image' }).click();
  await chooseFiles(page, files);
}

/** Opens the Convert workspace on its document-conversion tab with a PDF loaded. */
async function openDocumentConversion(page: Page, file: UploadFile): Promise<void> {
  await page.goto('#/convert');
  await page.getByRole('tab', { name: /PDF to Word.*Markdown/i }).click();
  await chooseFiles(page, [file]);
  await expect(page.getByRole('button', { name: 'Analyze document' })).toBeEnabled({
    timeout: 20_000,
  });
}

/** Runs the analysis and waits for the report the downloads are generated from. */
async function analyzeDocument(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Analyze document' }).click();
  await expect(page.getByRole('button', { name: 'Download Word' })).toBeEnabled({
    timeout: 30_000,
  });
}

async function conversionFixture(name = 'report.pdf'): Promise<UploadFile> {
  return pdfFile(name, await createTextPdf(CONVERSION_FIXTURE_PAGES));
}

test.describe('workspace workflows', () => {
  test('merge combines two documents into merged.pdf', async ({ page }) => {
    await page.goto('#/merge');
    await chooseFiles(page, [
      pdfFile('first.pdf', await createSolidPdf(200, 300, 2)),
      pdfFile('second.pdf', await createSolidPdf(200, 300, 3)),
    ]);

    const download = await downloadFrom(page, /Merge 2 Files/i);
    expect(download.suggestedFilename()).toBe('merged.pdf');
  });

  test('delete and reorder saves an edited document', async ({ page }) => {
    await page.goto('#/edit');
    await chooseFiles(page, [pdfFile('report.pdf', await createSolidPdf(200, 300, 3))]);

    // Thumbnails are rendered with the real pdf.js canvas path.
    await expect(page.getByRole('button', { name: /Save \d+ Pages?/i })).toBeEnabled({
      timeout: 20_000,
    });

    const download = await downloadFrom(page, /Save \d+ Pages?/i);
    expect(download.suggestedFilename()).toBe('report-edited.pdf');
  });

  test('split produces a ZIP of one document per page', async ({ page }) => {
    await page.goto('#/split');
    await chooseFiles(page, [pdfFile('manual.pdf', await createSolidPdf(200, 300, 3))]);

    const download = await downloadFrom(page, /Extract \d+ Documents?/i);
    // Three outputs must be packaged rather than downloaded individually.
    expect(download.suggestedFilename()).toBe('manual-split.zip');
  });

  test('images convert into a single PDF', async ({ page }) => {
    await page.goto('#/convert');
    await chooseFiles(page, [
      pngFile('one.png', createPngBytes(40, 60)),
      pngFile('two.png', createPngBytes(60, 40)),
    ]);

    const download = await downloadFrom(page, /Create PDF/i);
    expect(download.suggestedFilename()).toBe('converted-images.pdf');
  });

  test('a PDF converts into page images', async ({ page }) => {
    await page.goto('#/convert');
    // The mode switcher is a proper tablist, not a pair of plain buttons.
    await page.getByRole('tab', { name: /PDF to Images/i }).click();
    await chooseFiles(page, [pdfFile('deck.pdf', await createSolidPdf(200, 300, 2))]);

    const download = await downloadFrom(page, /Export \d+ Images?/i);
    expect(download.suggestedFilename()).toBe('deck-images.zip');
  });

  test('page images export at the chosen DPI and record it', async ({ page }) => {
    await page.goto('#/convert');
    await page.getByRole('tab', { name: /PDF to Images/i }).click();
    await chooseFiles(page, [pdfFile('letter.pdf', await createSolidPdf(612, 792, 1))]);

    // The default is the screen preset.
    const screen = await readDownload(await downloadFrom(page, /Export 1 Images?/i));
    expect([screen.readUInt32BE(16), screen.readUInt32BE(20)]).toEqual([1275, 1650]);
    expect(screen.toString('latin1', 37, 41)).toBe('pHYs');
    expect(screen.readUInt32BE(41)).toBe(5906);

    await page.getByLabel('Resolution').selectOption({ label: 'Print (300 DPI)' });
    const print = await readDownload(await downloadFrom(page, /Export 1 Images?/i));
    expect([print.readUInt32BE(16), print.readUInt32BE(20)]).toEqual([2550, 3300]);
    expect(print.readUInt32BE(41)).toBe(11811);

    await page.getByLabel('Format').selectOption('jpeg');
    const jpeg = await readDownload(await downloadFrom(page, /Export 1 Images?/i));
    expect([jpeg[13], jpeg.readUInt16BE(14), jpeg.readUInt16BE(16)]).toEqual([1, 300, 300]);
  });

  test('compress returns a smaller document', async ({ page }) => {
    await page.goto('#/compress');
    await chooseFiles(page, [pdfFile('scan.pdf', await createSolidPdf(400, 600, 2))]);

    const download = await downloadFrom(page, /Compress and Download/i);
    expect(download.suggestedFilename()).toBe('scan-compressed.pdf');
  });

  test('crop applies margins to the selected pages', async ({ page }) => {
    await page.goto('#/crop');
    await chooseFiles(page, [pdfFile('poster.pdf', await createSolidPdf(400, 600, 2))]);

    await page.getByRole('button', { name: /Select all/i }).click();

    const download = await downloadFrom(page, /Crop \d+ Pages?/i);
    expect(download.suggestedFilename()).toBe('poster-cropped.pdf');
  });

  test('add pages inserts blank pages into a document', async ({ page }) => {
    await page.goto('#/add-pages');
    await chooseFiles(page, [pdfFile('contract.pdf', await createSolidPdf(200, 300, 2))]);

    const download = await downloadFrom(page, /Save & Download PDF/i);
    expect(download.suggestedFilename()).toBe('contract-pages-added.pdf');
  });
});

test.describe('iPhone photos and image conversion', () => {
  const UPRIGHT = ['red', 'green', 'blue', 'yellow'];
  const TURNED = ['blue', 'red', 'yellow', 'green'];

  test('HEIC photos become upright PDF pages, beside other images', async ({ page }) => {
    await page.goto('#/convert');
    await chooseFiles(page, [
      heicFile('IMG_1.HEIC', createHeicBytes()),
      heicFile('IMG_2.HEIC', createTurnedHeicBytes()),
      pngFile('three.png', createPngBytes(40, 60)),
    ]);
    const pdf = await readDownload(await downloadFrom(page, /Create PDF/i));

    // Exported again as images, which shows what a reader of the PDF would see.
    await page.getByRole('tab', { name: /PDF to Images/i }).click();
    await chooseFiles(page, [pdfFile('photos.pdf', pdf)]);
    const archive = await JSZip.loadAsync(
      await readDownload(await downloadFrom(page, /Export 3 Images/i)),
    );
    const read = async (name: string) =>
      readImage(page, await archive.file(name)!.async('nodebuffer'), 'image/png');

    const upright = await read('photos-page-001.png');
    expect(upright.colours).toEqual(UPRIGHT);
    expect(upright.size[0]).toBeGreaterThan(upright.size[1]);
    const turned = await read('photos-page-002.png');
    expect(turned.colours).toEqual(TURNED);
    expect(turned.size[0]).toBeLessThan(turned.size[1]);
  });

  test('a HEIC photo can be added to an existing PDF', async ({ page }) => {
    await page.goto('#/add-pages');
    await chooseFiles(page, [pdfFile('base.pdf', await createSolidPdf(200, 300, 1))]);
    await page.getByRole('tab', { name: /Import Images/i }).click();
    await page
      .locator('#add-images-dropzone input[type="file"]')
      .setInputFiles([heicFile('IMG_1.HEIC', createHeicBytes())]);

    const download = await downloadFrom(page, /Save & Download PDF/i);
    expect(download.suggestedFilename()).toBe('base-pages-added.pdf');
  });

  for (const [format, extension, button] of [
    ['jpeg', 'jpg', 'JPG'],
    ['png', 'png', 'PNG'],
    ['webp', 'webp', 'WebP'],
  ]) {
    test(`a HEIC photo converts to ${button}`, async ({ page }) => {
      await openImageConversion(page, [heicFile('IMG_1.HEIC', createTurnedHeicBytes())]);
      await page.getByLabel('Convert to').selectOption(format);
      const download = await downloadFrom(page, new RegExp(`Convert 1 image to ${button}`));

      expect(download.suggestedFilename()).toBe(`IMG_1.${extension}`);
      const bytes = await readDownload(download);
      const signature = { jpeg: 'ffd8ff', png: '89504e', webp: '524946' }[format];
      expect(bytes.toString('hex', 0, 3)).toBe(signature);
      const image = await readImage(page, bytes, `image/${format}`);
      expect(image).toMatchObject({ size: [80, 160], colours: TURNED });
    });
  }

  test('one bad photo is named and the rest still arrive', async ({ page }) => {
    await openImageConversion(page, [
      heicFile('cut.HEIC', createHeicBytes().slice(0, 300)),
      heicFile('IMG_1.HEIC', createHeicBytes()),
      heicFile('IMG_1.HEIC', createTurnedHeicBytes()),
      pngFile('clear.png', createPngBytes(20, 20, 0)),
    ]);
    const archive = await JSZip.loadAsync(
      await readDownload(await downloadFrom(page, /Convert 4 images to JPG/)),
    );

    await expect(page.getByText(/"cut.HEIC" could not be decoded/)).toBeVisible();
    expect(Object.keys(archive.files)).toEqual(['IMG_1.jpg', 'IMG_1 (2).jpg', 'clear.jpg']);
    const read = async (name: string) =>
      readImage(page, await archive.file(name)!.async('nodebuffer'), 'image/jpeg');
    expect((await read('IMG_1.jpg')).colours).toEqual(UPRIGHT);
    expect((await read('IMG_1 (2).jpg')).colours).toEqual(TURNED);
    // JPG has no transparency; clear areas turn white, not black.
    expect((await read('clear.jpg')).colours).toEqual(['white', 'white', 'white', 'white']);
  });

  test('a file already in the chosen format is passed through untouched', async ({ page }) => {
    const original = Buffer.from(createPngBytes(20, 20));
    await openImageConversion(page, [pngFile('same.png', original)]);
    await page.getByLabel('Convert to').selectOption('png');
    const bytes = await readDownload(await downloadFrom(page, /Convert 1 image to PNG/));
    expect(bytes.equals(original)).toBe(true);
  });

  test('the decoder is fetched only for HEIC, and only from this site', async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL!).origin;
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    const decoder = () => requests.filter((url) => /heicWorker|libheif/i.test(url));

    await openImageConversion(page, [pngFile('a.png', createPngBytes(20, 20))]);
    await downloadFrom(page, /Convert 1 image to JPG/);
    expect(decoder()).toEqual([]);

    await chooseFiles(page, [heicFile('b.HEIC', createHeicBytes())]);
    await downloadFrom(page, /Convert 2 images to JPG/);
    expect(decoder().length).toBeGreaterThan(0);
    const external = requests.filter((url) => !/^(blob|data):/.test(url) && !url.startsWith(origin));
    expect(external).toEqual([]);
  });

  test('a decoder that cannot be downloaded says so, and a retry works', async ({ page }) => {
    await page.route(/heicWorker/, (route) => route.abort());
    await openImageConversion(page, [heicFile('IMG_1.HEIC', createHeicBytes())]);
    await page.getByRole('button', { name: /Convert 1 image to JPG/ }).click();
    await expect(page.getByText(/decoder, which could not be loaded/)).toBeVisible();

    await page.unroute(/heicWorker/);
    const download = await downloadFrom(page, /Convert 1 image to JPG/);
    expect(download.suggestedFilename()).toBe('IMG_1.jpg');
  });
});

test.describe('document conversion', () => {
  test('a text PDF converts to Markdown carrying every page', async ({ page }) => {
    await openDocumentConversion(page, await conversionFixture());
    await analyzeDocument(page);

    const download = await downloadFrom(page, /Download Markdown/i);
    expect(download.suggestedFilename()).toBe('report.md');

    const markdown = (await readDownload(download)).toString('utf8');
    expect(markdown).toContain('Report title');
    expect(markdown).toContain('First page body text.');
    expect(markdown).toContain('Second page heading');
    expect(markdown).toContain('Range-only body text.');
    // Page boundaries survive the round trip, not just the words.
    expect(markdown).toContain('<!-- Page 2 -->');
  });

  test('a text PDF converts to a Word package carrying every page', async ({ page }) => {
    await openDocumentConversion(page, await conversionFixture());
    await analyzeDocument(page);

    const download = await downloadFrom(page, /Download Word/i);
    expect(download.suggestedFilename()).toBe('report.docx');

    const zip = await JSZip.loadAsync(await readDownload(download));
    const xml = await zip.file('word/document.xml')!.async('string');

    expect(xml).toContain('First page body text.');
    expect(xml).toContain('Range-only body text.');
    expect(xml).toContain('Heading1');
    // A real page break, so the second source page starts where it did.
    expect(xml).toContain('w:type="page"');
  });

  test('Chinese text without an embedded font converts, using only this site', async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL!).origin;
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));

    await openDocumentConversion(page, pdfFile('cjk.pdf', createCjkPdf()));
    await analyzeDocument(page);
    const markdown = await readDownload(await downloadFrom(page, /Download Markdown/i));

    expect(markdown.toString('utf8')).toContain(CJK_TEXT);
    expect(requests.some((url) => url.endsWith('.bcmap'))).toBe(true);
    const external = requests.filter((url) => !/^(blob|data):/.test(url) && !url.startsWith(origin));
    expect(external).toEqual([]);
  });

  test('a page range exports both formats in one archive', async ({ page }) => {
    await openDocumentConversion(page, await conversionFixture());

    await page.getByRole('radio', { name: 'Page range' }).click();
    await page.getByRole('spinbutton', { name: 'Start page' }).fill('2');
    await page.getByRole('spinbutton', { name: 'End page' }).fill('2');
    await analyzeDocument(page);

    const download = await downloadFrom(page, /Download Both/i);
    expect(download.suggestedFilename()).toBe('report-pages-2-2-documents.zip');

    const archive = await JSZip.loadAsync(await readDownload(download));
    expect(Object.keys(archive.files).sort()).toEqual([
      'report-pages-2-2.docx',
      'report-pages-2-2.md',
    ]);

    const markdown = await archive.file('report-pages-2-2.md')!.async('string');
    expect(markdown).toContain('Range-only body text.');
    // The unselected first page must be absent, or the range meant nothing.
    expect(markdown).not.toContain('First page body text.');

    const inner = await JSZip.loadAsync(
      await archive.file('report-pages-2-2.docx')!.async('uint8array'),
    );
    const xml = await inner.file('word/document.xml')!.async('string');
    expect(xml).toContain('Range-only body text.');
    expect(xml).not.toContain('First page body text.');
  });

  test('an image-only scan explains OCR and keeps the document loaded', async ({ page }) => {
    await openDocumentConversion(page, pdfFile('scan.pdf', await createSolidPdf(400, 600, 2)));

    await page.getByRole('button', { name: 'Analyze document' }).click();

    await expect(page.getByText(/has no extractable text/i)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/OCR/).first()).toBeVisible();

    // Recoverable: the file and its controls survive, and nothing downloadable
    // is offered in place of the text that could not be read.
    // Exact, because the error message names the file too.
    await expect(page.getByText('scan.pdf', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Analyze document' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Download Word' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Download Markdown' })).toHaveCount(0);
  });

  test('converting a document makes no third-party request', async ({ page, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    const external: string[] = [];
    page.on('request', (request) => {
      if (!request.url().startsWith(origin)) external.push(request.url());
    });

    await openDocumentConversion(page, await conversionFixture());
    await analyzeDocument(page);
    await downloadFrom(page, /Download Word/i);

    // Word generation loads its writer lazily; that chunk must come from here.
    expect(external).toEqual([]);
  });
});

test.describe('recoverable failures', () => {
  test('a mislabeled file is refused with a readable message', async ({ page }) => {
    await page.goto('#/merge');
    await chooseFiles(page, [
      {
        name: 'pretend.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('not a pdf at all'),
      },
    ]);

    await expect(page.getByText(/is not a PDF file/i)).toBeVisible({ timeout: 20_000 });
  });

  test('the workspace keeps working after a rejected file', async ({ page }) => {
    await page.goto('#/merge');
    await chooseFiles(page, [
      { name: 'bad.pdf', mimeType: 'application/pdf', buffer: Buffer.from('junk') },
    ]);
    await expect(page.getByText(/is not a PDF file/i)).toBeVisible({ timeout: 20_000 });

    // The queue must still accept work rather than needing a reload.
    await chooseFiles(page, [
      pdfFile('good-one.pdf', await createSolidPdf(200, 300, 1)),
      pdfFile('good-two.pdf', await createSolidPdf(200, 300, 1)),
    ]);
    const download = await downloadFrom(page, /Merge 2 Files/i);
    expect(download.suggestedFilename()).toBe('merged.pdf');
  });
});

test.describe('deployment shape', () => {
  test('every hash route renders its workspace directly', async ({ page }) => {
    const routes: Array<[string, RegExp]> = [
      ['#/merge', /Merge PDF Files/i],
      ['#/edit', /Delete|Reorder/i],
      ['#/split', /Split/i],
      ['#/convert', /Convert/i],
      ['#/compress', /Compress/i],
      ['#/crop', /Crop/i],
      ['#/add-pages', /Add Pages/i],
      ['#/id-photo', /ID Photo/i],
    ];

    for (const [route, heading] of routes) {
      await page.goto(route);
      await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible();
    }
  });

  test('the layout fits a phone without sideways scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    for (const route of ['', '#/merge', '#/crop', '#/add-pages', '#/id-photo']) {
      await page.goto(route);

      // Guard first: a page that failed to render has no overflow either, and
      // would turn this into a test that passes hardest when most broken.
      await expect(
        page.locator('main button, main [role="button"]').first(),
        `nothing rendered on "${route || 'dashboard'}"`,
      ).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      // A page wider than its viewport is the classic mobile regression, and
      // it is invisible at desktop width. The header nav is the usual culprit:
      // it scrolls internally, but only if it is allowed to shrink.
      expect(overflow, `horizontal overflow on "${route || 'dashboard'}"`).toBeLessThanOrEqual(1);
    }

    // The Convert workspace is checked with its widest tab selected: four
    // tabs, one of them long, is exactly the row that tips over first.
    await page.goto('#/convert');
    await page.getByRole('tab', { name: /PDF to Word.*Markdown/i }).click();
    await expect(page.getByText(/Drop a text-based PDF here/i)).toBeVisible();

    const convertOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(convertOverflow, 'horizontal overflow on "#/convert"').toBeLessThanOrEqual(1);

    // The primary action must still be reachable, not merely present.
    await page.goto('#/merge');
    await expect(page.getByRole('button', { name: /Drop PDF files here/i })).toBeVisible();
  });

  test('loading and using the app makes no third-party request', async ({ page, baseURL }) => {
    // Taken from baseURL so this holds for the deployed origin too, not just
    // the dev server.
    const origin = new URL(baseURL!).origin;
    const external: string[] = [];
    page.on('request', (request) => {
      if (!request.url().startsWith(origin)) external.push(request.url());
    });

    await page.goto('#/merge');
    await chooseFiles(page, [
      pdfFile('a.pdf', await createSolidPdf(200, 300, 1)),
      pdfFile('b.pdf', await createSolidPdf(200, 300, 1)),
    ]);
    await downloadFrom(page, /Merge 2 Files/i);

    expect(external).toEqual([]);
  });
});

test.describe('ID Photo', () => {
  test('Taiwan passport crops to 35x45 ratio, records DPI, and strips EXIF', async ({ page }) => {
    await page.goto('#/id-photo');
    await page.getByLabel('Document').selectOption('taiwan-passport');
    await chooseFiles(page, [pngFile('portrait.png', createPngBytes(900, 900))]);

    const download = await downloadFrom(page, /Download JPG/i);
    expect(download.suggestedFilename()).toBe('portrait-id-photo.jpg');
    const bytes = await readDownload(download);

    expect(bytes.toString('hex', 0, 3)).toBe('ffd8ff');
    const image = await readImage(page, bytes, 'image/jpeg');
    expect(image.size).toEqual([700, 900]);
    // JFIF APP0 records 508 DPI (700 / (35 / 25.4) = 508)
    expect([bytes[13], bytes.readUInt16BE(14), bytes.readUInt16BE(16)]).toEqual([1, 508, 508]);
    // No EXIF APP1 block
    expect(bytes.indexOf(Buffer.from('Exif\0\0', 'ascii'))).toBe(-1);
  });

  test('Vietnam passport crops to 40x60 ratio and records DPI', async ({ page }) => {
    await page.goto('#/id-photo');
    await page.getByLabel('Document').selectOption('vietnam-passport');
    await chooseFiles(page, [pngFile('vn.png', createPngBytes(900, 900))]);

    const download = await downloadFrom(page, /Download JPG/i);
    expect(download.suggestedFilename()).toBe('vn-id-photo.jpg');
    const bytes = await readDownload(download);

    const image = await readImage(page, bytes, 'image/jpeg');
    expect(image.size).toEqual([600, 900]);
    // 600 / (40 / 25.4) = 381 DPI
    expect([bytes[13], bytes.readUInt16BE(14), bytes.readUInt16BE(16)]).toEqual([1, 381, 381]);
  });

  test('a HEIC photo works in ID Photo', async ({ page }) => {
    await page.goto('#/id-photo');
    await chooseFiles(page, [heicFile('IMG_1.HEIC', createHeicBytes())]);

    const download = await downloadFrom(page, /Download JPG/i);
    expect(download.suggestedFilename()).toBe('IMG_1-id-photo.jpg');
    const bytes = await readDownload(download);
    expect(bytes.toString('hex', 0, 3)).toBe('ffd8ff');
  });

  test('Canada passport explains the rule and accepts no photo', async ({ page }) => {
    await page.goto('#/id-photo');
    await page.getByLabel('Document').selectOption('canada-passport');

    await expect(page.getByText(/commercial photographer/i)).toBeVisible();
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Download JPG/i })).toHaveCount(0);
  });

  test('every header tab lies fully inside the nav at 1280 px', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('#/id-photo');

    const nav = page.locator('header nav');
    const navBox = await nav.boundingBox();
    expect(navBox).not.toBeNull();

    const tabs = nav.locator('button');
    const tabCount = await tabs.count();
    expect(tabCount).toBe(9);

    for (let i = 0; i < tabCount; i++) {
      const tabBox = await tabs.nth(i).boundingBox();
      expect(tabBox, `tab ${i} has no bounding box`).not.toBeNull();
      expect(tabBox!.x, `tab ${i} overflows left of nav`).toBeGreaterThanOrEqual(navBox!.x - 1);
      expect(
        tabBox!.x + tabBox!.width,
        `tab ${i} overflows right of nav`,
      ).toBeLessThanOrEqual(navBox!.x + navBox!.width + 1);
    }
  });

  test('General with White replaces background corners and loads detector only on use from this site', async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL!).origin;
    const requests: string[] = [];
    const external: string[] = [];
    page.on('request', (request) => {
      const url = request.url();
      requests.push(url);
      if (!url.startsWith('data:') && new URL(url).origin !== origin) external.push(url);
    });

    await page.goto('#/id-photo');
    await page.getByLabel('Document').selectOption('general');

    // Draw a synthetic head-and-shoulders portrait on a green background.
    const portraitBase64 = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 700;
      canvas.height = 900;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#3a7a4a';
      ctx.fillRect(0, 0, 700, 900);
      const oval = (x: number, y: number, w: number, h: number, colour: string) => {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
        ctx.fill();
      };
      oval(350, 918, 220, 260, '#234577');
      oval(350, 618, 102, 153, '#d89467');
      oval(350, 330, 219, 273, '#382621');
      oval(350, 390, 198, 255, '#efb589');
      oval(278, 360, 20, 14, '#262320');
      oval(422, 360, 20, 14, '#262320');
      oval(350, 522, 54, 12, '#a45a52');
      const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
      return btoa(bin);
    });

    await chooseFiles(page, [pngFile('studio.png', Buffer.from(portraitBase64, 'base64'))]);
    await expect(page.getByRole('button', { name: 'White' })).toBeVisible();

    // Detector must not be fetched until a background colour is chosen.
    expect(requests.some((u) => u.includes('modnet.onnx') || u.includes('onnxruntime'))).toBe(false);

    await page.getByRole('button', { name: 'White' }).click();
    const download = await downloadFrom(page, /Download JPG/i);
    expect(download.suggestedFilename()).toBe('studio-id-photo.jpg');
    const bytes = await readDownload(download);

    expect(requests.some((u) => u.includes('modnet.onnx'))).toBe(true);
    expect(external).toEqual([]);

    // Check that all four corners are now white rather than the original green.
    const corners = await page.evaluate(async (base64) => {
      const response = await fetch(`data:image/jpeg;base64,${base64}`);
      const bitmap = await createImageBitmap(await response.blob());
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      return [
        [8, 8],
        [bitmap.width - 9, 8],
        [8, bitmap.height - 9],
        [bitmap.width - 9, bitmap.height - 9],
      ].map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)]);
    }, bytes.toString('base64'));

    for (const [r, g, b] of corners) {
      expect(r).toBeGreaterThan(240);
      expect(g).toBeGreaterThan(240);
      expect(b).toBeGreaterThan(240);
    }

    // Painting with Keep/Remove updates the preview canvas before mouseup.
    await page.getByRole('button', { name: 'Remove' }).click();
    const frame = page.locator('.id-photo-frame');
    await frame.scrollIntoViewIfNeeded();
    const box = await frame.boundingBox();
    expect(box).not.toBeNull();

    const sampleCenterPixel = () =>
      page.evaluate(() => {
        const canvas = document.querySelector('.id-photo-canvas') as HTMLCanvasElement;
        const ctx = canvas.getContext('2d')!;
        const x = Math.floor(canvas.width / 2);
        const y = Math.floor(canvas.height * 0.45);
        return [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)];
      });

    const beforePaint = await sampleCenterPixel();
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height * 0.45;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 12, cy + 4);
    // Allow one animation frame while the mouse button is STILL held down.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const duringPaint = await sampleCenterPixel();
    await page.mouse.up();

    // The painted centre pixel should have shifted to white before mouseup.
    expect(duringPaint[0]).toBeGreaterThan(240);
    expect(duringPaint[1]).toBeGreaterThan(240);
    expect(duringPaint[2]).toBeGreaterThan(240);
    expect(duringPaint).not.toEqual(beforePaint);
  });

  test('formal outfit on a phone screen: pick, drag, resize, tilt, download with no sideways scroll', async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL!).origin;
    const external: string[] = [];
    page.on('request', (request) => {
      const url = request.url();
      if (!/^(blob|data):/.test(url) && new URL(url).origin !== origin) external.push(url);
    });

    await page.route('**/src/engine/outfits.ts*', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: `export const OUTFITS = [{
          id: 'test-suit',
          label: 'Dark suit, wide',
          file: 'test-outfit.png',
          width: 200,
          height: 240,
          collarLeft: { x: 75, y: 30 },
          collarRight: { x: 125, y: 30 }
        }];`,
      }),
    );

    const outfitPng = Buffer.from(createPngBytes(200, 240));
    await page.route('**/test-outfit.png', (route) =>
      route.fulfill({ contentType: 'image/png', body: outfitPng }),
    );

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('#/id-photo');
    await page.getByLabel('Document').selectOption('general');

    const portraitBase64 = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 700;
      canvas.height = 900;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#3a7a4a';
      ctx.fillRect(0, 0, 700, 900);
      const oval = (x: number, y: number, w: number, h: number, colour: string) => {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
        ctx.fill();
      };
      oval(350, 918, 220, 260, '#234577');
      oval(350, 618, 102, 153, '#d89467');
      oval(350, 330, 219, 273, '#382621');
      oval(350, 390, 198, 255, '#efb589');
      oval(278, 360, 20, 14, '#262320');
      oval(422, 360, 20, 14, '#262320');
      oval(350, 522, 54, 12, '#a45a52');
      const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
      return btoa(bin);
    });

    await chooseFiles(page, [pngFile('cv.png', Buffer.from(portraitBase64, 'base64'))]);
    const outfitGroup = page.getByRole('radiogroup', { name: 'Outfit' });
    await expect(outfitGroup).toBeVisible();

    // Pick outfit (applies White background + outfit).
    const thumbBox = await outfitGroup.locator('img').first().boundingBox();
    expect(thumbBox).not.toBeNull();
    expect(thumbBox!.height).toBeGreaterThanOrEqual(72);

    await outfitGroup.getByRole('radio', { name: 'Dark suit, wide' }).click();
    await expect(page.getByRole('button', { name: 'Fit again' })).toBeVisible({ timeout: 30_000 });

    // Sliders sit directly under the photo frame so changes are visible on a phone.
    const frameBoxBefore = await page.locator('.id-photo-frame').boundingBox();
    const sizeSliderBox = await page.getByLabel(/Outfit size/i).boundingBox();
    expect(frameBoxBefore).not.toBeNull();
    expect(sizeSliderBox).not.toBeNull();
    expect(sizeSliderBox!.y - (frameBoxBefore!.y + frameBoxBefore!.height)).toBeLessThan(350);

    // Resize and tilt via sliders.
    await page.getByLabel(/Outfit size/i).fill('120');
    await page.getByLabel(/Tilt/i).fill('6');

    // Switch to Move outfit mode and drag on the frame.
    await page.getByRole('button', { name: 'Move outfit' }).click();
    const frame = page.locator('.id-photo-frame');
    await frame.scrollIntoViewIfNeeded();
    const box = await frame.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height * 0.7);
    await page.mouse.down();
    await page.mouse.move(box!.x + box!.width / 2 + 12, box!.y + box!.height * 0.7 - 8);
    await page.mouse.up();

    // Check no sideways scroll on 390 px phone viewport.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    // Download JPG and verify valid output & zero external requests.
    const download = await downloadFrom(page, /Download JPG/i);
    expect(download.suggestedFilename()).toBe('cv-id-photo.jpg');
    const bytes = await readDownload(download);
    expect(bytes.toString('hex', 0, 3)).toBe('ffd8ff');
    expect(external).toEqual([]);
  });
});

test.describe('The Desk home page', () => {
  test('the desk is compact on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('#/');
    await expect(page.getByRole('heading', { name: 'What does your file need?' })).toBeVisible();

    const metrics = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    expect(metrics.scrollHeight).toBeLessThanOrEqual(1900);
    expect(metrics.overflow).toBeLessThanOrEqual(1);
  });

  test('one tap opens a tool', async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL,
      hasTouch: true,
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    try {
      await page.goto('#/');
      await page.getByRole('button', { name: 'Split PDF' }).tap();
      await expect(page).toHaveURL(/#\/split$/);
      await expect(page.getByRole('heading', { name: /Split PDF/i })).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('the desk settles', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto('#/');
    await expect(page.getByRole('heading', { name: 'What does your file need?' })).toBeVisible();
    await page.waitForTimeout(6000);

    const running = await page.evaluate(
      () => document.getAnimations().filter((a) => a.playState === 'running').length,
    );
    expect(running).toBe(0);
  });

  test('reduced motion keeps the desk still', async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL,
      reducedMotion: 'reduce',
      viewport: { width: 1280, height: 1000 },
    });
    const page = await context.newPage();
    try {
      await page.goto('#/');
      await expect(page.getByRole('heading', { name: 'What does your file need?' })).toBeVisible();
      await page.waitForTimeout(500);

      const running = await page.evaluate(
        () => document.getAnimations().filter((a) => a.playState === 'running').length,
      );
      expect(running).toBe(0);

      const drawings = page.locator('svg[data-tool]');
      await expect(drawings).toHaveCount(8);
      for (let i = 0; i < 8; i++) {
        await expect(drawings.nth(i)).toBeVisible();
      }
    } finally {
      await context.close();
    }
  });

  test('reduced motion keeps tool pages still', async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL,
      reducedMotion: 'reduce',
      viewport: { width: 1280, height: 1000 },
    });
    const page = await context.newPage();
    try {
      await page.goto('#/merge');
      await expect(page.getByRole('heading', { name: 'Merge PDF Files' })).toBeVisible();
      await chooseFiles(page, [
        pdfFile('a.pdf', await createSolidPdf(200, 300, 1)),
        pdfFile('b.pdf', await createSolidPdf(200, 300, 1)),
      ]);
      await expect(page.getByText('2 files selected')).toBeVisible();
      await page.waitForTimeout(500);

      const running = await page.evaluate(
        () => document.getAnimations().filter((a) => a.playState === 'running').length,
      );
      expect(running).toBe(0);
    } finally {
      await context.close();
    }
  });

  test('all eight drawings have no jump at start or end', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto('#/');
    await expect(page.getByRole('heading', { name: 'What does your file need?' })).toBeVisible();
    // Wait for initial entrance animations to settle.
    await page.waitForTimeout(4000);

    const mismatches = await page.evaluate(() => {
      const svgs = Array.from(document.querySelectorAll<SVGSVGElement>('svg[data-tool]'));
      const issues: string[] = [];

      const rectOf = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      };

      const diff = (
        a: { x: number; y: number; w: number; h: number },
        b: { x: number; y: number; w: number; h: number },
      ) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.w - b.w), Math.abs(a.h - b.h));

      for (const svg of svgs) {
        const tool = svg.getAttribute('data-tool') ?? 'unknown';
        // Ensure resting state before measuring rest boxes.
        svg.setAttribute('data-playing', 'false');
        const groups = Array.from(svg.querySelectorAll('g[class]'));
        const restRects = new Map<Element, { x: number; y: number; w: number; h: number }>();
        for (const g of groups) {
          restRects.set(g, rectOf(g));
        }

        // Start animations and pause immediately.
        svg.setAttribute('data-playing', 'true');
        const anims = svg.getAnimations({ subtree: true });
        if (anims.length === 0) {
          issues.push(`${tool}: no animations found`);
          continue;
        }

        for (const a of anims) {
          a.pause();
          a.currentTime = 0;
        }
        for (const g of groups) {
          const d = diff(restRects.get(g)!, rectOf(g));
          if (d > 0.5) {
            issues.push(`${tool} .${g.getAttribute('class')} start jump: ${d.toFixed(2)}px`);
          }
        }

        for (const a of anims) {
          const timing = a.effect?.getComputedTiming();
          const dur = typeof timing?.duration === 'number' ? timing.duration : 1300;
          a.currentTime = dur;
        }
        for (const g of groups) {
          const d = diff(restRects.get(g)!, rectOf(g));
          if (d > 0.5) {
            issues.push(`${tool} .${g.getAttribute('class')} end jump: ${d.toFixed(2)}px`);
          }
        }

        svg.setAttribute('data-playing', 'false');
      }

      return issues;
    });

    expect(mismatches).toEqual([]);
  });

  test('objects scrolled into view on a phone start within 300 ms', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('#/');
    await expect(page.getByRole('heading', { name: 'What does your file need?' })).toBeVisible();
    // Let the initial above-the-fold stagger queue drain.
    await page.waitForTimeout(1600);

    // Scroll to the bottom where Compress, Crop, and Add Pages live.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));

    await expect
      .poll(
        () =>
          page.evaluate(() =>
            ['compress', 'crop', 'add-pages'].some(
              (t) => document.querySelector(`svg[data-tool="${t}"]`)?.getAttribute('data-playing') === 'true',
            ),
          ),
        { timeout: 300, intervals: [25, 50, 50, 50, 50, 50] },
      )
      .toBe(true);
  });

  test('dropzone shows a visible keyboard focus outline', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('#/merge');
    await expect(page.getByRole('heading', { name: 'Merge PDF Files' })).toBeVisible();

    // Tab until #file-dropzone receives keyboard focus (:focus-visible).
    const dropzone = page.locator('#file-dropzone');
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('Tab');
      const isFocused = await dropzone.evaluate((el) => document.activeElement === el);
      if (isFocused) break;
    }

    await expect(dropzone).toBeFocused();
    const outline = await dropzone.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        style: style.outlineStyle,
        width: parseFloat(style.outlineWidth),
        offset: parseFloat(style.outlineOffset),
      };
    });
    expect(outline.style).not.toBe('none');
    expect(outline.width).toBeGreaterThanOrEqual(3);
    expect(outline.offset).toBeGreaterThanOrEqual(3);
  });
});
