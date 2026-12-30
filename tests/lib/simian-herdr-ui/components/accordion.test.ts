import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { accordionPrimitive, createAccordionController, renderAccordion } = await import(
  '../../../../src/lib/simian-herdr-ui/components/accordion/accordion.ts'
);
const { ACCORDION_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/accordion/scene.ts'
);
const { checkPattern } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/check-pattern.ts'
);
const { attrOfNode, findNodeById, findNodesBySlot } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

describe('components/accordion', () => {
  test('passes WAI-ARIA accordion pattern check in single collapsible and multiple modes', () => {
    const singleView = mountKit((ctx) =>
      renderAccordion(ctx, {
        id: 'acc-single',
        defaultValue: ['a'],
        items: [
          { value: 'a', title: 'Overview', content: 'Overview body' },
          { value: 'b', title: 'Metrics', content: 'Metrics body' },
          { value: 'c', title: 'Logs', content: 'Logs body' },
        ],
      }),
    );
    checkPattern(singleView, 'accordion');
    singleView.dispose();

    const multiView = mountKit((ctx) =>
      renderAccordion(ctx, {
        id: 'acc-multi',
        multiple: true,
        defaultValue: ['a', 'c'],
        items: [
          { value: 'a', title: 'Overview', content: 'Overview body' },
          { value: 'b', title: 'Metrics', content: 'Metrics body' },
          { value: 'c', title: 'Logs', content: 'Logs body' },
        ],
      }),
    );
    checkPattern(multiView, 'accordion');
    expect(findNodesBySlot(multiView.root(), 'accordion-panel').length).toBe(2);
    multiView.dispose();
  });

  test('skips disabled triggers during ArrowDown/ArrowUp navigation and locks sole item when collapsible=false', () => {
    const controller = createAccordionController();
    const view = mountKit((ctx) =>
      renderAccordion(ctx, {
        id: 'acc-nav',
        collapsible: false,
        defaultValue: ['first'],
        controller,
        items: [
          { value: 'first', title: 'First', content: 'First panel' },
          { value: 'mid', title: 'Middle (Disabled)', content: 'Middle panel', disabled: true },
          { value: 'last', title: 'Last', content: 'Last panel' },
        ],
      }),
    );

    try {
      const firstTrig = findNodeById(view.root(), 'acc-nav-trigger-first');
      expect(firstTrig).not.toBeNull();
      if (firstTrig === null) return;
      expect(attrOfNode(firstTrig, 'aria-expanded')).toBe('true');
      expect(attrOfNode(firstTrig, 'aria-disabled')).toBe('true');

      view.click('acc-nav-trigger-first');
      expect(findNodeById(view.root(), 'acc-nav-panel-first')).not.toBeNull();

      view.focus('acc-nav-trigger-first');
      view.pressKey('ArrowDown');
      expect(view.focusedId()).toBe('acc-nav-trigger-last');

      view.pressKey('Enter');
      expect(findNodeById(view.root(), 'acc-nav-panel-first')).toBeNull();
      expect(findNodeById(view.root(), 'acc-nav-panel-last')).not.toBeNull();

      controller.call((api) => api.open('first'));
      view.rerender();
      expect(findNodeById(view.root(), 'acc-nav-panel-first')).not.toBeNull();
      expect(accordionPrimitive.definitionName).toBe('accordion');
    } finally {
      view.dispose();
    }
  });

  test('renders every scene in ACCORDION_CATALOGUE_ENTRY cleanly', () => {
    for (const scene of ACCORDION_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      view.dispose();
    }
  });
});
