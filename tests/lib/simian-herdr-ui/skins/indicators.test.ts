import { expect, test } from 'bun:test';
import type { SkinStyleQuery } from '../../../../src/lib/simian-herdr-ui/skins/contract.ts';
import { setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { simianSpaceTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const t = simianSpaceTokens();
const { SIMIAN_SPACE_SKIN: skin } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const style = (query: SkinStyleQuery) => resolvePartStyle(skin, t, query);

for (const [variant, width, height] of [
  ['compact', 72, 4],
  ['inspector', 96, 6],
  ['standalone', 'full', 6],
] as const) {
  test(`missing ${variant} readings keep the track footprint`, () => {
    const q = { component: 'meter', variant };
    const track = style({ ...q, part: 'track' });
    const missing = style({ ...q, part: 'missing' });
    expect(track.width).toBe(width);
    expect(track.height).toBe(height);
    expect(missing.width).toBe(track.width);
    expect(missing.height).toBe(track.height);
    expect(missing.borderStyle).toBe('dashed');
    expect(style({ ...q, part: 'value', states: ['disabled'] }).textColor).toBe(
      t.colors.foreground,
    );
  });
}
test('meter keeps empty segments visible and matches filled segments to the glyph', () => {
  const q = { component: 'meter', tone: 'warning' } as const;
  const segment = style({ ...q, part: 'segment' });
  expect(segment.bg).toBe(t.colors.well);
  expect(segment.borderColor).toBe(t.colors.edge);
  const filled = style({ ...q, part: 'segment', states: ['active', 'disabled'] });
  expect(filled.bg).toBe(t.colors.warning);
  expect(filled.bg).toBe(style({ ...q, part: 'glyph' }).textColor);
  const fill = style({ ...q, part: 'fill' });
  expect(fill.bg).toBe(filled.bg);
  expect(fill.minWidth).toBeUndefined();
  expect(fill.loops).toBeUndefined();
  expect(style({ ...q, part: 'threshold' }).width).toBe(2);
});
for (const density of ['compact', 'regular'] as const) {
  test(`${density} progress reserves the value and only loops for unknown duration`, () => {
    const q = { component: 'progress', density };
    expect(style({ ...q, part: 'track' }).height).toBe(density === 'compact' ? 4 : 6);
    const value = style({ ...q, part: 'value', states: ['disabled'] });
    expect(value.flexShrink).toBe(0);
    expect(value.textColor).toBe(t.colors.foreground);
    expect(style({ ...q, part: 'value', variant: 'unavailable' }).textColor).toBe(t.colors.unknown);
    const fill = style({ ...q, part: 'fill' });
    expect(fill.minWidth).toBeUndefined();
    expect(fill.width).toBeUndefined();
    expect(fill.loops).toBeUndefined();
    const pending = style({ ...q, part: 'fill', states: ['indeterminate'] });
    expect(pending.width).toBe(t.space.s32);
    expect(pending.loops?.[0]?.period).toBe(t.motion.cycleMs);
  });
}
