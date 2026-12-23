import libheif from 'libheif-js/libheif-wasm/libheif-bundle.mjs';
import { displayP3ToSrgb, isDisplayP3 } from './heicColour';

export type DecodedImage = {
  width: number;
  height: number;
  /** RGBA, four bytes a pixel, in sRGB. */
  data: Uint8ClampedArray;
};

let library: ReturnType<typeof libheif> | undefined;

/**
 * Decodes the main picture of a HEIC file, upright and in sRGB.
 *
 * Slow and memory-hungry, so the app only runs it in a worker: see `heicClient`.
 */
export async function decodeHeic(bytes: Uint8Array): Promise<DecodedImage> {
  const p3 = isDisplayP3(bytes);
  library ??= libheif();
  const decoder = new library.HeifDecoder();
  const images = decoder.decode(bytes);
  const cleanup = () => {
    images.forEach((image) => image.free());
    if (decoder.decoder) library!.heif_context_free(decoder.decoder);
    decoder.decoder = null;
  };
  let target: DecodedImage;
  try {
    // A file can also hold thumbnails and the frames of a burst.
    const image = images.find((candidate) => candidate.is_primary()) ?? images[0];
    if (!image) throw new Error('no picture found in the HEIC file');

    const width = image.get_width();
    const height = image.get_height();
    target = { width, height, data: new Uint8ClampedArray(width * height * 4) };
    // libheif runs display in a detached async timer. A rejection there
    // bypasses its callback. Only one display runs in this dedicated worker.
    let onFailure: (event: PromiseRejectionEvent) => void;
    const result = await new Promise<typeof target | null>((resolve, reject) => {
      onFailure = (event) => {
        event.preventDefault();
        reject(event.reason);
      };
      globalThis.addEventListener?.('unhandledrejection', onFailure);
      image.display(target, resolve);
    }).finally(() => globalThis.removeEventListener?.('unhandledrejection', onFailure));
    if (!result) throw new Error('the HEIC picture could not be decoded');

    if (p3) displayP3ToSrgb(target.data);
  } catch (error) {
    try {
      cleanup();
    } catch {
      // Cleanup can trap again after a WASM abort. Preserve the first failure.
    }
    throw error;
  }
  cleanup();
  return target;
}
