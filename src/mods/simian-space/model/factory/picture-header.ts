/**
 * Pure byte-level header validator for user-chosen factory pictures.
 *
 * Verified in an isolated Herdr window: GPUI's `image()` renders PNG, JPEG,
 * WebP (lossy VP8, lossless VP8L, extended VP8X), and SVG from `data/simian-space/looks/`.
 * Enforces both file byte ceiling (<= 8 MiB) and pixel dimension ceiling
 * (<= 4096 px on the longer side) read directly from the image header.
 */

type FactoryPictureFormat = 'png' | 'jpeg' | 'webp' | 'svg';

type FactoryPictureExtension = 'png' | 'jpg' | 'webp' | 'svg';

export type FactoryPictureInspection =
  | {
      readonly ok: true;
      readonly format: FactoryPictureFormat;
      readonly ext: FactoryPictureExtension;
      readonly width: number;
      readonly height: number;
    }
  | {
      readonly ok: false;
      readonly message: string;
    };

export const MAX_FACTORY_PICTURE_BYTES = 8 * 1024 * 1024;
export const MAX_FACTORY_PICTURE_SIDE_PX = 4096;

/** Validates file size, format signature, and pixel dimensions (`<= 4096 px` on longer side). */
export function inspectFactoryPictureBytes(bytes: Uint8Array): FactoryPictureInspection {
  if (bytes.byteLength === 0) {
    return { ok: false, message: 'The chosen picture file is empty.' };
  }
  if (bytes.byteLength > MAX_FACTORY_PICTURE_BYTES) {
    return { ok: false, message: 'Choose a picture up to 8 MB.' };
  }

  const parsed = inspectPng(bytes) ?? inspectJpeg(bytes) ?? inspectWebp(bytes) ?? inspectSvg(bytes);
  if (parsed === null) {
    return { ok: false, message: 'Choose a PNG, JPEG, WebP, or SVG picture.' };
  }
  if (!parsed.ok) {
    return parsed;
  }

  const { width, height } = parsed;
  if (!(Number.isFinite(width) && Number.isFinite(height)) || width <= 0 || height <= 0) {
    return { ok: false, message: 'Could not read valid pixel dimensions from that picture.' };
  }
  if (Math.max(width, height) > MAX_FACTORY_PICTURE_SIDE_PX) {
    return {
      ok: false,
      message: `Picture is ${Math.round(width)} x ${Math.round(height)} px; choose one at most ${MAX_FACTORY_PICTURE_SIDE_PX} px on its longer side.`,
    };
  }
  return parsed;
}

/** Deterministic 8-hex-digit FNV-1a content digest for cache-busting owned picture filenames. */
export function hashPictureContentHex(bytes: Uint8Array): string {
  let hash = 2166136261;
  for (let i = 0; i < bytes.byteLength; i += 1) {
    hash = Math.imul(hash ^ (bytes[i] ?? 0), 16777619);
  }
  return ((hash ^ (hash >>> 16)) >>> 0).toString(16).padStart(8, '0');
}

function inspectPng(bytes: Uint8Array): FactoryPictureInspection | null {
  if (
    bytes.byteLength < 8 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47 ||
    bytes[4] !== 0x0d ||
    bytes[5] !== 0x0a ||
    bytes[6] !== 0x1a ||
    bytes[7] !== 0x0a
  ) {
    return null;
  }
  if (
    bytes.byteLength < 24 ||
    bytes[12] !== 0x49 ||
    bytes[13] !== 0x48 ||
    bytes[14] !== 0x44 ||
    bytes[15] !== 0x52
  ) {
    return { ok: false, message: 'The PNG picture header is incomplete or damaged.' };
  }
  const width = readU32BE(bytes, 16);
  const height = readU32BE(bytes, 20);
  return { ok: true, format: 'png', ext: 'png', width, height };
}

function inspectJpeg(bytes: Uint8Array): FactoryPictureInspection | null {
  if (bytes.byteLength < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    return null;
  }
  let offset = 2;
  while (offset < bytes.byteLength) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < bytes.byteLength && bytes[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= bytes.byteLength) break;
    const marker = bytes[offset] ?? 0;
    offset += 1;
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.byteLength) {
      return { ok: false, message: 'The JPEG picture header is incomplete or damaged.' };
    }
    const segLen = readU16BE(bytes, offset);
    if (segLen < 2 || offset + segLen > bytes.byteLength) {
      return { ok: false, message: 'The JPEG picture header is incomplete or damaged.' };
    }
    if (isJpegSofMarker(marker)) {
      if (segLen < 7) {
        return { ok: false, message: 'The JPEG picture header is incomplete or damaged.' };
      }
      const height = readU16BE(bytes, offset + 3);
      const width = readU16BE(bytes, offset + 5);
      return { ok: true, format: 'jpeg', ext: 'jpg', width, height };
    }
    offset += segLen;
  }
  return { ok: false, message: 'Could not read dimensions from the JPEG picture header.' };
}

function isJpegSofMarker(marker: number): boolean {
  return (
    marker === 0xc0 ||
    marker === 0xc1 ||
    marker === 0xc2 ||
    marker === 0xc3 ||
    marker === 0xc5 ||
    marker === 0xc6 ||
    marker === 0xc7 ||
    marker === 0xc9 ||
    marker === 0xca ||
    marker === 0xcb ||
    marker === 0xcd ||
    marker === 0xce ||
    marker === 0xcf
  );
}

function inspectWebp(bytes: Uint8Array): FactoryPictureInspection | null {
  if (bytes.byteLength < 12 || !matchesAscii(bytes, 0, 'RIFF') || !matchesAscii(bytes, 8, 'WEBP')) {
    return null;
  }
  if (bytes.byteLength < 20) {
    return { ok: false, message: 'The WebP picture header is incomplete or damaged.' };
  }
  if (matchesAscii(bytes, 12, 'VP8 ')) {
    if (bytes.byteLength < 30 || bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) {
      return { ok: false, message: 'The WebP picture header is incomplete or damaged.' };
    }
    const width = readU16LE(bytes, 26) & 0x3fff;
    const height = readU16LE(bytes, 28) & 0x3fff;
    return { ok: true, format: 'webp', ext: 'webp', width, height };
  }
  if (matchesAscii(bytes, 12, 'VP8L')) {
    if (bytes.byteLength < 25 || bytes[20] !== 0x2f) {
      return { ok: false, message: 'The WebP picture header is incomplete or damaged.' };
    }
    const b0 = bytes[21] ?? 0;
    const b1 = bytes[22] ?? 0;
    const b2 = bytes[23] ?? 0;
    const b3 = bytes[24] ?? 0;
    const bits = (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)) >>> 0;
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >>> 14) & 0x3fff) + 1;
    return { ok: true, format: 'webp', ext: 'webp', width, height };
  }
  if (matchesAscii(bytes, 12, 'VP8X')) {
    if (bytes.byteLength < 30) {
      return { ok: false, message: 'The WebP picture header is incomplete or damaged.' };
    }
    const width = readU24LE(bytes, 24) + 1;
    const height = readU24LE(bytes, 27) + 1;
    return { ok: true, format: 'webp', ext: 'webp', width, height };
  }
  return { ok: false, message: 'Unsupported WebP chunk layout in picture header.' };
}

function inspectSvg(bytes: Uint8Array): FactoryPictureInspection | null {
  const headLen = Math.min(bytes.byteLength, 8192);
  const head = decodeUtf8Prefix(bytes, headLen);
  if (head === null) {
    return null;
  }
  const stripped = head
    .replace(/^\uFEFF/, '')
    .replace(/^(?:\s|<!--[\s\S]*?-->|<\?xml[\s\S]*?\?>|<!DOCTYPE[^>]*>)*/i, '');
  if (!/^<svg\b/i.test(stripped)) {
    return null;
  }
  const fullText = decodeUtf8Strict(bytes);
  if (fullText === null) {
    return { ok: false, message: 'The SVG picture is not valid UTF-8 text.' };
  }
  const openTagMatch = /<svg\b([^>]*)>/i.exec(fullText);
  const hasClose = Boolean(
    openTagMatch && (/<\/svg\s*>/i.test(fullText) || openTagMatch[0].endsWith('/>')),
  );
  if (!(openTagMatch && hasClose)) {
    return { ok: false, message: 'The SVG picture is incomplete or missing its closing tag.' };
  }
  const attrs = openTagMatch[1] ?? '';
  const attrW = parseSvgPixelAttr(extractXmlAttr(attrs, 'width'));
  const attrH = parseSvgPixelAttr(extractXmlAttr(attrs, 'height'));
  const vb = parseSvgViewBox(extractXmlAttr(attrs, 'viewBox'));
  const width = attrW ?? vb?.width ?? null;
  const height = attrH ?? vb?.height ?? null;
  if (width === null || height === null || width <= 0 || height <= 0) {
    return {
      ok: false,
      message: 'The SVG picture needs a positive pixel width and height or viewBox.',
    };
  }
  return {
    ok: true,
    format: 'svg',
    ext: 'svg',
    width: Math.ceil(width),
    height: Math.ceil(height),
  };
}

function extractXmlAttr(attrs: string, name: string): string | null {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const match = re.exec(attrs);
  if (!match) return null;
  return match[1] ?? match[2] ?? null;
}

function parseSvgPixelAttr(raw: string | null): number | null {
  if (raw === null) return null;
  const trimmed = raw.trim();
  const match = /^([0-9]+(?:\.[0-9]+)?)\s*(?:px)?$/i.exec(trimmed);
  if (!match?.[1]) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function parseSvgViewBox(raw: string | null): { width: number; height: number } | null {
  if (raw === null) return null;
  const parts = raw
    .trim()
    .split(/[\s,]+/)
    .map((part) => Number(part));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const width = parts[2] ?? 0;
  const height = parts[3] ?? 0;
  if (width <= 0 || height <= 0) return null;
  return { width, height };
}

function matchesAscii(bytes: Uint8Array, offset: number, ascii: string): boolean {
  if (offset + ascii.length > bytes.byteLength) return false;
  for (let i = 0; i < ascii.length; i += 1) {
    if (bytes[offset + i] !== ascii.charCodeAt(i)) return false;
  }
  return true;
}

function readU16BE(bytes: Uint8Array, offset: number): number {
  return (((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0)) >>> 0;
}

function readU16LE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8)) >>> 0;
}

function readU24LE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8) | ((bytes[offset + 2] ?? 0) << 16)) >>>
    0
  );
}

function readU32BE(bytes: Uint8Array, offset: number): number {
  return (
    (((bytes[offset] ?? 0) << 24) |
      ((bytes[offset + 1] ?? 0) << 16) |
      ((bytes[offset + 2] ?? 0) << 8) |
      (bytes[offset + 3] ?? 0)) >>>
    0
  );
}

/** Decodes up to `limit` bytes of UTF-8 without failing if `limit` cuts a trailing multi-byte sequence. */
function decodeUtf8Prefix(bytes: Uint8Array, limit: number): string | null {
  let end = Math.min(bytes.byteLength, limit);
  if (end < bytes.byteLength) {
    while (end > 0 && ((bytes[end] ?? 0) & 0xc0) === 0x80) {
      end -= 1;
    }
  }
  return decodeUtf8Strict(bytes.subarray(0, end));
}

/** Pure strict UTF-8 decoder compatible with QuickJS (no `TextDecoder` global needed). */
function decodeUtf8Strict(bytes: Uint8Array): string | null {
  const chunks: string[] = [];
  let codePoints: number[] = [];
  let i = 0;
  const len = bytes.byteLength;
  while (i < len) {
    const b0 = bytes[i] ?? 0;
    let cp = 0;
    if (b0 < 0x80) {
      cp = b0;
      i += 1;
    } else if ((b0 & 0xe0) === 0xc0) {
      if (i + 1 >= len) return null;
      const b1 = bytes[i + 1] ?? 0;
      if ((b1 & 0xc0) !== 0x80) return null;
      cp = ((b0 & 0x1f) << 6) | (b1 & 0x3f);
      if (cp < 0x80) return null;
      i += 2;
    } else if ((b0 & 0xf0) === 0xe0) {
      if (i + 2 >= len) return null;
      const b1 = bytes[i + 1] ?? 0;
      const b2 = bytes[i + 2] ?? 0;
      if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80) return null;
      cp = ((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f);
      if (cp < 0x800 || (cp >= 0xd800 && cp <= 0xdfff)) return null;
      i += 3;
    } else if ((b0 & 0xf8) === 0xf0) {
      if (i + 3 >= len) return null;
      const b1 = bytes[i + 1] ?? 0;
      const b2 = bytes[i + 2] ?? 0;
      const b3 = bytes[i + 3] ?? 0;
      if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80 || (b3 & 0xc0) !== 0x80) return null;
      cp = ((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f);
      if (cp < 0x10000 || cp > 0x10ffff) return null;
      i += 4;
    } else {
      return null;
    }
    codePoints.push(cp);
    if (codePoints.length >= 2048) {
      chunks.push(String.fromCodePoint(...codePoints));
      codePoints = [];
    }
  }
  if (codePoints.length > 0) {
    chunks.push(String.fromCodePoint(...codePoints));
  }
  return chunks.join('');
}
