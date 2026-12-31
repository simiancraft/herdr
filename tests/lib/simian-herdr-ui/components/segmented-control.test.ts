import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { SEGMENTED_CONTROL_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/segmented-control/scene.ts'
);
const { createSegmentedControlController, renderSegmentedControl, segmentedControlPrimitive } =
  await import(
    '../../../../src/lib/simian-herdr-ui/components/segmented-control/segmented-control.ts'
  );
const {
  attrOfNode,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
  gpuiRoleOfNode,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/segmented-control', () => {
  test('renders radiogroup and radio semantics, dividers, glyphs, and single roving tab stop', () => {
    const view = mountKit((ctx) =>
      renderSegmentedControl(ctx, {
        id: 'seg-basic',
        ariaLabel: 'View mode',
        defaultValue: 'list',
        items: [
          { value: 'grid', label: 'Grid', glyphText: '▦' },
          { value: 'list', label: 'List', glyphText: '☰' },
          { value: 'split', label: 'Split' },
        ],
      }),
    );

    try {
      const root = view.root();
      expect(roleOfNode(root)).toBe('radiogroup');
      expect(gpuiRoleOfNode(root)).toBe('radio_group');
      expect(attrOfNode(root, 'aria-orientation')).toBe('horizontal');
      expect(attrOfNode(root, 'aria-label')).toBe('View mode');

      const segments = findNodesBySlot(root, 'segmented-control-segment');
      expect(segments.length).toBe(3);
      expect(findNodesBySlot(root, 'segmented-control-divider').length).toBe(2);
      expect(findNodesBySlot(root, 'segmented-control-glyph').length).toBe(2);
      expect(findNodesBySlot(root, 'segmented-control-label').length).toBe(3);

      const gridSeg = findNodeById(root, 'seg-basic-segment-grid');
      const listSeg = findNodeById(root, 'seg-basic-segment-list');
      const splitSeg = findNodeById(root, 'seg-basic-segment-split');
      expect(gridSeg).not.toBeNull();
      expect(listSeg).not.toBeNull();
      expect(splitSeg).not.toBeNull();
      if (gridSeg === null || listSeg === null || splitSeg === null) return;

      expect(roleOfNode(listSeg)).toBe('radio');
      expect(gpuiRoleOfNode(listSeg)).toBe('radio_button');
      expect(attrOfNode(gridSeg, 'aria-checked')).toBe('false');
      expect(attrOfNode(listSeg, 'aria-checked')).toBe('true');
      expect(attrOfNode(splitSeg, 'aria-checked')).toBe('false');
      expect(attrOfNode(gridSeg, 'aria-posinset')).toBe('1');
      expect(attrOfNode(listSeg, 'aria-posinset')).toBe('2');
      expect(attrOfNode(splitSeg, 'aria-posinset')).toBe('3');
      expect(attrOfNode(listSeg, 'aria-setsize')).toBe('3');

      expect(tabStopInfoOf(gridSeg)).toEqual({ tabIndex: -1, tabStop: false });
      expect(tabStopInfoOf(listSeg)).toEqual({ tabIndex: 0, tabStop: true });
      expect(tabStopInfoOf(splitSeg)).toEqual({ tabIndex: -1, tabStop: false });
      expect(view.tabStops().map((n) => n.idName)).toEqual(['seg-basic-segment-list']);
      expect(segmentedControlPrimitive.definitionName).toBe('segmented-control');
    } finally {
      view.dispose();
    }
  });

  test('supports click and Space selection, plus ArrowRight, ArrowLeft, Home, and End skipping disabled segments', () => {
    const changes: Array<{ value: string; reason: string; source: string }> = [];
    const view = mountKit((ctx) =>
      renderSegmentedControl(ctx, {
        id: 'seg-nav',
        ariaLabel: 'Channel',
        defaultValue: 'alpha',
        onValueChange: (value, details) => {
          changes.push({ value, reason: details.reason, source: details.source });
        },
        items: [
          { value: 'alpha', label: 'Alpha' },
          { value: 'beta', label: 'Beta', disabled: true },
          { value: 'gamma', label: 'Gamma' },
          { value: 'delta', label: 'Delta' },
        ],
      }),
    );

    try {
      const beta = findNodeById(view.root(), 'seg-nav-segment-beta');
      expect(beta).not.toBeNull();
      if (beta !== null) {
        expect(attrOfNode(beta, 'aria-disabled')).toBe('true');
        expect(tabStopInfoOf(beta)).toEqual({ tabIndex: -1, tabStop: false });
      }

      view.click('seg-nav-segment-beta');
      expect(checkedAttr(view.root(), 'seg-nav-segment-alpha')).toBe('true');

      view.focus('seg-nav-segment-alpha');
      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('seg-nav-segment-gamma');
      expect(checkedAttr(view.root(), 'seg-nav-segment-gamma')).toBe('true');
      expect(view.tabStops().map((n) => n.idName)).toEqual(['seg-nav-segment-gamma']);

      view.pressKey('End');
      expect(view.focusedId()).toBe('seg-nav-segment-delta');
      expect(checkedAttr(view.root(), 'seg-nav-segment-delta')).toBe('true');

      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('seg-nav-segment-alpha');
      expect(checkedAttr(view.root(), 'seg-nav-segment-alpha')).toBe('true');

      view.pressKey('ArrowLeft');
      expect(view.focusedId()).toBe('seg-nav-segment-delta');
      expect(checkedAttr(view.root(), 'seg-nav-segment-delta')).toBe('true');

      view.pressKey('Home');
      expect(view.focusedId()).toBe('seg-nav-segment-alpha');
      expect(checkedAttr(view.root(), 'seg-nav-segment-alpha')).toBe('true');

      view.click('seg-nav-segment-gamma');
      expect(checkedAttr(view.root(), 'seg-nav-segment-gamma')).toBe('true');

      view.focus('seg-nav-segment-delta');
      view.pressKey('Space');
      expect(checkedAttr(view.root(), 'seg-nav-segment-delta')).toBe('true');

      expect(changes).toEqual([
        { value: 'gamma', reason: 'list-navigation', source: 'keyboard' },
        { value: 'delta', reason: 'list-navigation', source: 'keyboard' },
        { value: 'alpha', reason: 'list-navigation', source: 'keyboard' },
        { value: 'delta', reason: 'list-navigation', source: 'keyboard' },
        { value: 'alpha', reason: 'list-navigation', source: 'keyboard' },
        { value: 'gamma', reason: 'item-press', source: 'pointer' },
        { value: 'delta', reason: 'item-press', source: 'keyboard' },
      ]);
    } finally {
      view.dispose();
    }
  });

  test('supports readOnly focus movement, controlled mode, cancel(), and controller API', () => {
    const readOnlyView = mountKit((ctx) =>
      renderSegmentedControl(ctx, {
        id: 'seg-ro',
        defaultValue: 'one',
        readOnly: true,
        items: [
          { value: 'one', label: 'One' },
          { value: 'two', label: 'Two' },
        ],
      }),
    );

    try {
      readOnlyView.focus('seg-ro-segment-one');
      readOnlyView.pressKey('ArrowRight');
      expect(readOnlyView.focusedId()).toBe('seg-ro-segment-two');
      const oneNode = findNodeById(readOnlyView.root(), 'seg-ro-segment-one');
      const twoNode = findNodeById(readOnlyView.root(), 'seg-ro-segment-two');
      expect(oneNode !== null ? attrOfNode(oneNode, 'aria-checked') : undefined).toBe('true');
      expect(twoNode !== null ? attrOfNode(twoNode, 'aria-checked') : undefined).toBe('false');
    } finally {
      readOnlyView.dispose();
    }

    let controlledValue = 'day';
    let allowChange = false;
    const controller = createSegmentedControlController();
    const observed: string[] = [];

    const controlledView = mountKit((ctx) =>
      renderSegmentedControl(ctx, {
        id: 'seg-ctrl',
        value: controlledValue,
        controller,
        onValueChange: (next, details) => {
          observed.push(next);
          if (!allowChange) {
            details.cancel();
            return;
          }
          controlledValue = next;
        },
        items: [
          { value: 'day', label: 'Day' },
          { value: 'week', label: 'Week' },
          { value: 'month', label: 'Month' },
        ],
      }),
    );

    try {
      controlledView.click('seg-ctrl-segment-week');
      controlledView.rerender();
      const dayAfterCancel = findNodeById(controlledView.root(), 'seg-ctrl-segment-day');
      const weekAfterCancel = findNodeById(controlledView.root(), 'seg-ctrl-segment-week');
      expect(dayAfterCancel !== null ? attrOfNode(dayAfterCancel, 'aria-checked') : undefined).toBe(
        'true',
      );
      expect(
        weekAfterCancel !== null ? attrOfNode(weekAfterCancel, 'aria-checked') : undefined,
      ).toBe('false');

      allowChange = true;
      const accepted = controller.call((api) => api.select('month'));
      expect(accepted).toBe(true);
      controlledView.rerender();
      const monthAfterAccept = findNodeById(controlledView.root(), 'seg-ctrl-segment-month');
      expect(
        monthAfterAccept !== null ? attrOfNode(monthAfterAccept, 'aria-checked') : undefined,
      ).toBe('true');
      expect(observed).toEqual(['week', 'month']);
    } finally {
      controlledView.dispose();
    }
  });

  test('renders every scene cleanly without duplicate IDs or width shift on focus', () => {
    for (const scene of SEGMENTED_CONTROL_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      try {
        expect(view.root().childNodes.length).toBeGreaterThan(0);
        expect(findDuplicateIds(view.root())).toEqual([]);
      } finally {
        view.dispose();
      }
    }

    const focusView = mountKit((ctx) =>
      renderSegmentedControl(ctx, {
        id: 'seg-width-check',
        defaultValue: 'extended',
        items: [
          { value: 'short', label: 'Brief' },
          { value: 'extended', label: 'Extended Telemetry Diagnostics Channel' },
          { value: 'end', label: 'Raw' },
        ],
      }),
    );

    try {
      const before = findNodeById(focusView.root(), 'seg-width-check-segment-extended');
      expect(before).not.toBeNull();
      const paddingBefore = before !== null ? readLastCallArg(before, 'px') : undefined;

      focusView.focus('seg-width-check-segment-extended');
      const after = findNodeById(focusView.root(), 'seg-width-check-segment-extended');
      expect(after).not.toBeNull();
      const paddingAfter = after !== null ? readLastCallArg(after, 'px') : undefined;
      expect(paddingAfter).toBe(paddingBefore);
      expect(
        findNodeById(focusView.root(), 'seg-width-check-segment-extended-focus-ring'),
      ).not.toBeNull();
    } finally {
      focusView.dispose();
    }

    const fullWidthView = mountKit((ctx) =>
      renderSegmentedControl(ctx, {
        id: 'seg-full',
        fullWidth: true,
        defaultValue: 'a',
        items: [
          { value: 'a', label: 'A' },
          { value: 'b', label: 'B' },
        ],
      }),
    );
    try {
      expect(attrOfNode(fullWidthView.root(), 'data-full-width')).toBe('');
      const segA = findNodeById(fullWidthView.root(), 'seg-full-segment-a');
      expect(segA !== null ? readLastCallArg(segA, 'flex_grow') : undefined).toBe(1);
    } finally {
      fullWidthView.dispose();
    }
  });
});

function checkedAttr(root: Parameters<typeof findNodeById>[0], id: string): string | undefined {
  const node = findNodeById(root, id);
  return node !== null ? attrOfNode(node, 'aria-checked') : undefined;
}
