import { expect, test } from 'bun:test';
import type { SkinStyleQuery } from '../../../../src/lib/simian-herdr-ui/skins/contract.ts';
import { setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { SIMIAN_SPACE_SKIN } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const { simianSpaceTokens, HEADING_FONT } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/tokens.ts'
);
const t = simianSpaceTokens();
const style = (q: SkinStyleQuery) => resolvePartStyle(SIMIAN_SPACE_SKIN, t, q);

for (const density of ['compact', 'regular'] as const) {
  const m = t.density[density];
  test(`${density} carousel pairs fit the narrow catalogue with both arrows`, () => {
    const q = { component: 'carousel', density };
    const [width, height] = density === 'compact' ? ([112, 64] as const) : ([144, 80] as const);
    for (const variant of ['ready', 'unavailable']) {
      const media = style({ ...q, part: 'media', variant });
      expect([media.width, media.height]).toEqual([width, height]);
    }
    expect(style({ ...q, part: 'slide' }).width).toBe(width);
    const gap = style({ ...q, part: 'controls' }).gap ?? 0;
    const trackGap = style({ ...q, part: 'track' }).gap ?? 0;
    expect(2 * (width + m.discSize + gap) + trackGap).toBeLessThanOrEqual(390);
    for (const part of ['previous', 'next']) {
      const arrow = style({ ...q, part, states: ['disabled'] });
      expect(arrow.width).toBe(m.discSize);
      expect(arrow.glyph?.orientation).toBe(part === 'previous' ? 'left' : 'right');
      expect(arrow.hover).toBeUndefined();
    }
    const caption = style({ ...q, part: 'caption', states: ['selected'] });
    expect(caption.fontFamily).toBe(HEADING_FONT);
    expect(caption.edgeRules?.bottom?.color).toBe(t.colors.accent);
    expect(caption.hover?.bg).toBe(t.colors.selectedHover);
    expect(caption.active?.bg).toBe(t.colors.press);
    expect(style({ ...q, part: 'position' }).justifyContent).toBe('end');
  });
  test(`${density} stepper lines pass through the center of each mark`, () => {
    const q = { component: 'stepper', density, variant: 'vertical' };
    const mark = style({ ...q, part: 'mark', states: ['selected'] });
    const size = density === 'compact' ? 16 : 20;
    expect([mark.width, mark.height]).toEqual([size, size]);
    const line = style({ ...q, part: 'connector' });
    expect(line.width).toBe(t.stroke.hairline);
    expect(line.minWidth).toBe(0);
    expect(line.margin).toEqual({
      left: (density === 'compact' ? 6 : 8) + (size - t.stroke.hairline) / 2,
    });
    expect(style({ ...q, part: 'mark', states: ['checked'] }).bg).toBe(t.colors.accent);
    const trigger = style({ ...q, part: 'trigger', states: ['selected', 'focused'] });
    expect(trigger.edgeRules?.left?.width).toBe(trigger.focusRing?.inset);
    expect(trigger.edgeRules?.bottom).toBeNull();
    expect(
      style({ ...q, part: 'trigger', variant: 'horizontal', states: ['selected'] }).edgeRules
        ?.bottom?.color,
    ).toBe(t.colors.accent);
    expect(style({ ...q, part: 'trigger', states: ['disabled'] }).hover).toBeUndefined();
    expect(style({ ...q, part: 'label', states: ['disabled'] }).textColor).toBe(t.colors.disabled);
    expect(style({ ...q, part: 'step' }).hover).toBeUndefined();
  });
}
