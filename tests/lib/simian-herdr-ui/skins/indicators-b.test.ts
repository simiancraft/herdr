import { expect, test } from 'bun:test';
import type { SkinStyleQuery } from '../../../../src/lib/simian-herdr-ui/skins/contract.ts';
import { rating } from '../../../../src/lib/simian-herdr-ui/skins/simian-space/rating.ts';
import { slider } from '../../../../src/lib/simian-herdr-ui/skins/simian-space/slider.ts';
import { setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();
const { defineSkin, resolvePartStyle } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/contract.ts'
);
const { simianSpaceTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const t = simianSpaceTokens();
const skin = defineSkin({ name: 'controls', components: { rating, slider } });
const style = (q: SkinStyleQuery) => resolvePartStyle(skin, t, q);

for (const density of ['compact', 'regular'] as const) {
  const m = t.density[density];
  test(`${density} slider keeps the grip inside its computed bounds and reserves the value`, () => {
    const q = { component: 'slider', density };
    const thumb = style({ ...q, part: 'thumb', states: ['focused'] });
    expect(thumb.width).toBe(m.indicator);
    expect(thumb.height).toBe(m.indicator);
    expect(thumb.focusRing?.frameColor).toBe(t.colors.focusRing);
    expect(style({ ...q, part: 'track' }).height).toBe(m.hitH);
    expect(style({ ...q, part: 'rail' }).height).toBe(t.control.sliderTrackH);
    expect(style({ ...q, part: 'fill' }).minWidth).toBeUndefined();
    const value = style({ ...q, part: 'value', states: ['busy'] });
    expect(value.justifyContent).toBe('end');
    expect(value.minWidth).toBe(t.space.s32);
    expect(value.flexShrink).toBe(0);
    expect(style({ ...q, part: 'label' }).truncate).toBe(true);
  });
  test(`${density} rating keeps focus inside the mark cell and preview separate from selection`, () => {
    const q = { component: 'rating', density };
    const mark = style({ ...q, part: 'mark', states: ['focused', 'active'] });
    expect(mark.width).toBe(m.hitH);
    expect(mark.height).toBe(m.hitH);
    expect(mark.focusRing?.frameColor).toBe(t.colors.focusRing);
    expect(style({ ...q, part: 'clear' }).height).toBe(m.hitH);
    const glyph = { ...q, part: 'glyph' };
    expect(style(glyph).textSize).toBe(m.glyph);
    expect(style(glyph).textColor).toBe(t.colors.edge);
    expect(style({ ...glyph, states: ['selected'] }).textColor).toBe(t.colors.foreground);
    expect(style({ ...glyph, states: ['selected', 'highlighted'] }).textColor).toBe(
      t.colors.accent,
    );
    expect(style({ ...glyph, states: ['selected', 'disabled'] }).textColor).toBe(t.colors.soft);
  });
}
test('passive controls suppress pointer feedback without fading measurements', () => {
  for (const [component, part] of [
    ['slider', 'thumb'],
    ['rating', 'mark'],
    ['rating', 'clear'],
  ] as const) {
    for (const state of ['readonly', 'disabled'] as const) {
      const control = style({ component, part, states: [state] });
      expect(control.hover).toBeUndefined();
      expect(control.active).toBeUndefined();
    }
    expect(style({ component, part: 'root', states: ['disabled'] }).opacity).toBeUndefined();
    expect(style({ component, part: 'spinner' }).pendingIndicator?.staticMark).toBe('…');
  }
  expect(style({ component: 'rating', part: 'mark', states: ['busy'] }).hover).toBeUndefined();
});
