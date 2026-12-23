import { decodeHeic, DecodedImage } from './heicDecoder';

import { toProcessingError, type ProcessingErrorCode } from './errors';

export type HeicReply =
  | { image: DecodedImage }
  | { error: string; code: ProcessingErrorCode; fatal: boolean };

const reply = (message: HeicReply, transfer: Transferable[] = []) =>
  self.postMessage(message, { transfer });

self.onmessage = async ({ data }: MessageEvent<Uint8Array>) => {
  try {
    const image = await decodeHeic(data);
    reply({ image }, [image.data.buffer]);
  } catch (error) {
    const failure = toProcessingError(error, 'IMAGE_DECODE_FAILED');
    reply({
      error: failure.message,
      code: failure.code,
      fatal: error instanceof WebAssembly.RuntimeError,
    });
  }
};
