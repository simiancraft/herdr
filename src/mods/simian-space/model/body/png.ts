/**
 * Verified RGBA PNG encoder with host `zlib.deflateSync` probing (`Uint8Array`, then `Buffer`)
 * and a pure TypeScript RFC 1950 zlib stored-block fallback (no compression, Adler-32).
 *
 * Every encoded PNG is checked against its expected Adler-32 trailer so a broken host compressor
 * (for example one that returns the 8-byte empty zlib stream) can never silently emit blank art.
 */

// biome-ignore lint/style/useNodejsImportProtocol: Herdr provides bare 'buffer' rather than 'node:buffer'.
import { Buffer } from 'buffer';
// biome-ignore lint/style/useNodejsImportProtocol: Herdr provides bare 'zlib' rather than 'node:zlib'.
import { deflateSync, inflateSync } from 'zlib';

type PngEncoderMode = 'host deflate' | 'host deflate via Buffer' | 'stored';

interface PngEncoderProbeEntry {
  readonly form: 'Uint8Array' | 'Buffer' | 'stored';
  readonly bytesIn: number;
  readonly bytesOut: number | null;
  readonly verified: boolean;
  readonly detail: string;
}

export interface PngEncoderDiagnostics {
  readonly mode: PngEncoderMode;
  readonly probes: readonly PngEncoderProbeEntry[];
  readonly fallbackCount: number;
}

export interface PngCompressorDeps {
  readonly deflate?: ((data: Uint8Array) => Uint8Array) | null;
  readonly inflate?: ((data: Uint8Array) => Uint8Array) | null;
  readonly toBuffer?: ((data: Uint8Array) => Uint8Array | null) | null;
}

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const MAX_STORED_BLOCK_LEN = 65535;
const ADLER_MOD = 65521;
const ADLER_NMAX = 5552;

/** Deterministic 64-byte self-test vector with varied non-zero values and non-trivial Adler-32. */
const SELF_TEST_VECTOR = (() => {
  const bytes = new Uint8Array(64);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = (i * 37 + 13) & 0xff;
  }
  return bytes;
})();

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    const byte = bytes[i] ?? 0;
    const entry = CRC_TABLE[(c ^ byte) & 0xff] ?? 0;
    c = (c >>> 8) ^ entry;
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** Computes the RFC 1950 Adler-32 checksum for `bytes`. */
export function adler32(bytes: Uint8Array): number {
  let s1 = 1;
  let s2 = 0;
  let i = 0;
  const len = bytes.length;
  while (i < len) {
    const end = Math.min(i + ADLER_NMAX, len);
    while (i < end) {
      s1 += bytes[i] ?? 0;
      s2 += s1;
      i += 1;
    }
    s1 %= ADLER_MOD;
    s2 %= ADLER_MOD;
  }
  return ((s2 << 16) | s1) >>> 0;
}

/**
 * Pure TypeScript RFC 1950 zlib stream writer using uncompressed DEFLATE stored blocks (BTYPE=00)
 * plus a big-endian Adler-32 trailer. Works identically on every JS engine without host `zlib`.
 */
export function encodeZlibStored(raw: Uint8Array): Uint8Array {
  const blockCount = Math.max(1, Math.ceil(raw.length / MAX_STORED_BLOCK_LEN));
  const out = new Uint8Array(2 + blockCount * 5 + raw.length + 4);

  // RFC 1950 header: CM=8 (deflate), CINFO=7 (32K window), FCHECK=1 so (0x78*256 + 0x01) % 31 === 0.
  out[0] = 0x78;
  out[1] = 0x01;

  let outPos = 2;
  let inPos = 0;
  for (let b = 0; b < blockCount; b += 1) {
    const remaining = raw.length - inPos;
    const len = Math.min(MAX_STORED_BLOCK_LEN, remaining);
    const isFinal = b === blockCount - 1 ? 1 : 0;
    const nlen = ~len & 0xffff;

    out[outPos] = isFinal;
    out[outPos + 1] = len & 0xff;
    out[outPos + 2] = (len >>> 8) & 0xff;
    out[outPos + 3] = nlen & 0xff;
    out[outPos + 4] = (nlen >>> 8) & 0xff;
    outPos += 5;

    if (len > 0) {
      out.set(raw.subarray(inPos, inPos + len), outPos);
      outPos += len;
      inPos += len;
    }
  }

  const checksum = adler32(raw);
  out[outPos] = (checksum >>> 24) & 0xff;
  out[outPos + 1] = (checksum >>> 16) & 0xff;
  out[outPos + 2] = (checksum >>> 8) & 0xff;
  out[outPos + 3] = checksum & 0xff;
  return out;
}

function asUint8Array(value: unknown): Uint8Array | null {
  if (value instanceof Uint8Array) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  return null;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function isEmptyZlibStream(bytes: Uint8Array): boolean {
  if (bytes.length !== 8) return false;
  const trailer = readUint32BE(bytes, 4);
  return trailer === 1 && (bytes[2] === 0x03 || bytes[2] === 0x01);
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    (((bytes[offset] ?? 0) << 24) |
      ((bytes[offset + 1] ?? 0) << 16) |
      ((bytes[offset + 2] ?? 0) << 8) |
      (bytes[offset + 3] ?? 0)) >>>
    0
  );
}

function verifyZlibHeaderAndAdler(
  compressed: Uint8Array,
  expectedAdler: number,
  rawLength: number,
): string | null {
  if (compressed.length < 6) return 'stream too short';
  const cmf = compressed[0] ?? 0;
  const flg = compressed[1] ?? 0;
  if ((cmf & 0x0f) !== 8) return 'invalid zlib method';
  if ((cmf * 256 + flg) % 31 !== 0) return 'bad zlib header check';
  if (rawLength > 0 && isEmptyZlibStream(compressed)) return 'empty zlib stream';
  const actualAdler = readUint32BE(compressed, compressed.length - 4);
  if (actualAdler !== expectedAdler) return 'adler32 mismatch';
  return null;
}

function defaultToBuffer(data: Uint8Array): Uint8Array | null {
  try {
    if (typeof Buffer?.from === 'function') {
      return Buffer.from(data);
    }
  } catch {
    return null;
  }
  return null;
}

function defaultCompressorDeps(): Required<PngCompressorDeps> {
  return {
    deflate: typeof deflateSync === 'function' ? (data) => deflateSync(data) : null,
    inflate: typeof inflateSync === 'function' ? (data) => inflateSync(data) : null,
    toBuffer: defaultToBuffer,
  };
}

function tryInflateMatch(
  compressed: Uint8Array,
  expected: Uint8Array,
  inflate: ((data: Uint8Array) => Uint8Array) | null,
  toBuffer: ((data: Uint8Array) => Uint8Array | null) | null,
  preferBuffer: boolean,
): 'ok' | 'unavailable' | 'mismatch' {
  if (inflate === null) return 'unavailable';
  const attempts: Uint8Array[] = [];
  if (preferBuffer && toBuffer !== null) {
    const buf = toBuffer(compressed);
    if (buf !== null) attempts.push(buf);
  }
  attempts.push(compressed);
  if (!preferBuffer && toBuffer !== null) {
    const buf = toBuffer(compressed);
    if (buf !== null) attempts.push(buf);
  }

  let ranAny = false;
  for (const input of attempts) {
    try {
      ranAny = true;
      const out = asUint8Array(inflate(input));
      if (out !== null && bytesEqual(out, expected)) {
        return 'ok';
      }
    } catch {
      // Try next argument form.
    }
  }
  return ranAny ? 'mismatch' : 'unavailable';
}

function probeHostForm(
  form: 'Uint8Array' | 'Buffer',
  raw: Uint8Array,
  expectedAdler: number,
  deflate: ((data: Uint8Array) => Uint8Array) | null,
  inflate: ((data: Uint8Array) => Uint8Array) | null,
  toBuffer: ((data: Uint8Array) => Uint8Array | null) | null,
  hostInflateReliable: boolean,
): PngEncoderProbeEntry {
  if (deflate === null) {
    return {
      form,
      bytesIn: raw.length,
      bytesOut: null,
      verified: false,
      detail: 'deflate unavailable',
    };
  }
  let input: Uint8Array = raw;
  if (form === 'Buffer') {
    const converted = toBuffer !== null ? toBuffer(raw) : null;
    if (converted === null) {
      return {
        form,
        bytesIn: raw.length,
        bytesOut: null,
        verified: false,
        detail: 'Buffer unavailable',
      };
    }
    input = converted;
  }

  let out: Uint8Array | null = null;
  try {
    out = asUint8Array(deflate(input));
  } catch (err) {
    return {
      form,
      bytesIn: raw.length,
      bytesOut: null,
      verified: false,
      detail: `threw: ${String(err).slice(0, 48)}`,
    };
  }

  if (out === null) {
    return {
      form,
      bytesIn: raw.length,
      bytesOut: null,
      verified: false,
      detail: 'non-binary return',
    };
  }

  const headerErr = verifyZlibHeaderAndAdler(out, expectedAdler, raw.length);
  if (headerErr !== null) {
    return {
      form,
      bytesIn: raw.length,
      bytesOut: out.length,
      verified: false,
      detail: headerErr,
    };
  }

  if (hostInflateReliable) {
    const inflated = tryInflateMatch(out, raw, inflate, toBuffer, form === 'Buffer');
    if (inflated !== 'ok') {
      return {
        form,
        bytesIn: raw.length,
        bytesOut: out.length,
        verified: false,
        detail: 'inflate mismatch',
      };
    }
  }

  return {
    form,
    bytesIn: raw.length,
    bytesOut: out.length,
    verified: true,
    detail: hostInflateReliable ? 'ok' : 'ok (adler32)',
  };
}

/**
 * Runs the start-up PNG compressor self-test across `Uint8Array`, `Buffer`, and pure-TS stored
 * blocks, returning the chosen encoder mode and exact byte counts for each form.
 */
export function probePngEncoder(overrides?: PngCompressorDeps): PngEncoderDiagnostics {
  const defaults = defaultCompressorDeps();
  const deflate = overrides?.deflate !== undefined ? overrides.deflate : defaults.deflate;
  const inflate = overrides?.inflate !== undefined ? overrides.inflate : defaults.inflate;
  const toBuffer = overrides?.toBuffer !== undefined ? overrides.toBuffer : defaults.toBuffer;

  const expectedAdler = adler32(SELF_TEST_VECTOR);
  const storedOut = encodeZlibStored(SELF_TEST_VECTOR);
  const storedHeaderErr = verifyZlibHeaderAndAdler(
    storedOut,
    expectedAdler,
    SELF_TEST_VECTOR.length,
  );
  const storedInflate = tryInflateMatch(storedOut, SELF_TEST_VECTOR, inflate, toBuffer, false);
  const hostInflateReliable = storedInflate === 'ok';

  const uint8Probe = probeHostForm(
    'Uint8Array',
    SELF_TEST_VECTOR,
    expectedAdler,
    deflate,
    inflate,
    toBuffer,
    hostInflateReliable,
  );
  const bufferProbe = probeHostForm(
    'Buffer',
    SELF_TEST_VECTOR,
    expectedAdler,
    deflate,
    inflate,
    toBuffer,
    hostInflateReliable,
  );
  const storedProbe: PngEncoderProbeEntry = {
    form: 'stored',
    bytesIn: SELF_TEST_VECTOR.length,
    bytesOut: storedOut.length,
    verified: storedHeaderErr === null,
    detail: storedHeaderErr ?? (hostInflateReliable ? 'ok' : 'ok (no host inflate)'),
  };

  const mode: PngEncoderMode = uint8Probe.verified
    ? 'host deflate'
    : bufferProbe.verified
      ? 'host deflate via Buffer'
      : 'stored';

  return {
    mode,
    probes: [uint8Probe, bufferProbe, storedProbe],
    fallbackCount: 0,
  };
}

let cachedDiagnostics: PngEncoderDiagnostics | null = null;

/** Returns the cached start-up PNG encoder diagnostics (probing once lazily). */
export function getPngEncoderDiagnostics(): PngEncoderDiagnostics {
  if (cachedDiagnostics === null) {
    cachedDiagnostics = probePngEncoder();
  }
  return cachedDiagnostics;
}

/** Formats a compact one-line status string for the Debug screen. */
export function formatPngEncoderSummary(diag: PngEncoderDiagnostics): string {
  const parts = diag.probes.map((p) => {
    const out = p.bytesOut === null ? 'err' : `${p.bytesOut}B`;
    return `${p.form} ${p.bytesIn}B->${out} (${p.detail})`;
  });
  const fallbackNote = diag.fallbackCount > 0 ? ` · runtime fallbacks: ${diag.fallbackCount}` : '';
  return `PNG encoder: ${diag.mode} · self-test ${parts.join(', ')}${fallbackNote}`;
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

function compressVerified(
  raw: Uint8Array,
  diag: PngEncoderDiagnostics,
  deps: Required<PngCompressorDeps>,
  recordRuntimeFallback: () => void,
): Uint8Array {
  const expectedAdler = adler32(raw);

  if (diag.mode === 'host deflate' && deps.deflate !== null) {
    try {
      const out = asUint8Array(deps.deflate(raw));
      if (out !== null && verifyZlibHeaderAndAdler(out, expectedAdler, raw.length) === null) {
        return out;
      }
    } catch {
      // Fall through to Buffer or stored fallback.
    }
    recordRuntimeFallback();
  }

  if (
    (diag.mode === 'host deflate via Buffer' || diag.mode === 'host deflate') &&
    deps.deflate !== null &&
    deps.toBuffer !== null
  ) {
    try {
      const buf = deps.toBuffer(raw);
      if (buf !== null) {
        const out = asUint8Array(deps.deflate(buf));
        if (out !== null && verifyZlibHeaderAndAdler(out, expectedAdler, raw.length) === null) {
          return out;
        }
      }
    } catch {
      // Fall through to stored fallback.
    }
    if (diag.mode === 'host deflate via Buffer') {
      recordRuntimeFallback();
    }
  }

  return encodeZlibStored(raw);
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

  const defaults = defaultCompressorDeps();
  const deps: Required<PngCompressorDeps> = {
    deflate: overrides?.deflate !== undefined ? overrides.deflate : defaults.deflate,
    inflate: overrides?.inflate !== undefined ? overrides.inflate : defaults.inflate,
    toBuffer: overrides?.toBuffer !== undefined ? overrides.toBuffer : defaults.toBuffer,
  };
  const diag = overrides !== undefined ? probePngEncoder(overrides) : getPngEncoderDiagnostics();

  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  const useSubFilter = diag.mode !== 'stored';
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

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idatBytes = compressVerified(raw, diag, deps, () => {
    if (overrides === undefined && cachedDiagnostics !== null) {
      cachedDiagnostics = {
        ...cachedDiagnostics,
        mode: 'stored',
        fallbackCount: cachedDiagnostics.fallbackCount + 1,
      };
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
