/** Colors as numbers: reads and writes hex text, and turns RGB into HSL and back. */

export interface RgbColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}
export interface HslColor {
  readonly h: number;
  readonly s: number;
  readonly l: number;
}

const HEX_INPUT_PATTERN = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/** Parses a 3-digit or 6-digit hex color string into RGB channels, or `null` when invalid. */
export function parseHexColor(raw: string): RgbColor | null {
  const match = HEX_INPUT_PATTERN.exec(raw.trim());
  const d = match?.[1];
  if (d === undefined) return null;
  if (d.length === 3) {
    return {
      r: Number.parseInt(`${d[0]}${d[0]}`, 16),
      g: Number.parseInt(`${d[1]}${d[1]}`, 16),
      b: Number.parseInt(`${d[2]}${d[2]}`, 16),
    };
  }
  return {
    r: Number.parseInt(d.slice(0, 2), 16),
    g: Number.parseInt(d.slice(2, 4), 16),
    b: Number.parseInt(d.slice(4, 6), 16),
  };
}

/** Formats integer RGB channels (clamped to 0..255) into an uppercase 6-digit hex string. */
export function formatHexRgb(r: number, g: number, b: number): string {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

/** Converts RGB channels (0..255) to rounded HSL (`h`: 0..359, `s`: 0..100, `l`: 0..100). */
export function rgbToHsl(r: number, g: number, b: number): HslColor {
  const [rn, gn, bn] = [clamp(r, 0, 255) / 255, clamp(g, 0, 255) / 255, clamp(b, 0, 255) / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;
  if (delta === 0) return { h: 0, s: 0, l: Math.round(l * 100) };
  const s = delta / (1 - Math.abs(2 * l - 1));
  const hue =
    max === rn
      ? ((gn - bn) / delta) % 6
      : max === gn
        ? (bn - rn) / delta + 2
        : (rn - gn) / delta + 4;
  return {
    h: ((Math.round(hue * 60) % 360) + 360) % 360,
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

/** Converts HSL (`h`: degrees, `s`: 0..100, `l`: 0..100) into integer RGB channels (0..255). */
export function hslToRgb(h: number, s: number, l: number): RgbColor {
  const hn = Number.isFinite(h) ? ((h % 360) + 360) % 360 : 0;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  const [r1, g1, b1] =
    hn < 60
      ? [c, x, 0]
      : hn < 120
        ? [x, c, 0]
        : hn < 180
          ? [0, c, x]
          : hn < 240
            ? [0, x, c]
            : hn < 300
              ? [x, 0, c]
              : [c, 0, x];
  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

export function clamp(v: number, min: number, max: number): number {
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min;
}

function toHexByte(v: number): string {
  return Math.round(clamp(v, 0, 255))
    .toString(16)
    .toUpperCase()
    .padStart(2, '0');
}
