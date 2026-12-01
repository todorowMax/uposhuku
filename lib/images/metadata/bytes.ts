// lib/images/metadata/bytes.ts
//
// Читання й складання байтів для розбору JPEG, PNG і WebP.

export const asciiAt = (bytes: Uint8Array, start: number, length: number) => String.fromCharCode(...bytes.subarray(start, start + length));
export const asciiBytes = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));

export const concatBytes = (parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    result.set(part, at);
    at += part.length;
  }
  return result;
};

export const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

export const uint16be = (value: number) => Uint8Array.of(value >> 8, value);
export const uint32be = (value: number) => Uint8Array.of(value >>> 24, value >>> 16, value >>> 8, value);
export const uint32le = (value: number) => Uint8Array.of(value, value >>> 8, value >>> 16, value >>> 24);
