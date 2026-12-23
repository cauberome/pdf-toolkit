// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
let decodeHeicPhoto: typeof import('../engine/heicClient').decodeHeicPhoto;
import { isDisplayP3 } from '../engine/heicColour';
import { readFileAsUint8Array } from '../engine/validation';
import { createDisplayP3HeicBytes } from './heicFixtures';

const { display, free } = vi.hoisted(() => ({ display: vi.fn(), free: vi.fn() }));
vi.mock('libheif-js/libheif-wasm/libheif-bundle.mjs', () => ({
  default: () => ({
    HeifDecoder: class {
      decode() {
        return [{ is_primary: () => true, get_width: () => 1, get_height: () => 1, display, free }];
      }
    },
  }),
}));

const events = new EventTarget();
const started = vi.fn();
beforeEach(async () => {
  vi.resetModules();
  display.mockClear();
  ({ decodeHeicPhoto } = await import('../engine/heicClient'));

  started.mockClear();
  display.mockImplementation((target, done) => done(target));
  vi.stubGlobal('addEventListener', events.addEventListener.bind(events));
  vi.stubGlobal('removeEventListener', events.removeEventListener.bind(events));
  vi.stubGlobal('self', {});
  await import('../engine/heicWorker');
  vi.stubGlobal('Worker', class {
    onmessage!: (event: MessageEvent) => void;
    constructor() { started(); }
    terminate() {}
    postMessage(data: Uint8Array) {
      self.postMessage = (reply: unknown) => this.onmessage(new MessageEvent('message', { data: reply }));
      self.onmessage?.(new MessageEvent('message', { data }));
    }
  });
});
afterEach(() => { vi.unstubAllGlobals(); });


it.each([
  ['Aborted(). Build with -sASSERTIONS for more info.', 'OUT_OF_MEMORY'],
  ['memory access out of bounds', 'IMAGE_DECODE_FAILED'],
])('replaces the worker after %s even when cleanup fails', async (message, code) => {
  free.mockImplementationOnce(() => { throw new Error('cleanup failed'); });
  display.mockImplementationOnce(() => {
    setTimeout(() => events.dispatchEvent(Object.assign(new Event('unhandledrejection'), {
      reason: new WebAssembly.RuntimeError(message),
    })), 0);
  });
  const failed = decodeHeicPhoto(new Uint8Array(), 'large.heic');
  const next = decodeHeicPhoto(new Uint8Array(), 'next.heic');
  await expect(failed).rejects.toMatchObject({ code, message, fileName: 'large.heic' });
  await expect(next).resolves.toMatchObject({ width: 1 });
  expect(started).toHaveBeenCalledTimes(2);
});

it('reuses the loaded decoder after a damaged photo', async () => {
  display.mockImplementationOnce((_, done) => done(null));
  await expect(decodeHeicPhoto(new Uint8Array(), 'bad.heic')).rejects.toMatchObject({ code: 'IMAGE_DECODE_FAILED' });
  await expect(decodeHeicPhoto(new Uint8Array(), 'good.heic')).resolves.toMatchObject({ width: 1 });
  expect(started).toHaveBeenCalledTimes(1);
});

it.each([16, 18])('names the refused HDR file for transfer %i', async (transfer) => {
  const { toUserMessage } = await import('../engine/errors');
  const bytes = createDisplayP3HeicBytes();
  const index = Buffer.from(bytes).indexOf('nclx');
  new DataView(bytes.buffer).setUint16(index + 6, transfer);
  await expect(decodeHeicPhoto(bytes, 'sun.heic').catch(toUserMessage)).resolves.toMatch(/sun.heic.*HDR/);
  expect(display).not.toHaveBeenCalled();
});

it('skips a misleading colour code in mdat and reads the following metadata', () => {
  const payload = Buffer.from('colrnclx0000');
  const header = Buffer.alloc(8);
  header.writeUInt32BE(8 + payload.length);
  header.write('mdat', 4);
  expect(isDisplayP3(Buffer.concat([header, payload, createDisplayP3HeicBytes()]))).toBe(true);
});

it('names a queued file that disappeared', async () => {
  const file = new File(['photo'], 'missing.jpg');
  vi.spyOn(file, 'arrayBuffer').mockRejectedValue(new Error('gone'));
  await expect(readFileAsUint8Array(file)).rejects.toMatchObject({
    code: 'FILE_READ_FAILED', fileName: file.name,
  });
});
