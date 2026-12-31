/**
 * Low-level CRC-32, RFC 1950 Adler-32, pure TypeScript zlib stored-block encoding,
 * zlib stream verification, and host `zlib.deflateSync` self-test probing (`Uint8Array`,
 * then `Buffer`, then pure-TS stored-block fallback).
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

let cachedDiagnostics: PngEncoderDiagnostics | null = null;

/** Computes the IEEE 802.3 CRC-32 checksum used by PNG chunks. */
export function crc32(bytes: Uint8Array): number {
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

/** Reads an unsigned big-endian 32-bit integer at `offset`. */
export function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    (((bytes[offset] ?? 0) << 24) |
      ((bytes[offset + 1] ?? 0) << 16) |
      ((bytes[offset + 2] ?? 0) << 8) |
      (bytes[offset + 3] ?? 0)) >>>
    0
  );
}

/** Returns true when `bytes` is the 8-byte zlib encoding of an empty payload. */
export function isEmptyZlibStream(bytes: Uint8Array): boolean {
  if (bytes.length !== 8) return false;
  const trailer = readUint32BE(bytes, 4);
  return trailer === 1 && (bytes[2] === 0x03 || bytes[2] === 0x01);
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

/** Resolves effective compressor dependencies by combining optional overrides with host defaults. */
export function resolveCompressorDeps(overrides?: PngCompressorDeps): Required<PngCompressorDeps> {
  const defaults = defaultCompressorDeps();
  return {
    deflate: overrides?.deflate !== undefined ? overrides.deflate : defaults.deflate,
    inflate: overrides?.inflate !== undefined ? overrides.inflate : defaults.inflate,
    toBuffer: overrides?.toBuffer !== undefined ? overrides.toBuffer : defaults.toBuffer,
  };
}

/**
 * Runs the start-up PNG compressor self-test across `Uint8Array`, `Buffer`, and pure-TS stored
 * blocks, returning the chosen encoder mode and exact byte counts for each form.
 */
export function probePngEncoder(overrides?: PngCompressorDeps): PngEncoderDiagnostics {
  const { deflate, inflate, toBuffer } = resolveCompressorDeps(overrides);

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

/** Returns the cached start-up PNG encoder diagnostics (probing once lazily). */
export function getPngEncoderDiagnostics(): PngEncoderDiagnostics {
  if (cachedDiagnostics === null) {
    cachedDiagnostics = probePngEncoder();
  }
  return cachedDiagnostics;
}

/** Records a runtime fallback to stored-block encoding in cached diagnostics. */
export function recordCachedFallback(): void {
  if (cachedDiagnostics !== null) {
    cachedDiagnostics = {
      ...cachedDiagnostics,
      mode: 'stored',
      fallbackCount: cachedDiagnostics.fallbackCount + 1,
    };
  }
}

/** Formats a compact one-line status string for encoder diagnostics. */
export function formatPngEncoderSummary(diag: PngEncoderDiagnostics): string {
  const parts = diag.probes.map((p) => {
    const out = p.bytesOut === null ? 'err' : `${p.bytesOut}B`;
    return `${p.form} ${p.bytesIn}B->${out} (${p.detail})`;
  });
  const fallbackNote = diag.fallbackCount > 0 ? ` · runtime fallbacks: ${diag.fallbackCount}` : '';
  return `PNG encoder: ${diag.mode} · self-test ${parts.join(', ')}${fallbackNote}`;
}

/** Compresses `raw` and verifies its zlib header and Adler-32 trailer, falling back to stored blocks. */
export function compressVerified(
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
