import {
  compressVerified,
  crc32,
  getPngEncoderDiagnostics,
  recordCachedFallback,
  resolveCompressorDeps,
} from '../body/zlib-codec.ts';

/** Asks the caller to end its slice here. */
export type Rest = 'rest';

/**
 * One scanline per cooperative step. Compressing is one host call that cannot be divided, so it
 * asks for a slice of its own. The host keeps every named file in memory while it draws.
 */
export function* encodePngRows(
  width: number,
  height: number,
  pixels: Uint8Array,
): Generator<Rest | undefined, Uint8Array> {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header[8] = 8;
  header[9] = 6;
  const stride = width * 4;
  // Every row starts with its filter: 0, none.
  const raw = new Uint8Array((stride + 1) * height);
  let a = 1,
    b = 0;
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const end = start + stride + 1;
    raw.set(pixels.subarray(y * stride, (y + 1) * stride), start + 1);
    for (let i = start; i < end; i++) {
      a += raw[i] ?? 0;
      b += a;
    }
    a %= 65521;
    b %= 65521;
    yield;
  }
  yield 'rest';
  const data = compressVerified(
    raw,
    getPngEncoderDiagnostics(),
    resolveCompressorDeps(),
    recordCachedFallback,
    ((b << 16) | a) >>> 0,
  );
  yield 'rest';
  const chunks = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', data),
    chunk('IEND', new Uint8Array()),
  ];
  const output = new Uint8Array(chunks.reduce((sum, bytes) => sum + bytes.length, 0));
  let offset = 0;
  for (const bytes of chunks) {
    output.set(bytes, offset);
    offset += bytes.length;
  }
  return output;
}

function chunk(type: string, data: Uint8Array) {
  const bytes = new Uint8Array(data.length + 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) bytes[i + 4] = type.charCodeAt(i);
  bytes.set(data, 8);
  view.setUint32(data.length + 8, crc32(bytes.subarray(4, data.length + 8)));
  return bytes;
}
