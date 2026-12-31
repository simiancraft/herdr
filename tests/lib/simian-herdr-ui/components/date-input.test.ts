import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { createDateInputController, dateInputPrimitive, renderDateInput } = await import(
  '../../../../src/lib/simian-herdr-ui/components/date-input/date-input.ts'
);
const { DATE_INPUT_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/date-input/scene.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  findNodesByRole,
  findNodesBySlot,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/date-input', () => {
  test('identifies ONLY the specific invalid segment(s) for 2026-02-30 and 2026-14-10', () => {
    const badDay = mountKit((ctx) => renderDateInput(ctx, { id: 'di-day', value: '2026-02-30' }));
    const y1 = findNodeById(badDay.root(), 'di-day-segment-year');
    const m1 = findNodeById(badDay.root(), 'di-day-segment-month');
    const d1 = findNodeById(badDay.root(), 'di-day-segment-day');
    expect(y1 !== null && attrOfNode(y1, 'aria-invalid')).toBeUndefined();
    expect(m1 !== null && attrOfNode(m1, 'aria-invalid')).toBeUndefined();
    expect(d1 !== null && attrOfNode(d1, 'aria-invalid')).toBe('true');
    expect(d1 !== null && attrOfNode(d1, 'data-invalid')).toBe('');
    expect(collectNodeText(badDay.root()).join(' ')).toContain('Day must be between 01 and 28');
    badDay.dispose();

    const badMonth = mountKit((ctx) =>
      renderDateInput(ctx, { id: 'di-month', value: '2026-14-10' }),
    );
    const y2 = findNodeById(badMonth.root(), 'di-month-segment-year');
    const m2 = findNodeById(badMonth.root(), 'di-month-segment-month');
    const d2 = findNodeById(badMonth.root(), 'di-month-segment-day');
    expect(y2 !== null && attrOfNode(y2, 'aria-invalid')).toBeUndefined();
    expect(m2 !== null && attrOfNode(m2, 'aria-invalid')).toBe('true');
    expect(d2 !== null && attrOfNode(d2, 'aria-invalid')).toBeUndefined();
    expect(collectNodeText(badMonth.root()).join(' ')).toContain('Month must be between 01 and 12');
    badMonth.dispose();
  });

  test('supports roving focus, ArrowUp/ArrowDown stepping, digit typing with auto-advance, Backspace clearing, cancelable onValueChange, and controller', () => {
    const controller = createDateInputController();
    const seen: string[] = [];
    let cancelNext = false;

    const view = mountKit((ctx) =>
      renderDateInput(ctx, {
        id: 'di-kbd',
        defaultValue: '2026-02-28',
        clearable: true,
        controller,
        onValueChange: (val, details) => {
          if (cancelNext) {
            details.cancel();
            return;
          }
          seen.push(val);
        },
      }),
    );

    try {
      expect(findNodesByRole(view.root(), ['spinbutton']).length).toBe(3);
      expect(findNodesBySlot(view.root(), 'date-input-literal').length).toBe(2);

      view.focus('di-kbd-segment-year');
      view.pressKey('ArrowUp');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2027-02-28');

      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('di-kbd-segment-month');

      view.pressKey('5');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2027-05-28');
      expect(view.focusedId()).toBe('di-kbd-segment-day');

      view.pressKey('1');
      view.pressKey('4');
      expect(attrOfNode(view.root(), 'data-value')).toBe('2027-05-14');

      view.pressKey('Backspace');
      const dayAfterClear = findNodeById(view.root(), 'di-kbd-segment-day');
      expect(dayAfterClear !== null && attrOfNode(dayAfterClear, 'aria-valuetext')).toBe('DD');
      expect(dayAfterClear !== null && attrOfNode(dayAfterClear, 'aria-invalid')).toBe('true');

      cancelNext = true;
      view.pressKey('ArrowUp');
      expect(
        dayAfterClear !== null &&
          attrOfNode(
            findNodeById(view.root(), 'di-kbd-segment-day') ?? dayAfterClear,
            'aria-valuetext',
          ),
      ).toBe('DD');
      cancelNext = false;

      view.click('di-kbd-clear');
      expect(attrOfNode(view.root(), 'data-value')).toBe('');

      controller.call((api) => api.setValue('2026-02-30'));
      view.rerender();
      expect(controller.call((api) => api.getValidation().invalidSegments)).toEqual(['day']);
      expect(seen.length).toBeGreaterThanOrEqual(4);
      expect(dateInputPrimitive.definitionName).toBe('date-input');
    } finally {
      view.dispose();
    }
  });

  test('enforces min/max bounds and blocks edits when readOnly or disabled', () => {
    const bounded = mountKit((ctx) =>
      renderDateInput(ctx, {
        id: 'di-bounds',
        value: '2025-12-31',
        min: '2026-01-01',
      }),
    );
    expect(attrOfNode(bounded.root(), 'aria-invalid')).toBe('true');
    expect(collectNodeText(bounded.root()).join(' ')).toContain('2026-01-01');
    bounded.dispose();

    const ro = mountKit((ctx) =>
      renderDateInput(ctx, { id: 'di-ro', value: '2026-06-15', readOnly: true }),
    );
    ro.focus('di-ro-segment-year');
    ro.pressKey('ArrowUp');
    expect(attrOfNode(ro.root(), 'data-value')).toBe('2026-06-15');
    ro.dispose();

    const dis = mountKit((ctx) =>
      renderDateInput(ctx, { id: 'di-dis', value: '2026-06-15', disabled: true }),
    );
    expect(attrOfNode(dis.root(), 'aria-disabled')).toBe('true');
    dis.dispose();
  });

  test('renders every scene in DATE_INPUT_CATALOGUE_ENTRY cleanly with unique IDs', () => {
    for (const scene of DATE_INPUT_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
