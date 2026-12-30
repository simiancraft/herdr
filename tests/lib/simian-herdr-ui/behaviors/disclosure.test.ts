import { describe, expect, test } from 'bun:test';
import {
  type AccordionDisclosureOptions,
  type AccordionDisclosureStateSlice,
  type AccordionItemConfig,
  createAccordionDisclosure,
  createDisclosure,
  initialAccordionDisclosureState,
  initialDisclosureState,
  type SingleDisclosureOptions,
  type SingleDisclosureStateSlice,
  syncAccordionDisclosureState,
  syncDisclosureState,
} from '../../../../src/lib/simian-herdr-ui/behaviors/disclosure.ts';
import { createStore } from '../../../../src/lib/simian-herdr-ui/store.ts';

function makeAccordionHarness(
  initialOpts: AccordionDisclosureOptions,
  items: ReadonlyMap<string, AccordionItemConfig>,
) {
  let opts = initialOpts;
  const store = createStore<AccordionDisclosureStateSlice>(initialAccordionDisclosureState(opts));
  const behavior = createAccordionDisclosure({
    store,
    options: () => opts,
    isControlled: (key) => key === 'value' && opts.value !== undefined,
    partProps: <P>(_slot: string, key = '') => items.get(key) as P | undefined,
    partsOf: () =>
      [...items.keys()].map((key, order) => ({
        slot: 'item',
        key,
        props: items.get(key) ?? {},
        order,
      })),
  });
  return {
    store,
    behavior,
    setOptions: (next: AccordionDisclosureOptions) => {
      opts = next;
      store.set(syncAccordionDisclosureState(next));
    },
  };
}

describe('behaviors/disclosure', () => {
  test('single disclosure opens, closes, toggles, and respects disabled flag', () => {
    const opts: SingleDisclosureOptions = { defaultOpen: false };
    const store = createStore<SingleDisclosureStateSlice>(initialDisclosureState(opts));
    const disc = createDisclosure({
      store,
      options: () => opts,
      isControlled: () => false,
    });

    expect(disc.isOpen()).toBe(false);
    expect(disc.open()).toBe(true);
    expect(disc.isOpen()).toBe(true);
    expect(disc.toggle()).toBe(true);
    expect(disc.isOpen()).toBe(false);

    store.set(syncDisclosureState({ open: true, disabled: true }));
    expect(disc.isOpen()).toBe(true);
    expect(disc.toggle()).toBe(false);
  });

  test('accordion handles single collapsible, non-collapsible locked, multiple, openAll/closeAll, and per-item cancel', () => {
    let cancelBeta = false;
    const items = new Map<string, AccordionItemConfig>([
      ['alpha', { value: 'alpha' }],
      [
        'beta',
        {
          value: 'beta',
          onOpenChange: (_open, details) => {
            if (cancelBeta) details.cancel();
          },
        },
      ],
      ['gamma', { value: 'gamma', disabled: true }],
    ]);

    const h = makeAccordionHarness({ defaultValue: ['alpha'], collapsible: false }, items);
    expect(h.behavior.getValue()).toEqual(['alpha']);
    expect(h.behavior.isLockedOpen('alpha')).toBe(true);
    expect(h.behavior.close('alpha')).toBe(false);
    expect(h.behavior.toggle('alpha')).toBe(false);

    cancelBeta = true;
    expect(h.behavior.open('beta')).toBe(false);
    expect(h.behavior.getValue()).toEqual(['alpha']);

    cancelBeta = false;
    expect(h.behavior.open('beta')).toBe(true);
    expect(h.behavior.getValue()).toEqual(['beta']);
    expect(h.behavior.open('gamma')).toBe(false);

    h.setOptions({ multiple: true, collapsible: true });
    expect(h.behavior.openAll([])).toBe(true);
    expect(h.behavior.getValue()).toEqual(['beta', 'alpha']);
    expect(h.behavior.closeAll()).toBe(true);
    expect(h.behavior.getValue()).toEqual([]);
  });
});
