import { decodeUtf8Strict } from '../utf8-decode.ts';

export const SVG_EFFECT_NOTICE =
  'This SVG uses an effect that can close Herdr. Save it as PNG and choose that.';
export const SVG_UNCLEAR_NOTICE =
  'Part of this SVG cannot be checked, and it could close Herdr. Save it as PNG and choose that.';

const NAMED: ReadonlyMap<string, string> = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
]);
const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * Herdr's renderer stops the whole app when the region of a filter with `feDisplacementMap` reaches
 * more than two picture sizes past an edge: it cuts the layer there, and the effect's inputs then
 * differ in size. Our own drawings stay far inside. In a person's file units, transforms, and the
 * filtered shapes decide how far the region reaches, so every use is refused. Returns what to tell
 * the person, or null.
 *
 * XML allows no escapes in an element's name, so the plain word finds each prefix and also a
 * comment that only mentions it. What could bring in markup unseen is refused: entities, and links
 * to other files. Pictures inside the picture are opened and read in the same way.
 */
export function svgRisk(svg: string): string | null {
  const texts = [svg];
  for (let text = texts.pop(); text !== undefined; text = texts.pop()) {
    if (/feDisplacementMap/i.test(text)) return SVG_EFFECT_NOTICE;
    if (/<!ENTITY/i.test(text)) return SVG_UNCLEAR_NOTICE;
    for (const match of text.matchAll(/href\s*=\s*(["'])/gi)) {
      // A value cannot hold "<", so the nearest one before it opens the element.
      const element = text.slice(text.lastIndexOf('<', match.index) + 1, match.index);
      if (/^(?:[^\s:/>]+:)?a\s/.test(element)) continue;
      const start = match.index + match[0].length;
      const end = text.indexOf(match[1] ?? '"', start);
      const inner = linked(unescaped(text.slice(start, end < 0 ? undefined : end)).trim());
      if (inner === null) return SVG_UNCLEAR_NOTICE;
      texts.push(inner);
    }
  }
  return null;
}

/** The text behind a link; empty when nothing can hide there, null when it cannot be read. */
function linked(link: string): string | null {
  if (link === '' || link.startsWith('#')) return '';
  const comma = link.indexOf(',');
  if (!/^data:/i.test(link) || comma < 0) return null;
  const body = link.slice(comma + 1);
  const base64 = /;\s*base64\s*$/i.test(link.slice(0, comma));
  // The start is enough to know a PNG, JPEG, GIF, or WebP, which can be megabytes long.
  if (base64 && /^\s*(?:iVBORw0KGgo|\/9j\/|R0lGOD|UklGR)/.test(body)) return '';
  try {
    const plain = decodeURIComponent(body.replace(/%(?![0-9a-f]{2})/gi, '%25'));
    if (!base64) return plain;
    const bytes = base64Bytes(plain.replace(/\s/g, ''));
    return bytes && decodeUtf8Strict(bytes);
  } catch {
    return null;
  }
}

function unescaped(value: string): string {
  if (!value.includes('&')) return value;
  return value.replace(
    /&(?:#x([0-9a-f]{1,6})|#([0-9]{1,7})|(amp|lt|gt|quot|apos));/gi,
    (whole, hex?: string, decimal?: string, name?: string) => {
      if (name !== undefined) return NAMED.get(name) ?? whole;
      const code = hex !== undefined ? Number.parseInt(hex, 16) : Number(decimal);
      return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    },
  );
}

function base64Bytes(text: string): Uint8Array | null {
  const digits = text.replace(/={1,2}$/, '');
  const bytes = new Uint8Array(Math.floor((digits.length * 3) / 4));
  let bits = 0;
  let held = 0;
  let at = 0;
  for (const char of digits) {
    const value = BASE64.indexOf(char);
    if (value < 0) return null;
    bits = ((bits << 6) | value) & 0xffff;
    held += 6;
    if (held >= 8) {
      held -= 8;
      bytes[at++] = (bits >> held) & 0xff;
    }
  }
  return bytes;
}
