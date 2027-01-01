/**
 * Cuts a text to what a few lines hold, in a font whose characters all have one width. The host
 * ends a single line with an ellipsis by itself, and has no such cut for more than one.
 */

/** Width of a character as a part of the font size; the widest of the fonts in use. */
const ADVANCE = 0.6;
const ELLIPSIS = '…';
const DOT = ' · ';

export function charsPerLine(widthPx: number, fontSizePx: number): number {
  return Math.max(1, Math.floor(widthPx / (fontSizePx * ADVANCE)));
}

/** `text` on one line whole where `lines` of `perLine` characters hold it, else its beginning with "…". */
export function cutToLines(text: string, perLine: number, lines: number): string {
  const plain = text.trim().replace(/\s+/g, ' ');
  let from = 0;
  for (let line = 1; ; line += 1) {
    if (plain.length - from <= perLine) return plain;
    const end = endOfLine(plain, from, perLine);
    if (line === lines) {
      const kept = plain.slice(0, Math.min(end, from + perLine - 1));
      return `${kept.replace(/[\s.,;:]+$/, '')}${ELLIPSIS}`;
    }
    from = plain[end] === ' ' ? end + 1 : end;
  }
}

/** A list with dots between its parts, with a new line in place of a dot where the line is full. */
export function breakAtDots(text: string, holds: (line: string) => boolean): string {
  return packLines(text.split(DOT), DOT, holds).join('\n');
}

/**
 * A name on a few lines, each ending at a space or after a hyphen, as the name of a machine has
 * them; what the last line does not hold is cut.
 */
export function breakName(name: string, perLine: number, lines: number): string {
  const parts = name.trim().split(/(?<=[-._\s])/);
  const packed = packLines(parts, '', (line) => line.trim().length <= perLine);
  const kept = packed.slice(0, lines - 1).map((line) => cutToLines(line, perLine, 1));
  return [...kept, cutToLines(packed.slice(lines - 1).join(''), perLine, 1)].join('\n').trim();
}

function packLines(
  parts: readonly string[],
  glue: string,
  holds: (line: string) => boolean,
): string[] {
  const lines: string[] = [];
  for (const part of parts) {
    const last = lines.at(-1);
    const longer = last === undefined ? part : `${last}${glue}${part}`;
    if (last === undefined || !holds(longer)) lines.push(part);
    else lines[lines.length - 1] = longer;
  }
  return lines;
}

// At the last gap that the line holds; a word longer than a line goes on in the next one.
function endOfLine(text: string, from: number, perLine: number): number {
  const gap = text.lastIndexOf(' ', from + perLine);
  return gap > from ? gap : from + perLine;
}
