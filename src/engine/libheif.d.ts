/** The part of `libheif-js` this project uses; the package ships no such types. */
declare module 'libheif-js/libheif-wasm/libheif-bundle.mjs' {
  type Pixels = { data: Uint8ClampedArray; width: number; height: number };

  interface HeifImage {
    get_width(): number;
    get_height(): number;
    is_primary(): boolean;
    display(target: Pixels, done: (result: Pixels | null) => void): void;
    free(): void;
  }

  interface HeifDecoder {
    /** The native context, which only `heif_context_free` releases. */
    decoder: unknown;
    decode(bytes: Uint8Array): HeifImage[];
  }

  interface LibHeif {
    HeifDecoder: new () => HeifDecoder;
    heif_context_free(context: unknown): void;
  }

  export default function libheif(): LibHeif;
}
