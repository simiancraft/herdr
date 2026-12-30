/**
 * Verified RGBA PNG chunk framing, encoding, and structural byte validation.
 * Compression, Adler-32/CRC-32 checksums, and host deflate probing live in `zlib-codec.ts`.
 */

import {
  compressVerified,
  crc32,
  getPngEncoderDiagnostics,
  isEmptyZlibStream,
  type PngCompressorDeps,
  probePngEncoder,
  readUint32BE,
  recordCachedFallback,
  resolveCompressorDeps,
} from './zlib-codec.ts';

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

/** Encodes a packed RGBA pixel buffer (`width * height * 4` bytes) into a verified PNG byte array. */
export function encodeRgbaPng(
  width: number,
  height: number,
  rgba: Uint8Array,
  overrides?: PngCompressorDeps,
): Uint8Array {
  if (width <= 0 || height <= 0 || rgba.length !== width * height * 4) {
    throw new Error(`Invalid RGBA buffer for ${width}x${height} PNG (got ${rgba.length} bytes)`);
  }

  const deps = resolveCompressorDeps(overrides);
  const diag = overrides !== undefined ? probePngEncoder(overrides) : getPngEncoderDiagnostics();
  const raw = encodeScanlines(width, height, rgba, diag.mode !== 'stored');
  const ihdr = buildIhdrData(width, height);
  const idatBytes = compressVerified(raw, diag, deps, () => {
    if (overrides === undefined) {
      recordCachedFallback();
    }
  });

  const ihdrChunk = makeChunk('IHDR', ihdr);
  const idatChunk = makeChunk('IDAT', idatBytes);
  const iendChunk = makeChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(
    PNG_SIGNATURE.length + ihdrChunk.length + idatChunk.length + iendChunk.length,
  );
  let offset = 0;
  for (const part of [PNG_SIGNATURE, ihdrChunk, idatChunk, iendChunk]) {
    out.set(part, offset);
    offset += part.length;
  }

  const check = verifyPngBytes(out, width, height);
  if (!check.ok) {
    throw new Error(`Encoded PNG failed verification: ${check.reason ?? 'unknown error'}`);
  }
  return out;
}

/** Validates PNG signature, IHDR dimensions, non-empty verified IDAT, and IEND. */
export function verifyPngBytes(
  png: Uint8Array,
  expectedWidth: number,
  expectedHeight: number,
): { readonly ok: boolean; readonly reason: string | null } {
  if (png.length < 57) {
    return { ok: false, reason: `PNG too small (${png.length} bytes)` };
  }
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (png[i] !== PNG_SIGNATURE[i]) {
      return { ok: false, reason: 'invalid PNG signature' };
    }
  }

  let offset = 8;
  let sawIhdr = false;
  let idatBytes = 0;
  let firstIdatChunk: Uint8Array | null = null;
  let sawIend = false;

  while (offset + 12 <= png.length) {
    const length = readUint32BE(png, offset);
    const end = offset + 12 + length;
    if (end > png.length) {
      return { ok: false, reason: 'truncated PNG chunk' };
    }
    const type = String.fromCharCode(
      png[offset + 4] ?? 0,
      png[offset + 5] ?? 0,
      png[offset + 6] ?? 0,
      png[offset + 7] ?? 0,
    );
    const data = png.subarray(offset + 8, offset + 8 + length);

    if (type === 'IHDR') {
      if (length !== 13) return { ok: false, reason: 'invalid IHDR length' };
      const w = readUint32BE(data, 0);
      const h = readUint32BE(data, 4);
      if (w !== expectedWidth || h !== expectedHeight) {
        return {
          ok: false,
          reason: `IHDR ${w}x${h} does not match ${expectedWidth}x${expectedHeight}`,
        };
      }
      sawIhdr = true;
    } else if (type === 'IDAT') {
      idatBytes += length;
      if (firstIdatChunk === null) firstIdatChunk = data;
    } else if (type === 'IEND') {
      sawIend = true;
      break;
    }
    offset = end;
  }

  if (!sawIhdr) return { ok: false, reason: 'missing IHDR' };
  if (!sawIend) return { ok: false, reason: 'missing IEND' };
  if (idatBytes <= 8 && firstIdatChunk !== null && isEmptyZlibStream(firstIdatChunk)) {
    return { ok: false, reason: 'IDAT contains empty zlib stream' };
  }
  if (idatBytes < 10) {
    return { ok: false, reason: `IDAT payload too small (${idatBytes} bytes)` };
  }
  return { ok: true, reason: null };
}

function encodeScanlines(
  width: number,
  height: number,
  rgba: Uint8Array,
  useSubFilter: boolean,
): Uint8Array {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const dstRow = y * (stride + 1);
    const srcRow = y * stride;
    if (useSubFilter) {
      raw[dstRow] = 1;
      for (let i = 0; i < stride; i += 1) {
        const cur = rgba[srcRow + i] ?? 0;
        const left = i >= 4 ? (rgba[srcRow + i - 4] ?? 0) : 0;
        raw[dstRow + 1 + i] = (cur - left) & 0xff;
      }
    } else {
      raw[dstRow] = 0;
      raw.set(rgba.subarray(srcRow, srcRow + stride), dstRow + 1);
    }
  }
  return raw;
}

function buildIhdrData(width: number, height: number): Uint8Array {
  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return ihdr;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i += 1) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return chunk;
}
