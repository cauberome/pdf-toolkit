import type { IdPhotoPreset, RequiredBackground, SizeMm } from './idPhotoPresets';
import type { PersonMask } from './personClient';
import { replaceCanvasBackground } from './personMask';
import { drawWithOutfit, type OutfitLayer } from './outfitLayer';
import { ProcessingError } from './errors';
import { imageToCanvas, encodeCanvas } from './imageConverter';
import { withDpi } from './imageDpi';
import { assertValidImageBytes, readFileAsUint8Array } from './validation';

export type CropRect = { x: number; y: number; width: number; height: number };

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(n, max));
}

/** centre is 0..1 of the photo. zoom 1 is the largest crop that fits; the maximum is 8. */
export type CropView = { centreX: number; centreY: number; zoom: number };
export function cropFor(photo: { width: number; height: number }, size: SizeMm, view: CropView): CropRect {
  const scale = Math.min(photo.width / size.width, photo.height / size.height) / clamp(view.zoom, 1, 8);
  const width = Math.max(1, Math.round(size.width * scale));
  const height = Math.max(1, Math.round(size.height * scale));
  return {
    x: clamp(Math.round(view.centreX * photo.width - width / 2), 0, photo.width - width),
    y: clamp(Math.round(view.centreY * photo.height - height / 2), 0, photo.height - height),
    width, height,
  };
}

/** Heights as fractions of the frame, 0 at the top. Scales the head range when `size` differs from the preset. */
export function headGuide(preset: IdPhotoPreset, size: SizeMm) {
  const scale = size.height / preset.size.height;
  const chin = preset.chinFromTopMm * scale;
  return {
    chin: chin / size.height,
    crownHighest: (chin - preset.headMm.max * scale) / size.height,
    crownLowest: (chin - preset.headMm.min * scale) / size.height,
  };
}

/** Upright, sRGB, and flattened onto white. */
export async function loadIdPhoto(file: File): Promise<HTMLCanvasElement> {
  const bytes = await readFileAsUint8Array(file);
  const canvas = await imageToCanvas(file, bytes, assertValidImageBytes(bytes, file.name));
  const ctx = canvas.getContext('2d')!;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
  return canvas;
}

export type BackgroundIssue = 'dark' | 'tinted' | 'uneven' | 'busy';
/** Reads the frame's left and right edges beside the head. An empty list means nothing was found. */
export function checkBackground(frame: ImageData, required: RequiredBackground): BackgroundIssue[] {
  if (required === 'any') return [];
  const { width, height, data } = frame;
  const band = Math.max(1, Math.floor(width * 0.06));
  const top = Math.floor(height * 0.02);
  const bottom = Math.ceil(height * 0.4);
  const count = (bottom - top) * band;

  // Histograms keep memory bounded even for full-resolution photos.
  function median(histogram: Uint32Array) {
    let seen = 0;
    let lower = -1;
    for (let value = 0; value < histogram.length; value++) {
      seen += histogram[value];
      if (lower < 0 && seen * 2 >= count) lower = value;
      if (seen * 2 > count) return (lower + value) / 2;
    }
    return 0;
  }

  function edge(start: number) {
    const channels = Array.from({ length: 3 }, () => new Uint32Array(256));
    // Keep RGB sums until after the median to avoid rounding fractional brightness.
    const sums = new Uint32Array(3 * 255 + 1);
    for (let y = top; y < bottom; y++) {
      for (let x = start; x < start + band; x++) {
        const i = (y * width + x) * 4;
        for (let c = 0; c < 3; c++) channels[c][data[i + c]]++;
        sums[data[i] + data[i + 1] + data[i + 2]]++;
      }
    }
    const centre = median(sums);
    let outliers = 0;
    for (let sum = 0; sum < sums.length; sum++) {
      if (Math.abs(sum - centre) > 3 * 25) outliers += sums[sum];
    }
    const rgb = channels.map(median);
    return {
      brightness: centre / 3,
      tint: Math.max(...rgb) - Math.min(...rgb),
      busy: outliers > count * 0.4,
    };
  }
  const left = edge(0);
  const right = edge(width - band);
  const issues: BackgroundIssue[] = [];
  const threshold = required === 'white' ? 230 : 190;
  if ((left.brightness + right.brightness) / 2 < threshold) issues.push('dark');
  if (Math.max(left.tint, right.tint) > 25) issues.push('tinted');
  if (Math.abs(left.brightness - right.brightness) > 20) issues.push('uneven');
  if (left.busy || right.busy) issues.push('busy');
  return issues;
}

export type IdPhotoWarning =
  | { kind: 'too-few-pixels'; width: number; height: number; minWidth: number; minHeight: number }
  | { kind: 'low-dpi'; dpi: number; minDpi: number }
  | { kind: 'too-many-bytes'; bytes: number; maxBytes: number };
export type IdPhotoRequest = {
  preset: IdPhotoPreset; size: SizeMm; source: HTMLCanvasElement; crop: CropRect; fileName: string;
  background?: { colour: string; mask: PersonMask };
  outfit?: OutfitLayer;
};
export type IdPhotoResult = { data: Uint8Array; width: number; height: number; dpi: number; warnings: IdPhotoWarning[] };
export async function renderIdPhoto(request: IdPhotoRequest): Promise<IdPhotoResult> {
  const { preset, size, source, crop, fileName, background, outfit } = request;
  const matches = (old: CropRect) => old.x === crop.x && old.y === crop.y &&
    old.width === crop.width && old.height === crop.height;
  if (outfit) {
    if (preset.id !== 'general') {
      throw new ProcessingError('OUTFIT_NOT_ALLOWED', 'Outfit requires General photo', { fileName });
    }
    if (!background || !matches(outfit.visible.crop)) {
      throw new ProcessingError('INVALID_SELECTION', 'Missing background or stale outfit mask', { fileName });
    }
  }
  if (background) {
    const banned = preset.background.policy === 'banned' || preset.id.startsWith('taiwan-');
    if (banned) throw new ProcessingError('BACKGROUND_EDIT_BANNED', 'Background edits banned', { fileName });
    if (!matches(background.mask.crop)) {
      throw new ProcessingError('INVALID_SELECTION', 'Mask belongs to another crop', { fileName });
    }
  }
  const { x, y, width, height } = crop;
  const dpi = Math.round(width / (size.width / 25.4));
  const warnings: IdPhotoWarning[] = [];
  const { minPixels, minDpi, maxBytes } = preset;
  if (minPixels && (width < minPixels.width || height < minPixels.height)) {
    warnings.push({ kind: 'too-few-pixels', width, height, minWidth: minPixels.width, minHeight: minPixels.height });
  }
  if (minDpi && dpi < minDpi) warnings.push({ kind: 'low-dpi', dpi, minDpi });

  const canvas = document.createElement('canvas');
  let data: Uint8Array = new Uint8Array();
  for (const quality of [0.95, 0.9, 0.85, 0.8]) {
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new ProcessingError('OUT_OF_MEMORY', 'Cannot create crop canvas', { fileName });
    ctx.drawImage(source, -x, -y);
    if (background && outfit) drawWithOutfit(ctx, background, outfit);
    else if (background) replaceCanvasBackground(ctx, background.mask, background.colour);
    const blob = await encodeCanvas(canvas, 'jpeg', fileName, quality);
    data = withDpi(new Uint8Array(await blob.arrayBuffer()), 'jpeg', dpi);
    if (!maxBytes || data.length <= maxBytes) break;
  }
  if (maxBytes && data.length > maxBytes) {
    warnings.push({ kind: 'too-many-bytes', bytes: data.length, maxBytes });
  }
  return { data, width, height, dpi, warnings };
}

