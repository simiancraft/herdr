import { expect, test } from 'bun:test';
import type { SkinStyleQuery } from '../../../../src/lib/simian-herdr-ui/skins/contract.ts';
import { setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();
const { defineSkin, resolvePartStyle } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/contract.ts'
);
const { badge } = await import('../../../../src/lib/simian-herdr-ui/skins/simian-space/badge.ts');
const { label } = await import('../../../../src/lib/simian-herdr-ui/skins/simian-space/label.ts');
const { labelValue } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/label-value.ts'
);
const { keyboardHint } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/keyboard-hint.ts'
);
const { simianSpaceTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const t = simianSpaceTokens();
const skin = defineSkin({
  name: 'readouts',
  components: { badge, label, 'label-value': labelValue, 'keyboard-hint': keyboardHint },
});
const style = (q: SkinStyleQuery) => resolvePartStyle(skin, t, q);

test('live badge counts keep the same space when data is missing', () => {
  const q = { component: 'badge', part: 'count', tone: 'danger' } as const;
  const count = style({ ...q, variant: 'reserved' });
  expect(count.minWidth).toBe(t.space.s24);
  expect(count.justifyContent).toBe('end');
  expect(count.textColor).toBe(t.colors.foreground);
  expect(style({ ...q, variant: 'unknown-reserved' }).minWidth).toBe(count.minWidth);
  expect(style({ ...q, variant: 'unreserved' }).minWidth).toBeUndefined();
  const symbol = style({ ...q, part: 'symbol' });
  expect(symbol.textColor).toBe(t.colors.danger);
  expect(symbol.width).toBe(t.control.iconXs);
  expect(style({ ...q, part: 'spinner' }).width).toBe(symbol.width);
});

for (const density of ['compact', 'regular'] as const) {
  const m = t.density[density];
  test(`${density} labels let captions wrap and keep required marks visible`, () => {
    const q = { component: 'label', density };
    expect(style({ ...q, part: 'root' }).gap).toBe(t.space.s4);
    const caption = style({ ...q, part: 'caption' });
    const mark = style({ ...q, part: 'required' });
    expect(caption.minWidth).toBe(0);
    expect(caption.truncate).toBeUndefined();
    expect(mark.flexShrink).toBe(0);
    expect(mark.lineHeight).toBe(caption.lineHeight);
    expect(
      style({ ...q, part: 'spinner', states: ['disabled', 'busy'] }).pendingIndicator?.color,
    ).toBe(t.colors.disabled);
  });
  test(`${density} readings reserve glyph and unit columns`, () => {
    const q = { component: 'label-value', density, variant: 'inline' };
    const glyph = style({ ...q, part: 'glyph' });
    expect([glyph.width, glyph.height]).toEqual([m.glyph, m.glyph]);
    expect(style({ ...q, part: 'root' }).minHeight).toBe(m.hitH);
    expect(style({ ...q, part: 'valueGroup' }).justifyContent).toBe('end');
    expect(style({ ...q, part: 'unit' }).minWidth).toBeGreaterThan(0);
    expect(style({ ...q, part: 'value' }).truncate).toBe(true);
    expect(style({ ...q, part: 'valueGroup', variant: 'stacked' }).justifyContent).toBe('start');
  });
  test(`${density} keycaps grow for long names and stay passive`, () => {
    const q = { component: 'keyboard-hint', density };
    const key = style({ ...q, part: 'keycap' });
    expect(key.minHeight).toBe(m.discSize);
    expect(key.width).toBeUndefined();
    expect(key.fontFamily).toBeUndefined();
    expect(key.hover).toBeUndefined();
    expect(key.active).toBeUndefined();
    expect(style({ ...q, part: 'keys' }).gap).toBe(t.space.s4);
    expect(style({ ...q, part: 'root' }).gap).toBe(t.space.s6);
    expect(style({ ...q, part: 'keycap', states: ['disabled'] }).textColor).toBe(t.colors.disabled);
  });
}
