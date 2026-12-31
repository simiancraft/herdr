import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { breadcrumbPrimitive, renderBreadcrumb } = await import(
  '../../../../src/lib/simian-herdr-ui/components/breadcrumb/breadcrumb.ts'
);
const { BREADCRUMB_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/breadcrumb/scene.ts'
);
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
  isNodeDisabled,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/breadcrumb', () => {
  test('renders navigation, list, listitem, soft links, 12px muted chevrons, and current subject without trailing chevron', () => {
    const tokens = resolveKitTokens();
    const view = mountKit((ctx) =>
      renderBreadcrumb(ctx, {
        id: 'bc-basic',
        items: [
          { id: 'root', label: 'Workspace' },
          { id: 'kit', label: 'UI Kit' },
          { id: 'subject', label: 'Breadcrumb' },
        ],
      }),
    );

    try {
      const root = view.root();
      expect(breadcrumbPrimitive.definitionName).toBe('breadcrumb');
      expect(roleOfNode(root)).toBe('navigation');
      expect(attrOfNode(root, 'aria-label')).toBe('Breadcrumb');
      expect(readLastCallArg(root, 'accessibility_label')).toBe('Breadcrumb');
      expect(findDuplicateIds(root)).toEqual([]);

      const lists = findNodesBySlot(root, 'breadcrumb-list');
      expect(lists.length).toBe(1);
      const list = lists[0];
      expect(list).toBeDefined();
      if (list !== undefined) {
        expect(roleOfNode(list)).toBe('list');
        expect(readLastCallArg(list, 'gap')).toBe(tokens.space.s4);
      }

      const items = findNodesBySlot(root, 'breadcrumb-item');
      expect(items.length).toBe(3);
      for (const item of items) {
        expect(roleOfNode(item)).toBe('listitem');
        expect(readLastCallArg(item, 'gap')).toBe(tokens.space.s4);
      }

      const links = findNodesBySlot(root, 'breadcrumb-link');
      expect(links.length).toBe(2);
      for (const link of links) {
        expect(roleOfNode(link)).toBe('link');
        expect(tabStopInfoOf(link)).toEqual({ tabIndex: 0, tabStop: true });
        expect(readLastCallArg(link, 'text_color')).toBe(tokens.colors.soft);
        expect(readLastCallArg(link, 'bg')).toBe(tokens.colors.plate);
      }

      const dividers = findNodesBySlot(root, 'breadcrumb-divider');
      expect(dividers.length).toBe(2);
      for (const divider of dividers) {
        expect(roleOfNode(divider)).toBe('presentation');
        expect(attrOfNode(divider, 'aria-hidden')).toBe('true');
        expect(collectNodeText(divider)).toEqual(['›']);
        expect(readLastCallArg(divider, 'text_color')).toBe(tokens.colors.muted);
        expect(readLastCallArg(divider, 'text_size')).toBe(12);
      }

      const finalItem = items[2];
      expect(finalItem).toBeDefined();
      if (finalItem !== undefined) {
        expect(findNodesBySlot(finalItem, 'breadcrumb-divider').length).toBe(0);
      }

      const currents = findNodesBySlot(root, 'breadcrumb-current');
      expect(currents.length).toBe(1);
      const current = currents[0];
      expect(current).toBeDefined();
      if (current !== undefined) {
        expect(attrOfNode(current, 'aria-current')).toBe('page');
        expect(collectNodeText(current)).toEqual(['Breadcrumb']);
        expect(readLastCallArg(current, 'text_color')).toBe(tokens.colors.foreground);
        expect(tabStopInfoOf(current)).toEqual({ tabIndex: null, tabStop: false });
      }

      expect(findNodesBySlot(root, 'breadcrumb-ellipsis').length).toBe(0);
    } finally {
      view.dispose();
    }
  });

  test('supports custom ariaLabel and explicit current overrides', () => {
    const view = mountKit((ctx) =>
      renderBreadcrumb(ctx, {
        id: 'bc-custom',
        ariaLabel: 'Document trail',
        items: [
          { id: 'a', label: 'Docs' },
          { id: 'b', label: 'Guides', current: true },
          { id: 'c', label: 'Appendix', current: false },
        ],
      }),
    );

    try {
      const root = view.root();
      expect(attrOfNode(root, 'aria-label')).toBe('Document trail');
      const currents = findNodesBySlot(root, 'breadcrumb-current');
      expect(currents.length).toBe(1);
      expect(currents[0]?.idName).toBe('bc-custom-current-b');

      const links = findNodesBySlot(root, 'breadcrumb-link');
      expect(links.map((n) => n.idName)).toEqual(['bc-custom-link-a', 'bc-custom-link-c']);
      expect(findNodesBySlot(root, 'breadcrumb-divider').length).toBe(2);
    } finally {
      view.dispose();
    }
  });

  test('activates ancestor links on click and Enter, ignores Space, and skips disabled ancestors', () => {
    const tokens = resolveKitTokens();
    const pressed: string[] = [];
    const selected: string[] = [];

    const view = mountKit((ctx) =>
      renderBreadcrumb(ctx, {
        id: 'bc-actions',
        onSelect: (item) => {
          selected.push(item.id);
        },
        items: [
          {
            id: 'root',
            label: 'Workspace',
            onPress: () => {
              pressed.push('root');
            },
          },
          {
            id: 'locked',
            label: 'Archived',
            disabled: true,
            onPress: () => {
              pressed.push('locked');
            },
          },
          {
            id: 'section',
            label: 'Modules',
            onPress: () => {
              pressed.push('section');
            },
          },
          {
            id: 'leaf',
            label: 'Editor',
            onPress: () => {
              pressed.push('leaf');
            },
          },
        ],
      }),
    );

    try {
      const disabledLink = findNodeById(view.root(), 'bc-actions-link-locked');
      expect(disabledLink).not.toBeNull();
      if (disabledLink !== null) {
        expect(isNodeDisabled(disabledLink)).toBe(true);
        expect(tabStopInfoOf(disabledLink)).toEqual({ tabIndex: null, tabStop: false });
        expect(readLastCallArg(disabledLink, 'text_color')).toBe(tokens.colors.disabled);
        expect(collectNodeText(disabledLink)).toEqual(['Archived']);
      }

      const stops = view.tabStops().map((n) => n.idName);
      expect(stops).toEqual(['bc-actions-link-root', 'bc-actions-link-section']);

      view.click('bc-actions-link-root');
      expect(pressed).toEqual(['root']);
      expect(selected).toEqual(['root']);

      view.click('bc-actions-link-locked');
      view.click('bc-actions-current-leaf');
      expect(pressed).toEqual(['root']);

      view.focus('bc-actions-link-section');
      view.pressKey('Space');
      expect(pressed).toEqual(['root']);

      view.pressKey('Enter');
      expect(pressed).toEqual(['root', 'section']);
      expect(selected).toEqual(['root', 'section']);
    } finally {
      view.dispose();
    }
  });

  test('renders warm inset focusRing on only one focused link at a time', () => {
    const tokens = resolveKitTokens();
    const interactive = mountKit((ctx) =>
      renderBreadcrumb(ctx, {
        id: 'bc-focus',
        items: [
          { id: 'one', label: 'One' },
          { id: 'two', label: 'Two' },
          { id: 'three', label: 'Three' },
        ],
      }),
    );

    try {
      expect(findNodeById(interactive.root(), 'bc-focus-link-one-focus-ring')).toBeNull();
      expect(findNodeById(interactive.root(), 'bc-focus-link-two-focus-ring')).toBeNull();

      interactive.focus('bc-focus-link-one');
      const ringOne = findNodeById(interactive.root(), 'bc-focus-link-one-focus-ring');
      expect(ringOne).not.toBeNull();
      if (ringOne !== null) {
        expect(readLastCallArg(ringOne, 'border_color')).toBe(tokens.colors.focusRing);
        expect(readLastCallArg(ringOne, 'border')).toBe(tokens.stroke.focusFrame);
      }
      expect(findNodeById(interactive.root(), 'bc-focus-link-two-focus-ring')).toBeNull();

      interactive.tab();
      expect(findNodeById(interactive.root(), 'bc-focus-link-one-focus-ring')).toBeNull();
      expect(findNodeById(interactive.root(), 'bc-focus-link-two-focus-ring')).not.toBeNull();
    } finally {
      interactive.dispose();
    }

    const staticMultiFocus = mountKit((ctx) =>
      renderBreadcrumb(ctx, {
        id: 'bc-static-focus',
        items: [
          { id: 'first', label: 'First', focused: true },
          { id: 'second', label: 'Second', focused: true },
          { id: 'current', label: 'Current' },
        ],
      }),
    );

    try {
      expect(
        findNodeById(staticMultiFocus.root(), 'bc-static-focus-link-first-focus-ring'),
      ).not.toBeNull();
      expect(
        findNodeById(staticMultiFocus.root(), 'bc-static-focus-link-second-focus-ring'),
      ).toBeNull();
    } finally {
      staticMultiFocus.dispose();
    }
  });

  test('collapses middle ancestors into an ellipsis with tooltip when items exceed maxItems', () => {
    const deepItems = [
      { id: 'root', label: 'Workspace' },
      { id: 'area', label: 'Architecture' },
      { id: 'subsystem', label: 'Storage Engine' },
      { id: 'cluster', label: 'Replication' },
      { id: 'current', label: 'Active Ledger' },
    ];

    const collapsedFour = mountKit((ctx) =>
      renderBreadcrumb(ctx, {
        id: 'bc-collapse-4',
        items: deepItems,
        maxItems: 4,
      }),
    );

    try {
      const root = collapsedFour.root();
      expect(findDuplicateIds(root)).toEqual([]);
      expect(findNodesBySlot(root, 'breadcrumb-item').length).toBe(4);
      expect(
        findNodesBySlot(root, 'breadcrumb-link').map((n) => collectNodeText(n).join('')),
      ).toEqual(['Workspace', 'Replication']);
      expect(
        findNodesBySlot(root, 'breadcrumb-current').map((n) => collectNodeText(n).join('')),
      ).toEqual(['Active Ledger']);

      const ellipses = findNodesBySlot(root, 'breadcrumb-ellipsis');
      expect(ellipses.length).toBe(1);
      const ellipsis = ellipses[0];
      expect(ellipsis).toBeDefined();
      if (ellipsis !== undefined) {
        expect(collectNodeText(ellipsis)).toEqual(['…']);
        expect(ellipsis.tooltipText).toBe('Architecture › Storage Engine');
        expect(attrOfNode(ellipsis, 'aria-label')).toContain('Architecture');
        expect(attrOfNode(ellipsis, 'aria-label')).toContain('Storage Engine');
      }
      expect(findNodesBySlot(root, 'breadcrumb-divider').length).toBe(3);
    } finally {
      collapsedFour.dispose();
    }

    const collapsedThree = mountKit((ctx) =>
      renderBreadcrumb(ctx, {
        id: 'bc-collapse-3',
        items: deepItems,
        maxItems: 3,
      }),
    );

    try {
      const root = collapsedThree.root();
      expect(findNodesBySlot(root, 'breadcrumb-item').length).toBe(3);
      expect(
        findNodesBySlot(root, 'breadcrumb-link').map((n) => collectNodeText(n).join('')),
      ).toEqual(['Workspace']);
      expect(
        findNodesBySlot(root, 'breadcrumb-current').map((n) => collectNodeText(n).join('')),
      ).toEqual(['Active Ledger']);
      const ellipsis = findNodesBySlot(root, 'breadcrumb-ellipsis')[0];
      expect(ellipsis?.tooltipText).toBe('Architecture › Storage Engine › Replication');
    } finally {
      collapsedThree.dispose();
    }

    const notCollapsed = mountKit((ctx) =>
      renderBreadcrumb(ctx, {
        id: 'bc-no-collapse',
        items: deepItems,
        maxItems: 5,
      }),
    );

    try {
      expect(findNodesBySlot(notCollapsed.root(), 'breadcrumb-ellipsis').length).toBe(0);
      expect(findNodesBySlot(notCollapsed.root(), 'breadcrumb-item').length).toBe(5);
    } finally {
      notCollapsed.dispose();
    }
  });

  test('applies compact (28px) and regular (32px) density heights', () => {
    const tokens = resolveKitTokens();
    const items = [
      { id: 'root', label: 'Fleet' },
      { id: 'leaf', label: 'Node' },
    ];

    const compactView = mountKit((ctx) =>
      renderBreadcrumb(ctx, {
        id: 'bc-compact',
        items,
        density: 'compact',
      }),
    );
    try {
      expect(readLastCallArg(compactView.root(), 'min_h')).toBe(tokens.density.compact.hitH);
      const link = findNodeById(compactView.root(), 'bc-compact-link-root');
      const current = findNodeById(compactView.root(), 'bc-compact-current-leaf');
      expect(link !== null ? readLastCallArg(link, 'min_h') : undefined).toBe(28);
      expect(current !== null ? readLastCallArg(current, 'min_h') : undefined).toBe(28);
    } finally {
      compactView.dispose();
    }

    const regularView = mountKit(
      (ctx) =>
        renderBreadcrumb(ctx, {
          id: 'bc-regular',
          items,
        }),
      { density: 'regular' },
    );
    try {
      expect(readLastCallArg(regularView.root(), 'min_h')).toBe(tokens.density.regular.hitH);
      const link = findNodeById(regularView.root(), 'bc-regular-link-root');
      const current = findNodeById(regularView.root(), 'bc-regular-current-leaf');
      expect(link !== null ? readLastCallArg(link, 'min_h') : undefined).toBe(32);
      expect(current !== null ? readLastCallArg(current, 'min_h') : undefined).toBe(32);
    } finally {
      regularView.dispose();
    }
  });

  test('syncs primitive options and renders every scene in BREADCRUMB_CATALOGUE_ENTRY without duplicate IDs', () => {
    const inst = breadcrumbPrimitive.create({
      id: 'bc-sync',
      items: [
        { id: 'a', label: 'Alpha' },
        { id: 'b', label: 'Beta' },
        { id: 'c', label: 'Gamma' },
        { id: 'd', label: 'Delta' },
      ],
    });
    expect(inst.api.getItems().length).toBe(4);
    expect(inst.api.getCollapsedItems().length).toBe(0);
    expect(inst.part('ellipsis').present).toBe(false);

    inst.setOptions({
      id: 'bc-sync',
      items: [
        { id: 'a', label: 'Alpha' },
        { id: 'b', label: 'Beta' },
        { id: 'c', label: 'Gamma' },
        { id: 'd', label: 'Delta' },
      ],
      maxItems: 3,
    });
    expect(inst.api.getCollapsedItems().map((i) => i.id)).toEqual(['b', 'c']);
    expect(inst.part('ellipsis').present).toBe(true);
    expect(inst.api.activate('a')).toBe(true);
    expect(inst.api.getLastActivatedId()).toBe('a');
    expect(inst.api.activate('d')).toBe(false);
    inst.destroy();

    for (const scene of BREADCRUMB_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      try {
        expect(view.root().childNodes.length).toBeGreaterThan(0);
        expect(findDuplicateIds(view.root())).toEqual([]);
      } finally {
        view.dispose();
      }
    }
  });
});
