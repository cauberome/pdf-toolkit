import type { PersonMask } from './personClient';

export type BrushStroke = {
  points: { x: number; y: number }[];
  radius: number;
  mode: 'keep' | 'remove';
};

export function paintMask(mask: PersonMask, stroke: BrushStroke): PersonMask {
  const { width, height } = mask;
  const { points, radius, mode } = stroke;
  const alpha = mask.alpha.slice();
  for (let i = 0; i < points.length; i++) {
    const a = points[i - 1] ?? points[i];
    const b = points[i];
    const dx = b.x - a.x, dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    const left = Math.max(0, Math.ceil(Math.min(a.x, b.x) - radius));
    const right = Math.min(width - 1, Math.max(a.x, b.x) + radius);
    const top = Math.max(0, Math.ceil(Math.min(a.y, b.y) - radius));
    const bottom = Math.min(height - 1, Math.max(a.y, b.y) + radius);
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const dot = (x - a.x) * dx + (y - a.y) * dy;
        const t = lengthSquared ? Math.max(0, Math.min(1, dot / lengthSquared)) : 0;
        if ((x - a.x - t * dx) ** 2 + (y - a.y - t * dy) ** 2 <= radius ** 2) {
          alpha[y * width + x] = mode === 'keep' ? 255 : 0;
        }
      }
    }
  }
  return { ...mask, alpha };
}

// Map pixel centres, clamping samples at the outside edges.
function sampler(data: Float32Array | Uint8ClampedArray, w: number, h: number, width: number, height: number) {
  return (x: number, y: number) => {
    const u = Math.min(w - 1, Math.max(0, (x + 0.5) * w / width - 0.5));
    const v = Math.min(h - 1, Math.max(0, (y + 0.5) * h / height - 0.5));
    const left = Math.floor(u), top = Math.floor(v);
    const right = Math.min(left + 1, w - 1);
    const row = top * w, next = Math.min(top + 1, h - 1) * w;
    const a = data[row + left] + (data[row + right] - data[row + left]) * (u - left);
    const b = data[next + left] + (data[next + right] - data[next + left]) * (u - left);
    return a + (b - a) * (v - top);
  };
}

/** The requested crop in fractional coordinates of this inference region. */
export function resizeMatte(data: Float32Array | Uint8ClampedArray, w: number, h: number,
  width: number, height: number, area = { x: 0, y: 0, width: 1, height: 1 }) {
  const fullWidth = width / area.width, fullHeight = height / area.height;
  const sample = sampler(data, w, h, fullWidth, fullHeight);
  const offsetX = area.x * fullWidth;
  const offsetY = area.y * fullHeight;
  const scale = data instanceof Float32Array ? 255 : 1;
  const alpha = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) alpha[y * width + x] = scale * sample(x + offsetX, y + offsetY);
  }
  return alpha;
}

const directions = [[1,0], [-1,0], [0,1], [0,-1], [1,1], [-1,1], [1,-1], [-1,-1]];

function blend(width: number, height: number, mask: PersonMask, colour: string,
  read: (top: number, rows: number) => Uint8ClampedArray,
  write: (data: Uint8ClampedArray, top: number) => void) {
  const sample = sampler(mask.alpha, mask.width, mask.height, width, height);
  // The 2x context expands a 24-pixel detector edge to 48 mask pixels.
  const reach = Math.max(32, 2 ** Math.ceil(Math.log2(48 * width / mask.width)));
  // Delayed writes preserve one strip of original background for the next search.
  const strip = Math.max(128, reach);
  const rgb = [1, 3, 5].map(i => parseInt(colour.slice(i, i + 2), 16));
  let previous: Uint8ClampedArray | undefined;
  for (let top = 0; top < height; top += strip) {
    const start = Math.max(0, top - reach);
    const end = Math.min(height, top + strip + reach);
    const input = read(start, end - start);
    const rows = Math.min(strip, height - top);
    const output = input.slice((top - start) * width * 4, (top - start + rows) * width * 4);
    const alpha = new Uint8ClampedArray((end - start) * width);
    for (let y = start; y < end; y++) {
      for (let x = 0; x < width; x++) alpha[(y - start) * width + x] = sample(x, y);
    }
    for (let y = top; y < top + rows; y++) {
      for (let x = 0; x < width; x++) {
        const a = alpha[(y - start) * width + x];
        if (a === 255) continue;
        const i = ((y - top) * width + x) * 4;
        let old = -1;
        if (a > 0) {
          // Find a nearly clear sample in the original image, across strip boundaries too.
          search: for (let d = 1; d <= reach; d *= 2) {
            for (const [dx, dy] of directions) {
              const sx = x + dx * d, sy = y + dy * d;
              if (sx < 0 || sx >= width || sy < start || sy >= end) continue;
              const index = (sy - start) * width + sx;
              if (alpha[index] < 13) {
                old = index * 4;
                break search;
              }
            }
          }
        }
        const fraction = a / 255;
        for (let c = 0; c < 3; c++) {
          const pixel = output[i + c];
          const foreground = old < 0 ? pixel * fraction : pixel - input[old + c] * (1 - fraction);
          output[i + c] = Math.max(0, Math.min(a, foreground)) + rgb[c] * (1 - fraction);
        }
        output[i + 3] = 255;
      }
    }
    // Delay writes until the next strip has sampled the original overlap.
    if (previous) write(previous, top - strip);
    previous = output;
    if (top + rows === height) write(output, top);
  }
}

export function replaceBackground(pixels: ImageData, mask: PersonMask, colour: string): void {
  const { data, width, height } = pixels;
  blend(width, height, mask, colour,
    (top, rows) => data.subarray(top * width * 4, (top + rows) * width * 4),
    (strip, top) => data.set(strip, top * width * 4));
}

export function replaceCanvasBackground(ctx: CanvasRenderingContext2D, mask: PersonMask, colour: string) {
  const { width, height } = ctx.canvas;
  blend(width, height, mask, colour,
    (top, rows) => ctx.getImageData(0, top, width, rows).data,
    (strip, top) => ctx.putImageData(new ImageData(strip, width), 0, top));
}
