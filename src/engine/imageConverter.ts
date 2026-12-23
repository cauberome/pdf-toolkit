import { ProcessingError, toProcessingError } from './errors';
import { decodeHeicPhoto } from './heicClient';
import type { ImageFileFormat, ImageInputFormat } from './types';
import { assertValidImageBytes, readFileAsUint8Array } from './validation';

const LOSSY_QUALITY = 0.92;

function createCanvas(width: number, height: number, fileName: string) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new ProcessingError('IMAGE_DECODE_FAILED', 'canvas 2D context unavailable', { fileName });
  }
  return { canvas, ctx };
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('image failed to load'));
    };
    image.src = url;
  });
}

/** Draws an image as a person would see it: upright, in sRGB. */
export async function imageToCanvas(
  file: File,
  bytes: Uint8Array,
  format: ImageInputFormat,
): Promise<HTMLCanvasElement> {
  try {
    if (format === 'heic') {
      const { width, height, data } = await decodeHeicPhoto(bytes, file.name);
      const { canvas, ctx } = createCanvas(width, height, file.name);
      ctx.putImageData(new ImageData(data, width, height), 0, 0);
      return canvas;
    }
    const image = await loadImage(file);
    const { canvas, ctx } = createCanvas(
      image.naturalWidth || image.width,
      image.naturalHeight || image.height,
      file.name,
    );
    ctx.drawImage(image, 0, 0);
    return canvas;
  } catch (err) {
    throw toProcessingError(err, 'IMAGE_DECODE_FAILED', file.name);
  }
}

/** Encodes a canvas and releases its memory; the canvas is blank afterwards. */
export async function encodeCanvas(
  canvas: HTMLCanvasElement,
  format: ImageFileFormat,
  fileName: string,
  quality = LOSSY_QUALITY,
): Promise<Blob> {
  const type = `image/${format}`;
  if (format === 'jpeg') {
    // JPEG has no transparency, and encoders turn it black.
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, type, quality),
  );
  canvas.width = 0;
  canvas.height = 0;

  if (!blob) {
    throw new ProcessingError('OUT_OF_MEMORY', 'canvas produced no image', { fileName });
  }
  if (blob.type !== type) {
    // Browsers fall back to PNG in silence when they cannot write a format.
    throw new ProcessingError('UNKNOWN', `browser cannot write ${type}`, { fileName });
  }
  return blob;
}

/** Safari reads WebP but does not write it. */
export function canWriteWebp(): boolean {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  return Boolean(canvas.toDataURL('image/webp')?.startsWith('data:image/webp'));
}

/**
 * Converts one image. A file already in the target format is returned
 * untouched, since encoding it again could only lose quality.
 */
export async function convertImage(file: File, target: ImageFileFormat): Promise<Blob> {
  const bytes = await readFileAsUint8Array(file);
  const format = assertValidImageBytes(bytes, file.name);
  if (format === target) return new Blob([bytes], { type: `image/${target}` });
  return encodeCanvas(await imageToCanvas(file, bytes, format), target, file.name);
}
