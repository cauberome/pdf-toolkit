import * as ort from 'onnxruntime-web/wasm';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import model from '/models/modnet.onnx?url';

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href };
let session: ort.InferenceSession | undefined;

export type DetectorReply =
  | { alpha: Uint8ClampedArray }
  | { error: string; fatal: boolean; unavailable: boolean };

type Input = { data: Uint8ClampedArray; w: number; h: number };

self.onmessage = async ({ data: { data, w, h } }: MessageEvent<Input>) => {
  try {
    session ??= await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
    const pixels = w * h;
    const rgb = new Float32Array(3 * pixels);
    for (let c = 0; c < 3; c++) {
      for (let i = 0; i < pixels; i++) rgb[c * pixels + i] = data[i * 4 + c] / 127.5 - 1;
    }
    const input = new ort.Tensor('float32', rgb, [1, 3, h, w]);
    const outputs = await session.run({ [session.inputNames[0]]: input });
    const matte = outputs[session.outputNames[0]].data as Float32Array;
    const alpha = Uint8ClampedArray.from(matte, value => value * 255);
    self.postMessage({ alpha }, { transfer: [alpha.buffer] });
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : String(error),
      fatal: error instanceof WebAssembly.RuntimeError,
      unavailable: !session,
    } satisfies DetectorReply);
  }
};
