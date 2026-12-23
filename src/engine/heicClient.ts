import type { DecodedImage } from './heicDecoder';
import type { HeicReply } from './heicWorker';
import { ProcessingError, toProcessingError } from './errors';

let worker: Worker | null = null;
let previous: Promise<unknown> = Promise.resolve();

function decode(bytes: Uint8Array, fileName: string): Promise<DecodedImage> {
  // Created on first use, so the decoder is only downloaded for a HEIC photo.
  const current = (worker ??= new Worker(new URL('./heicWorker.ts', import.meta.url), {
    type: 'module',
  }));

  let fatal = false;
  return new Promise<DecodedImage>((resolve, reject) => {
    current.onmessage = ({ data }: MessageEvent<HeicReply>) => {
      if ('image' in data) return resolve(data.image);
      fatal = data.fatal;
      reject(new ProcessingError(data.code, data.error, { fileName }));
    };
    // The worker reports its own failures, so this means it never started.
    current.onerror = () =>
      reject(new ProcessingError('DECODER_UNAVAILABLE', 'HEIC worker failed to load', { fileName }));
    current.postMessage(bytes);
  }).catch((error) => {
    // A WASM trap can leave the decoder unusable even without an OOM message.
    const failure = toProcessingError(error, 'IMAGE_DECODE_FAILED', fileName);
    if (fatal || failure.code === 'OUT_OF_MEMORY' || failure.code === 'DECODER_UNAVAILABLE') {
      current.terminate();
      worker = null;
    }
    throw failure;
  });
}

/** Decodes a HEIC photo off the main thread, one at a time to bound memory. */
export function decodeHeicPhoto(bytes: Uint8Array, fileName: string): Promise<DecodedImage> {
  const result = previous.then(() => decode(bytes, fileName));
  previous = result.catch(() => undefined);
  return result;
}
