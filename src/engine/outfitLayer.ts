import { ProcessingError } from './errors';
import type { headGuide } from './idPhoto';
import type { Outfit } from './outfits';
import type { PersonMask } from './personClient';
import { replaceCanvasBackground } from './personMask';

/** Collar centre in frame fractions, outfit width in frame widths. */
export type OutfitPlacement = { x: number; y: number; scale: number; degrees: number };
export type OutfitLayer = {
  outfit: Outfit;
  picture: CanvasImageSource;
  placement: OutfitPlacement;
  visible: PersonMask;
  /** Captured from the detected mask before any brush edits. */
  neck: Neck | null;
};

export async function loadOutfit(outfit: Outfit): Promise<HTMLCanvasElement> {
  try {
    const url = new URL(outfit.file, document.baseURI);
    if (url.origin !== location.origin) throw new Error('External outfit URL');
    const response = await fetch(url, { mode: 'same-origin', redirect: 'error' });
    if (!response.ok) throw new Error(response.statusText);
    const bitmap = await createImageBitmap(await response.blob());
    try {
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
      return canvas;
    } finally {
      bitmap.close();
    }
  } catch (cause) {
    throw new ProcessingError('OUTFIT_UNAVAILABLE', 'Cannot load outfit', { cause });
  }
}

export function fullyVisible(mask: PersonMask): PersonMask {
  return { ...mask, alpha: new Uint8ClampedArray(mask.width * mask.height).fill(255) };
}

/** Horizontal measurements use frame width, vertical ones use frame height. */
export type Neck = { y: number; left: number; right: number; chin: number; head: number };

export function findNeck(mask: PersonMask): Neck | null {
  const { width, height, alpha, crop } = mask;
  let column = -1;
  let crown = -1;
  const rows = [];
  for (let y = 0; y < height; y++) {
    const runs = [];
    let x = 0;
    while (x < width) {
      if (alpha[y * width + x] < 128) {
        x++;
        continue;
      }
      const left = x;
      while (x < width && alpha[y * width + x] >= 128) x++;
      runs.push({ left, right: x, span: x - left });
    }
    if (column < 0 && runs.length) {
      const widest = runs.reduce((a, b) => a.span >= b.span ? a : b);
      if (widest.span >= width * .06) {
        column = Math.floor((widest.left + widest.right) / 2);
        crown = y;
      }
    }
    const run = runs.find(r => r.left <= column && column < r.right) ?? runs[0];
    rows.push(run ?? { left: 0, right: 0, span: 0 });
  }
  if (crown < 0) return null;

  const shoulders = new Uint32Array(height + 1);
  for (let y = height - 1; y >= crown; y--) {
    shoulders[y] = Math.max(shoulders[y + 1], rows[y].span);
  }
  let best = Infinity;
  let first = -1, last = -1;
  let widest = 0, headWidth = 0;
  for (let y = crown; y < height; y++) {
    const { span } = rows[y];
    widest = Math.max(widest, span);
    // Stop at the shoulders before a narrower waist or hand can win.
    if (first >= 0 && span * 10 >= 13 * best && span * 10 >= 11 * headWidth) break;
    if (span < width * .06 || span > widest * .85) continue;
    const belowCrown = (y - crown) * crop.height / height;
    if (belowCrown < .5 * widest * crop.width / width) continue;
    // A bun can narrow before the actual head has appeared.
    if (widest < shoulders[y] / 4 || shoulders[y] * 10 < 13 * span) continue;
    if (span < best) {
      best = span;
      headWidth = widest;
      first = last = y;
    } else if (span === best && last === y - 1) {
      last = y;
    }
  }
  if (first < 0) return null;
  const middle = (first + last) / 2;
  const { left, right } = rows[Math.floor(middle)];
  // Convert horizontal spans to vertical fractions using the photo's aspect
  // ratio, independent of the resolution of the detector or preview.
  const head = Math.min(best / .48, headWidth / .75) / width * crop.width / crop.height;
  return { y: (middle + .5) / height, left: left / width, right: right / width,
    chin: crown / height + head, head };
}

function fittedScale(outfit: Outfit, neck: Neck | null, crop: PersonMask['crop']) {
  if (!neck) return 1.1;
  const { collarLeft: l, collarRight: r } = outfit;
  const gap = .56 * neck.head * crop.height / crop.width;
  return gap * outfit.width / Math.hypot(r.x - l.x, r.y - l.y);
}

function collarY(neck: Neck) {
  return neck.chin - .05 * neck.head;
}

export function fitOutfit(outfit: Outfit, mask: PersonMask, guide: ReturnType<typeof headGuide>): OutfitPlacement {
  const neck = findNeck(mask);
  return {
    x: neck ? (neck.left + neck.right) / 2 : .5,
    y: neck ? collarY(neck) : guide.chin + .04,
    scale: fittedScale(outfit, neck, mask.crop),
    degrees: 0,
  };
}

export function drawWithOutfit(ctx: CanvasRenderingContext2D,
  background: { colour: string; mask: PersonMask }, layer: OutfitLayer): void {
  const { outfit, picture, placement, visible, neck } = layer;
  const { width, height } = ctx.canvas;
  const { collarLeft: l, collarRight: r } = outfit;
  const fit = fittedScale(outfit, neck, visible.crop);
  // These guides follow the detected person, independent of the outfit transform.
  const centre = neck ? (neck.left + neck.right) * width / 2 : 0;
  const jaw = neck ? neck.y * height : 0;
  const collar = neck ? collarY(neck) * height : 0;
  const head = neck ? neck.head * visible.crop.height * width / visible.crop.width : 0;
  const halfJaw = neck ? (neck.right - neck.left) * width / 2 : 0;
  const inset = Math.max(0, halfJaw - .22 * head);
  const fade = .02 * head;
  const scale = Math.max(fit / 2, Math.min(2 * fit, placement.scale)) * width / outfit.width;
  const angle = Math.max(-15, Math.min(15, placement.degrees)) * Math.PI / 180;
  const a = Math.cos(angle) * scale, b = Math.sin(angle) * scale;
  const cx = (l.x + r.x) / 2, cy = (l.y + r.y) / 2;
  const tx = placement.x * width - a * cx + b * cy;
  const ty = placement.y * height - b * cx - a * cy;
  const wall = [1, 3, 5].map(i => parseInt(background.colour.slice(i, i + 2), 16));
  replaceCanvasBackground(ctx, background.mask, background.colour);

  // Keep the background result in place. Only the current strip needs both
  // the underlying pixels and the transformed, transparent clothing.
  const strip = document.createElement('canvas');
  strip.width = width;
  strip.height = Math.min(128, height);
  const paint = strip.getContext('2d', { willReadFrequently: true })!;
  for (let top = 0; top < height; top += strip.height) {
    const rows = Math.min(strip.height, height - top);
    paint.setTransform(a, b, -b, a, tx, ty - top);
    paint.drawImage(picture, 0, 0, outfit.width, outfit.height);
    const clothing = paint.getImageData(0, 0, width, rows).data;
    const photo = ctx.getImageData(0, top, width, rows);
    for (let y = 0; y < rows; y++) {
      const dy = top + y + .5 - ty;
      const frameY = top + y + .5;
      const belowJaw = neck && frameY >= jaw;
      const progress = collar > jaw ? Math.min(1, (frameY - jaw) / (collar - jaw)) : 1;
      const radius = halfJaw - inset * progress;
      const row = Math.floor((top + y + .5) * visible.height / height) * visible.width;
      for (let x = 0; x < width; x++) {
        const amount = visible.alpha[row + Math.floor((x + .5) * visible.width / width)] / 255;
        if (!amount) continue;
        const dx = x + .5 - tx;
        const u = (a * dx + b * dy) / (scale * scale);
        const v = (a * dy - b * dx) / (scale * scale);
        const outsideCollar = (u < l.x && v > l.y) || (u > r.x && v > r.y);
        const distance = Math.abs(x + .5 - centre) - radius;
        const clear = outsideCollar ? 1 : belowJaw && distance > 0 ? Math.min(1, distance / fade) : 0;
        const i = (y * width + x) * 4;
        const opacity = clothing[i + 3] / 255;
        if (!clear && !opacity) continue;
        for (let c = 0; c < 3; c++) {
          const original = photo.data[i + c];
          const base = original + clear * (wall[c] - original);
          const dressed = base + opacity * (clothing[i + c] - base);
          photo.data[i + c] = original + amount * (dressed - original);
        }
      }
    }
    ctx.putImageData(photo, 0, top);
    paint.setTransform(1, 0, 0, 1, 0, 0);
    paint.clearRect(0, 0, width, rows);
  }
  strip.width = 0;
}
