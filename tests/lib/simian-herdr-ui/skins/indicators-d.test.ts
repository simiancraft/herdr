import { expect, test } from 'bun:test';
import type { SkinStyleQuery } from '../../../../src/lib/simian-herdr-ui/skins/contract.ts';
import { setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();
const { defineSkin, resolvePartStyle } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/contract.ts'
);
const { resizable } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/resizable.ts'
);
const { timeline } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/timeline.ts'
);
const { simianSpaceTokens, HEADING_FONT } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/tokens.ts'
);
const tokens = simianSpaceTokens();
const skin = defineSkin({ name: 'layout', components: { resizable, timeline } });
const style = (q: SkinStyleQuery) => resolvePartStyle(skin, tokens, q);

for (const density of ['compact', 'regular'] as const) {
  const compact = density === 'compact';
  for (const variant of ['horizontal', 'vertical'] as const) {
    test(`${density} ${variant} split reserves its handle and isolates focus`, () => {
      const q = { component: 'resizable', density, variant };
      const axis = variant === 'horizontal' ? 'width' : 'height';
      const cross = variant === 'horizontal' ? 'height' : 'width';
      const handle = style({
        ...q,
        part: 'handle',
        variant: `${variant}-${density}`,
        states: ['focused'],
      });
      expect(handle[axis]).toBe(compact ? 10 : 12);
      expect(handle[cross]).toBe('full');
      expect(handle.focusRing?.frameColor).toBe(tokens.colors.focusRing);
      expect(style({ ...q, part: 'line' })[axis]).toBe(1);
      for (const part of ['firstPane', 'secondPane']) {
        const pane = style({ ...q, part, states: ['focused'] });
        expect(pane[axis]).toBe(0);
        expect(pane.focusRing).toBeUndefined();
        expect(pane.overflowHidden).toBe(true);
      }
      const grip = { ...q, part: 'grip' };
      expect(style(grip)[axis]).toBe(2);
      expect(style(grip)[cross]).toBe(20);
      expect(style({ ...grip, states: ['highlighted'] }).bg).toBe(tokens.colors.foreground);
      expect(style({ ...grip, states: ['active', 'highlighted'] }).bg).toBe(tokens.colors.accent);
      expect(style({ ...grip, states: ['pressed', 'disabled'] }).bg).toBe(tokens.colors.disabled);
    });
  }
  test(`${density} timeline aligns timestamps and nodes with the first title line`, () => {
    const q = { component: 'timeline', density };
    const timestamp = style({ ...q, part: 'timestamp' });
    const title = style({ ...q, part: 'title' });
    const entry = style({ ...q, part: 'entry' });
    const rail = style({ ...q, part: 'rail' });
    const node = style({ ...q, part: 'node', tone: 'warning' });
    const center = (compact ? 6 : 8) + Number(title.lineHeight) / 2;
    expect(title.fontFamily).toBe(HEADING_FONT);
    expect(timestamp.fontFamily).toBeUndefined();
    expect(timestamp.justifyContent).toBe('end');
    expect(timestamp.width).toBe(style({ ...q, part: 'timestamp', variant: 'unreported' }).width);
    expect(entry.padding).toMatchObject({ y: compact ? 6 : 8 });
    expect(timestamp.padding).toEqual({ top: center - Number(timestamp.lineHeight) / 2 });
    expect(node.height).toBe(compact ? 8 : 10);
    expect(node.bg).toBe(tokens.colors.warning);
    expect(rail.padding).toEqual({ top: center - Number(node.height) / 2 });
    expect(style({ ...q, part: 'spine' }).width).toBe(1);
  });
}
test('timeline keeps selection outside focus and leaves passive entries quiet', () => {
  const q = { component: 'timeline', part: 'entry' };
  const selected = style({ ...q, variant: 'interactive', states: ['selected', 'focused', 'busy'] });
  expect(selected.edgeRules?.left?.color).toBe(tokens.colors.accent);
  expect(selected.focusRing?.inset).toBe(selected.edgeRules?.left?.width);
  expect(selected.pendingIndicator?.staticMark).toBe('…');
  expect(selected.hover?.bg).toBe(tokens.colors.selectedHover);
  expect(style({ ...q, variant: 'passive', states: ['selected'] }).hover).toBeUndefined();
  expect(
    style({ ...q, variant: 'interactive', states: ['selected', 'disabled'] }).active,
  ).toBeUndefined();
});
