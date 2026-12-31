import { expect, test } from 'bun:test';
import type { SkinStyleQuery } from '../../../../src/lib/simian-herdr-ui/skins/contract.ts';
import { setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { avatar } = await import('../../../../src/lib/simian-herdr-ui/skins/simian-space/avatar.ts');
const { pagination } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/pagination.ts'
);
const { toolbar } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/toolbar.ts'
);
const skin = { name: 'simian-space', components: { avatar, pagination, toolbar } };
const { simianSpaceTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const t = simianSpaceTokens();
for (const density of ['compact', 'regular'] as const) {
  const m = t.density[density];
  const style = (q: SkinStyleQuery) => resolvePartStyle(skin, t, { ...q, density });
  test(`${density} avatar keeps the portrait and initial in one frame`, () => {
    const q = { component: 'avatar', variant: 'circle' };
    for (const part of ['image', 'fallback']) {
      const face = style({ ...q, part });
      expect(face.width).toBe('full');
      expect(face.height).toBe('full');
      expect(face.radius).toBe(t.radius.pill);
    }
    const frame = style({ ...q, part: 'root', states: ['disabled'] });
    expect(frame.width).toBe(m.discSize);
    expect(frame.height).toBe(m.discSize);
    const mark = style({ ...q, part: 'mark', tone: 'success' });
    expect(mark.inset).toEqual({ right: -t.space.s4, bottom: -t.space.s4 });
    expect(mark.bg).toBe(t.colors.success);
    expect(mark.borderColor).toBe(t.colors.well);
    expect(mark.width).toBe(m.discSize / 2);
    expect(style({ ...q, part: 'mark', size: 'xs' }).width).toBe(t.space.s8);
    expect(style({ ...q, part: 'root', size: 'lg' }).width).toBe(t.space.s32);
  });
  test(`${density} pagination preserves navigation targets and current page`, () => {
    const q = { component: 'pagination' };
    for (const part of ['previous', 'next']) {
      const edge = style({ ...q, part, states: ['disabled'] });
      expect(edge.width).toBe(m.hitH);
      expect(edge.height).toBe(m.hitH);
      expect(edge.hover).toBeUndefined();
    }
    expect(style({ ...q, part: 'caption' }).minWidth).toBe(80);
    const page = style({ ...q, part: 'page', states: ['selected', 'focused'] });
    expect(page.edgeRules?.bottom?.color).toBe(t.colors.accent);
    expect(page.focusRing?.inset).toBe(t.stroke.strong);
    expect(page.hover?.bg).toBe(t.colors.selectedHover);
    expect(page.active?.bg).toBe(t.colors.press);
  });
  for (const variant of ['horizontal', 'vertical'] as const) {
    test(`${density} ${variant} toolbar marks the selected child only`, () => {
      const q = { component: 'toolbar', variant };
      const vertical = variant === 'vertical';
      expect(style({ ...q, part: 'root' }).hover).toBeUndefined();
      expect(style({ ...q, part: 'separator' })[vertical ? 'height' : 'width']).toBe(
        t.stroke.hairline,
      );
      const item = style({ ...q, part: 'item', states: ['icon-only', 'selected', 'focused'] });
      expect(item.width).toBe(m.hitH);
      expect(item.height).toBe(m.hitH);
      expect(item.edgeRules?.[vertical ? 'left' : 'bottom']?.color).toBe(t.colors.accent);
      expect(item.focusRing?.frameColor).toBe(t.colors.focusRing);
      expect(style({ ...q, part: 'item', states: ['busy'] }).hover).toBeUndefined();
      expect(style({ ...q, part: 'icon' }).minWidth).toBe(
        style({ ...q, part: 'spinner' }).minWidth,
      );
    });
  }
}
