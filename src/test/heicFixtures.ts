/**
 * Real HEIC files, 160 x 80, made with macOS `sips` from a picture whose four
 * quarters are red, green, blue, and yellow in reading order. No browser or
 * Node API can write HEIC, so these are stored rather than generated.
 */

function decode(base64: string): Uint8Array {
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

/** Upright, sRGB. */
export function createHeicBytes(): Uint8Array {
  return decode(
    'AAAAJGZ0eXBoZWljAAAAAG1pZjFNaVBybWlhZk1pSEJoZWljAAABg21ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAHBpY3QAAAAA' +
    'AAAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAAADnBpdG0AAAAAAAEAAAAjaWluZgAAAAAA' +
    'AQAAABVpbmZlAgAAAAABAABodmMxAAAAAONpcHJwAAAAwmlwY28AAAATY29scm5jbHgAAgACAAaAAAAADGNsbGkAywBAAAAA' +
    'FGlzcGUAAAAAAAAAoAAAAFAAAAAJaXJvdAAAAAAQcGl4aQAAAAADCAgIAAAAbmh2Y0MBA3AAAACwAAAAAAAe8AD8/fj4AAAL' +
    'A6AAAQAXQAEMAf//A3AAAAMAsAAAAwAAAwAecCShAAEAIEIBAQNwAAADALAAAAMAAAMAHqAUIFFiHuRZVNwICBgCogABAAlE' +
    'AcBhcshAUyQAAAAZaXBtYQAAAAAAAAABAAEGgQIDBYaEAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAAbcAAABgAAAAAW1kYXQA' +
    'AAAAAAAAcAAAAFwoAa+zQ1RGgXz//drP//bl+y/QCk+mmYs23D2zl/6xQ/2Qdb3qvPRiFH9/o6f/3j5HUTF+Aof39Oo74BiX' +
    'VLREahQ3xf/To7y/8bJxyQOSZGhRgjQttaEktAAIqA==',
  );
}

/** Stored sideways with a rotation, as phones do: 80 x 160 when shown. */
export function createTurnedHeicBytes(): Uint8Array {
  return decode(
    'AAAAJGZ0eXBoZWljAAAAAG1pZjFNaVBybWlhZk1pSEJoZWljAAABwG1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAHBpY3QAAAAA' +
    'AAAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAAADnBpdG0AAAAAAAEAAAA4aWluZgAAAAAA' +
    'AgAAABVpbmZlAgAAAAABAABodmMxAAAAABVpbmZlAgAAAQACAABFeGlmAAAAABppcmVmAAAAAAAAAA5jZHNjAAIAAQABAAAA' +
    '42lwcnAAAADCaXBjbwAAABNjb2xybmNseAACAAIABoAAAAAMY2xsaQDLAEAAAAAUaXNwZQAAAAAAAACgAAAAUAAAAAlpcm90' +
    'AwAAABBwaXhpAAAAAAMICAgAAABuaHZjQwEDcAAAALAAAAAAAB7wAPz9+PgAAAsDoAABABdAAQwB//8DcAAAAwCwAAADAAAD' +
    'AB5wJKEAAQAgQgEBA3AAAAMAsAAAAwAAAwAeoBQgUWIe5FlU3AgIGAKiAAEACUQBwGFyyEBTJAAAABlpcG1hAAAAAAAAAAEA' +
    'AQaBAgMFhoQAAAAsaWxvYwAAAABEAAACAAEAAAABAAACGAAAAF8AAgAAAAEAAAH0AAAAJAAAAAFtZGF0AAAAAAAAAJMAAAAG' +
    'RXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAAAAABbKAGvs0NMRoF8//3az//25fsv0ApPppmLNtw9s5f+sUP9kgW9' +
    '6rz0YhR/f6On/94+R1ExfgKH9/TqO+AYl1S0RGoUN8X/06O8v/GzD8kDYDCPvDQttaEktAAIqA==',
  );
}

/** The upright picture with its colours declared as Display P3. */
export function createDisplayP3HeicBytes(): Uint8Array {
  const bytes = createHeicBytes();
  const marker = [...'nclx'].map((character) => character.charCodeAt(0));
  const at = bytes.findIndex((_, i) => marker.every((code, j) => bytes[i + j] === code));
  new DataView(bytes.buffer).setUint16(at + 4, 12); // SMPTE EG 432-1, "P3 D65"
  return bytes;
}
