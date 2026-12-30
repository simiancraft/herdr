/**
 * Unit tests for verified PNG encoding, RFC 1950 Adler-32, pure-TS stored-block fallback,
 * host `deflateSync` probing (`Uint8Array`, `Buffer`, `stored`), and blank-PNG rejection.
 */

import { describe, expect, test } from 'bun:test';
import { deflateSync, inflateSync } from 'node:zlib';
import {
  encodeRgbaPng,
  verifyPngBytes,
} from '../../../../../src/mods/simian-space/model/body/png.ts';
import {
  adler32,
  encodeZlibStored,
  formatPngEncoderSummary,
  probePngEncoder,
} from '../../../../../src/mods/simian-space/model/body/zlib-codec.ts';

/** Exact 8-byte zlib stream produced by compressing empty input (observed on Windows). */
const EMPTY_ZLIB_STREAM = new Uint8Array([0x78, 0x9c, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01]);

function extractIdatPayload(png: Uint8Array): Uint8Array {
  const chunks: Uint8Array[] = [];
  let offset = 8;
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  while (offset + 12 <= png.length) {
    const length = view.getUint32(offset, false);
    const type = String.fromCharCode(
      png[offset + 4] ?? 0,
      png[offset + 5] ?? 0,
      png[offset + 6] ?? 0,
      png[offset + 7] ?? 0,
    );
    if (type === 'IDAT') {
      chunks.push(png.subarray(offset + 8, offset + 8 + length));
    }
    offset += 12 + length;
  }
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

describe('verified PNG encoder and stored-block zlib fallback', () => {
  test('adler32 matches RFC 1950 reference vectors including multi-chunk payloads', () => {
    expect(adler32(new Uint8Array(0))).toBe(1);
    const wikipedia = new TextEncoder().encode('Wikipedia');
    expect(adler32(wikipedia)).toBe(0x11e60398);

    const big = new Uint8Array(70_000);
    for (let i = 0; i < big.length; i += 1) big[i] = (i * 19 + 7) & 0xff;
    const hostZlib = deflateSync(big);
    const hostAdler = new DataView(
      hostZlib.buffer,
      hostZlib.byteOffset + hostZlib.byteLength - 4,
      4,
    ).getUint32(0, false);
    expect(adler32(big)).toBe(hostAdler);
  });

  test('encodeZlibStored inflates back to exact input across empty, small, and multi-block sizes', () => {
    for (const length of [0, 1, 64, 65535, 65536, 140_000]) {
      const input = new Uint8Array(length);
      for (let i = 0; i < length; i += 1) {
        input[i] = (i * 41 + 17) & 0xff;
      }
      const stored = encodeZlibStored(input);
      const inflated = inflateSync(stored);
      expect(inflated.length, `inflated length for ${length}`).toBe(length);
      expect(Buffer.compare(inflated, Buffer.from(input)), `byte equality for ${length}`).toBe(0);
    }
  });

  test('probePngEncoder selects host deflate when Uint8Array succeeds', () => {
    const diag = probePngEncoder();
    expect(diag.mode).toBe('host deflate');
    expect(diag.probes.map((p) => p.form)).toEqual(['Uint8Array', 'Buffer', 'stored']);
    expect(diag.probes[0]?.verified).toBe(true);
    expect(formatPngEncoderSummary(diag)).toContain('PNG encoder: host deflate');
  });

  test('probePngEncoder falls back to Buffer when Uint8Array returns empty zlib stream', () => {
    const diag = probePngEncoder({
      deflate: (input) => {
        if (!Buffer.isBuffer(input)) return EMPTY_ZLIB_STREAM;
        return deflateSync(input);
      },
      inflate: (input) => inflateSync(input),
      toBuffer: (input) => Buffer.from(input),
    });

    expect(diag.mode).toBe('host deflate via Buffer');
    expect(diag.probes[0]?.verified).toBe(false);
    expect(diag.probes[0]?.bytesOut).toBe(8);
    expect(diag.probes[0]?.detail).toBe('empty zlib stream');
    expect(diag.probes[1]?.verified).toBe(true);
    expect(formatPngEncoderSummary(diag)).toContain('host deflate via Buffer');
    expect(formatPngEncoderSummary(diag)).toContain('Uint8Array 64B->8B (empty zlib stream)');
  });

  test('probePngEncoder and encodeRgbaPng fall back to pure-TS stored blocks when host deflate always returns empty zlib', () => {
    const brokenDeps = {
      deflate: () => EMPTY_ZLIB_STREAM,
      inflate: (input: Uint8Array) => inflateSync(input),
      toBuffer: (input: Uint8Array) => Buffer.from(input),
    };

    const diag = probePngEncoder(brokenDeps);
    expect(diag.mode).toBe('stored');
    expect(diag.probes[0]?.verified).toBe(false);
    expect(diag.probes[1]?.verified).toBe(false);
    expect(diag.probes[2]?.verified).toBe(true);
    expect(formatPngEncoderSummary(diag)).toContain('PNG encoder: stored');

    const w = 16;
    const h = 16;
    const rgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < rgba.length; i += 1) rgba[i] = (i * 29 + 5) & 0xff;

    const png = encodeRgbaPng(w, h, rgba, brokenDeps);
    expect(verifyPngBytes(png, w, h)).toEqual({ ok: true, reason: null });

    const idat = extractIdatPayload(png);
    const inflated = inflateSync(idat);
    expect(inflated.length).toBe((w * 4 + 1) * h);
    // Stored mode uses filter type 0 (None) so every scanline matches rgba verbatim.
    for (let y = 0; y < h; y += 1) {
      expect(inflated[y * (w * 4 + 1)]).toBe(0);
      const row = inflated.subarray(y * (w * 4 + 1) + 1, (y + 1) * (w * 4 + 1));
      expect(
        Buffer.compare(Buffer.from(row), Buffer.from(rgba.subarray(y * w * 4, (y + 1) * w * 4))),
      ).toBe(0);
    }
  });

  test('encodeRgbaPng catches a host compressor that passes 64-byte probe but fails on larger buffers', () => {
    const flakyDeps = {
      deflate: (input: Uint8Array) => {
        if (input.length <= 64) return deflateSync(input);
        return EMPTY_ZLIB_STREAM;
      },
      inflate: (input: Uint8Array) => inflateSync(input),
      toBuffer: (input: Uint8Array) => Buffer.from(input),
    };

    const rgba = new Uint8Array(16 * 16 * 4).fill(200);
    const png = encodeRgbaPng(16, 16, rgba, flakyDeps);
    expect(verifyPngBytes(png, 16, 16)).toEqual({ ok: true, reason: null });
    const inflated = inflateSync(extractIdatPayload(png));
    expect(inflated.length).toBe((16 * 4 + 1) * 16);
  });

  test('verifyPngBytes rejects the 65-byte empty-IDAT PNG produced by a broken compressor', () => {
    const valid = encodeRgbaPng(4, 4, new Uint8Array(4 * 4 * 4).fill(180));
    expect(verifyPngBytes(valid, 4, 4)).toEqual({ ok: true, reason: null });
    expect(verifyPngBytes(valid, 8, 8).ok).toBe(false);

    // Build a synthetic 65-byte PNG with valid IHDR (256x256) and 8-byte empty zlib IDAT.
    const ihdr = valid.subarray(0, 33);
    const iend = valid.subarray(valid.length - 12);
    const badIdat = new Uint8Array(12 + EMPTY_ZLIB_STREAM.length);
    new DataView(badIdat.buffer).setUint32(0, EMPTY_ZLIB_STREAM.length, false);
    badIdat.set([73, 68, 65, 84], 4);
    badIdat.set(EMPTY_ZLIB_STREAM, 8);
    const badPng = new Uint8Array(ihdr.length + badIdat.length + iend.length);
    badPng.set(ihdr, 0);
    badPng.set(badIdat, ihdr.length);
    badPng.set(iend, ihdr.length + badIdat.length);

    expect(badPng.length).toBe(65);
    const res = verifyPngBytes(badPng, 4, 4);
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('empty zlib');
  });
});
