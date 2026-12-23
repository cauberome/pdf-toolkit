import { ProcessingError, toProcessingError } from './errors';
import type { DetectorReply } from './personWorker';
import { resizeMatte } from './personMask';
import type { CropRect } from './idPhoto';
export type { CropRect } from './idPhoto';
export type PersonMask = { width: number; height: number; alpha: Uint8ClampedArray; crop: CropRect };

let worker: Worker | undefined;
let queue = Promise.resolve();
type Size = Pick<CropRect, 'width' | 'height'>;

function dimensions({ width, height }: Size, step = 1): Size {
  const scale = Math.min(512 / Math.min(width, height), 1024 / Math.max(width, height));
  const round = (n: number) => Math.max(1, Math.round(n * scale / step)) * step;
  return { width: round(width), height: round(height) };
}

function regions(photo: Size, crop: CropRect): CropRect[] {
  const cx = crop.x + crop.width / 2;
  const cy = crop.y + crop.height / 2;
  const width = Math.min(photo.width, 2 * crop.width);
  const height = Math.min(photo.height, 2 * crop.height);
  const real = {
    x: Math.max(0, Math.min(cx - width / 2, photo.width - width)),
    y: Math.max(0, Math.min(cy - height / 2, photo.height - height)),
    width, height,
  };

  // Shift upwards before checking the margins. Never invent pixels below the body.
  function shifted(factor: number) {
    const w = crop.width * factor, h = crop.height * factor;
    return { x: cx - w / 2, y: Math.min(cy - h / 2, photo.height - h), width: w, height: h };
  }
  const check = shifted(1.25);
  if (check.x >= 0 && check.y >= 0 && check.x + check.width <= photo.width) return [real];
  return [real, shifted(1.5)];
}

function wallColour(source: HTMLCanvasElement): string {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(source, 0, 0, source.width, source.height / 2, 0, 0, 16, 16);
  const { data } = ctx.getImageData(0, 0, 16, 16);
  const sums = [0, 0, 0];
  let count = 0;
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      if (y !== 0 && x !== 0 && x !== 15) continue;
      for (let c = 0; c < 3; c++) sums[c] += data[(y * 16 + x) * 4 + c];
      count++;
    }
  }
  return 'rgb(' + sums.map(sum => Math.round(sum / count)).join(', ') + ')';
}

async function detect(source: HTMLCanvasElement, crop: CropRect, fileName: string): Promise<PersonMask> {
  const { width, height } = dimensions(crop);
  const alpha = new Uint8ClampedArray(width * height);
  for (const [index, region] of regions(source, crop).entries()) {
    const { width: w, height: h } = dimensions(region, 32);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    if (index > 0) {
      ctx.fillStyle = wallColour(source);
      ctx.fillRect(0, 0, w, h);
    }
    // drawImage clips out-of-bounds source rectangles proportionally.
    ctx.drawImage(source, region.x, region.y, region.width, region.height, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    const matte = await infer(data, w, h, fileName);
    const part = resizeMatte(matte, w, h, width, height, {
      x: (crop.x - region.x) / region.width, y: (crop.y - region.y) / region.height,
      width: crop.width / region.width, height: crop.height / region.height,
    });
    for (let i = 0; i < alpha.length; i++) alpha[i] = Math.max(alpha[i], part[i]);
  }
  if (alpha.reduce((sum, a) => sum + a, 0) < alpha.length * 255 * 0.05) {
    throw new ProcessingError('NO_PERSON_FOUND', 'Insufficient foreground', { fileName });
  }
  return { alpha, width, height, crop };
}

async function infer(data: Uint8ClampedArray, w: number, h: number, fileName: string) {
  let fatal = false;
  const unavailable = () => new ProcessingError('DETECTOR_UNAVAILABLE', 'Detector load failed', { fileName });
  try {
    const current = worker ??= new Worker(new URL('./personWorker.ts', import.meta.url), { type: 'module' });
    return await new Promise<Uint8ClampedArray>((resolve, reject) => {
      current.onerror = () => reject(unavailable());
      current.onmessage = ({ data: reply }: MessageEvent<DetectorReply>) => {
        if ('alpha' in reply) return resolve(reply.alpha);
        fatal = reply.fatal;
        reject(reply.unavailable ? unavailable() : new Error(reply.error));
      };
      current.postMessage({ data, w, h }, [data.buffer]);
    });
  } catch (error) {
    const failure = worker ? toProcessingError(error, 'UNKNOWN', fileName) : unavailable();
    if (fatal || failure.code === 'DETECTOR_UNAVAILABLE' || failure.code === 'OUT_OF_MEMORY') {
      worker?.terminate();
      worker = undefined;
    }
    throw failure;
  }
}

export function findPerson(source: HTMLCanvasElement, crop: CropRect, fileName: string): Promise<PersonMask> {
  const result = queue.then(() => detect(source, { ...crop }, fileName));
  queue = result.then(() => undefined, () => undefined);
  return result;
}
