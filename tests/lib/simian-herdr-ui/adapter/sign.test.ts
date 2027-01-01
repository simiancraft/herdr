import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RecordedNode } from '../../../mods/simian-space/kit-standin.ts';
import { textAndSigns } from '../signs.ts';

const { renderSign, SIGN_LINES } = await import(
  '../../../../src/lib/simian-herdr-ui/adapter/sign.ts'
);
const { renderSkinGlyph, renderSkinSign } = await import(
  '../../../../src/lib/simian-herdr-ui/adapter/apply-skin.ts'
);

const ICONS = join(import.meta.dir, '../../../../src/mods/simian-space/assets/icons');
/** The icon file of the mod that draws the same sign. */
const SAME_SIGN: Readonly<Record<keyof typeof SIGN_LINES, string>> = {
  chevronLeft: 'chevron-left',
  chevronRight: 'chevron-right',
  chevronUp: 'chevron-up',
  chevronDown: 'chevron-down',
  check: 'finished',
  close: 'close',
  minus: 'minus',
  plus: 'plus',
  search: 'phase-review',
};

describe('adapter/sign', () => {
  for (const [sign, file] of Object.entries(SAME_SIGN))
    test(`${sign} has the lines of ${file}.svg`, () => {
      const drawn = SIGN_LINES[sign as keyof typeof SIGN_LINES];
      const source = readFileSync(join(ICONS, `${file}.svg`), 'utf8');
      const lines = [...source.matchAll(/ d="([^"]+)"/g)].flatMap(([, d = '']) => linesOf(d));
      expect<number>(drawn.length).toBe(lines.length);
      for (const [i, { points, round }] of lines.entries()) {
        const own = drawn[i]?.map(([x, y]) => [Number(x.toFixed(6)), Number(y.toFixed(6))]);
        if (round) expect(own).toEqual(expect.arrayContaining(points));
        else expect(own).toEqual(points);
      }
    });

  test('a sign has its size and color, and the same path each time', () => {
    const draw = (size: number, color: `#${string}`) =>
      renderSign('close', size, color) as unknown as RecordedNode;
    const small = draw(12, '#aabbcc');
    expect(textAndSigns(small)).toEqual(['close']);
    expect(small.paintPathArg?.lines?.[0]).toEqual([
      [2.5, 2.5],
      [9.5, 9.5],
    ]);
    expect(draw(12, '#112233').paintPathArg).toBe(small.paintPathArg);
    expect(draw(24, '#aabbcc').paintPathArg).not.toBe(small.paintPathArg);
  });

  test('a skin gives the sign its color and size, and may put a text in place of an arrow', () => {
    const size = (node: unknown) =>
      (node as RecordedNode).calls.find(({ method }) => method === 'size')?.args[0];
    const style = { textColor: '#aabbcc', textSize: 10 } as const;
    expect(size(renderSkinSign(style, 'check'))).toBe(10);
    expect(size(renderSkinSign({ ...style, glyph: { size: 16 } }, 'check'))).toBe(16);
    const arrow = renderSkinGlyph({ ...style, glyph: { orientation: 'up' } }, 'down');
    expect(textAndSigns(arrow as unknown as RecordedNode)).toEqual(['chevronUp']);
    expect(renderSkinGlyph({ glyph: { text: '>' } })).toBe('>');
  });
});

interface IconLine {
  readonly points: number[][];
  readonly round: boolean;
}

/** The corners of each line of an SVG path; of an arc, its two ends. */
function linesOf(d: string): IconLine[] {
  const lines: { points: number[][]; round: boolean }[] = [];
  let x = 0;
  let y = 0;
  for (const [, command = '', rest = ''] of d.matchAll(/([a-z])([^a-z]*)/gi)) {
    const values = (rest.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    const kind = command.toLowerCase();
    const relative = command === kind;
    const step = { m: 2, l: 2, h: 1, v: 1, a: 7 }[kind];
    if (step === undefined) throw new Error(`Unknown path command ${command}`);
    for (let i = 0; i < values.length; i += step) {
      const end = values.slice(i, i + step);
      const dx = kind === 'v' ? undefined : end[step - (kind === 'h' ? 1 : 2)];
      const dy = kind === 'h' ? undefined : end[step - 1];
      x = dx === undefined ? x : relative ? x + dx : dx;
      y = dy === undefined ? y : relative ? y + dy : dy;
      if (kind === 'm' && i === 0) lines.push({ points: [[x, y]], round: false });
      else {
        const line = lines.at(-1);
        if (line === undefined) throw new Error('A path starts with a move.');
        line.points.push([x, y]);
        if (kind === 'a') line.round = true;
      }
    }
  }
  return lines;
}
