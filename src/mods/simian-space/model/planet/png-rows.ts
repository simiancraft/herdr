import { crc32 } from '../body/zlib-codec.ts';

/** Stored deflate, one scanline per cooperative step. No compressor host calls. */
export function* encodePngRows(
  width: number,
  height: number,
  pixels: Uint8Array,
): Generator<void, Uint8Array> {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header[8] = 8;
  header[9] = 6;
  const chunks = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', new Uint8Array([120, 1])),
  ];
  let a = 1,
    b = 0;
  const stride = width * 4;
  for (let y = 0; y < height; y++) {
    const length = stride + 1;
    const block = new Uint8Array(length + 5);
    block[0] = y === height - 1 ? 1 : 0;
    const v = new DataView(block.buffer);
    v.setUint16(1, length, true);
    v.setUint16(3, 65535 - length, true);
    block.set(pixels.subarray(y * stride, (y + 1) * stride), 6);
    for (let i = 5; i < block.length; i++) {
      a += block[i] ?? 0;
      b += a;
    }
    a %= 65521;
    b %= 65521;
    chunks.push(chunk('IDAT', block));
    yield;
  }
  const checksum = new Uint8Array(4);
  new DataView(checksum.buffer).setUint32(0, ((b << 16) | a) >>> 0);
  chunks.push(chunk('IDAT', checksum), chunk('IEND', new Uint8Array()));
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
