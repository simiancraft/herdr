import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { TIME_INPUT_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/time-input/scene.ts'
);
const { createTimeInputController, renderTimeInput, timeInputPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/time-input/time-input.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  findNodesByRole,
  findNodesBySlot,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/time-input', () => {
  test('identifies ONLY the specific invalid segment for 26:15 (hour) and 14:75 (minute) with explicit unit badge', () => {
    const badHour = mountKit((ctx) =>
      renderTimeInput(ctx, { id: 'ti-hr', value: '26:15', unitLabel: '24h UTC' }),
    );
    const h1 = findNodeById(badHour.root(), 'ti-hr-segment-hour');
    const m1 = findNodeById(badHour.root(), 'ti-hr-segment-minute');
    expect(h1 !== null && attrOfNode(h1, 'aria-invalid')).toBe('true');
    expect(m1 !== null && attrOfNode(m1, 'aria-invalid')).toBeUndefined();
    expect(collectNodeText(badHour.root())).toContain('24h UTC');
    expect(collectNodeText(badHour.root()).join(' ')).toContain('Hour must be between 00 and 23');
    badHour.dispose();

    const badMinute = mountKit((ctx) =>
      renderTimeInput(ctx, { id: 'ti-min', value: '14:75', unitLabel: '24h' }),
    );
    const h2 = findNodeById(badMinute.root(), 'ti-min-segment-hour');
    const m2 = findNodeById(badMinute.root(), 'ti-min-segment-minute');
    expect(h2 !== null && attrOfNode(h2, 'aria-invalid')).toBeUndefined();
    expect(m2 !== null && attrOfNode(m2, 'aria-invalid')).toBe('true');
    expect(collectNodeText(badMinute.root()).join(' ')).toContain(
      'Minutes must be between 00 and 59',
    );
    badMinute.dispose();
  });

  test('supports 24-hour seconds, roving navigation, digit auto-advance, cancelable changes, and 12-hour AM/PM period toggles', () => {
    const controller = createTimeInputController();
    const seen: string[] = [];
    let cancelNext = false;

    const view = mountKit((ctx) =>
      renderTimeInput(ctx, {
        id: 'ti-12h',
        hourCycle: 12,
        includeSeconds: true,
        defaultValue: '09:30:05 AM',
        unitLabel: 'local',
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
      expect(findNodesByRole(view.root(), ['spinbutton']).length).toBe(4);
      expect(findNodesBySlot(view.root(), 'time-input-literal').length).toBe(2);
      expect(findNodesBySlot(view.root(), 'time-input-unit').length).toBe(1);

      view.focus('ti-12h-segment-hour');
      view.pressKey('ArrowUp');
      expect(attrOfNode(view.root(), 'data-value')).toBe('10:30:05 AM');

      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('ti-12h-segment-minute');

      view.pressKey('7');
      expect(attrOfNode(view.root(), 'data-value')).toBe('10:07:05 AM');
      expect(view.focusedId()).toBe('ti-12h-segment-second');

      view.pressKey('End');
      expect(view.focusedId()).toBe('ti-12h-segment-period');

      view.pressKey('p');
      expect(attrOfNode(view.root(), 'data-value')).toBe('10:07:05 PM');
      expect(controller.call((api) => api.getValidation().isoValue)).toBe('22:07:05');

      view.pressKey('Space');
      expect(attrOfNode(view.root(), 'data-value')).toBe('10:07:05 AM');

      view.pressKey('ArrowUp');
      expect(attrOfNode(view.root(), 'data-value')).toBe('10:07:05 PM');

      view.pressKey('a');
      expect(attrOfNode(view.root(), 'data-value')).toBe('10:07:05 AM');

      cancelNext = true;
      view.pressKey('p');
      expect(attrOfNode(view.root(), 'data-value')).toBe('10:07:05 AM');
      cancelNext = false;

      controller.call((api) => api.setValue('11:59:59 PM'));
      view.rerender();
      expect(controller.call((api) => api.getValidation().isoValue)).toBe('23:59:59');
      expect(seen.length).toBeGreaterThanOrEqual(6);
      expect(timeInputPrimitive.definitionName).toBe('time-input');
    } finally {
      view.dispose();
    }
  });

  test('blocks edits when readOnly or disabled while preserving displayed time and unit', () => {
    const ro = mountKit((ctx) =>
      renderTimeInput(ctx, { id: 'ti-ro', value: '08:15', unitLabel: 'UTC', readOnly: true }),
    );
    ro.focus('ti-ro-segment-hour');
    ro.pressKey('ArrowUp');
    expect(attrOfNode(ro.root(), 'data-value')).toBe('08:15');
    ro.dispose();

    const dis = mountKit((ctx) =>
      renderTimeInput(ctx, { id: 'ti-dis', value: '08:15', unitLabel: 'UTC', disabled: true }),
    );
    expect(attrOfNode(dis.root(), 'aria-disabled')).toBe('true');
    expect(collectNodeText(dis.root())).toContain('UTC');
    dis.dispose();
  });

  test('renders every scene in TIME_INPUT_CATALOGUE_ENTRY cleanly with unique IDs', () => {
    for (const scene of TIME_INPUT_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
