import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { renderButton } = await import(
  '../../../../src/lib/simian-herdr-ui/components/button/button.ts'
);
const { createListItemController, listItemPrimitive, renderListItem } = await import(
  '../../../../src/lib/simian-herdr-ui/components/list-item/list-item.ts'
);
const { LIST_ITEM_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/list-item/scene.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { resolveKitTokens, simianSpaceTokens } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/tokens.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/list-item', () => {
  test('illustrated rows retain selection and disabled behavior', () => {
    for (const disabled of [true, false]) {
      const view = mountKit((ctx) =>
        renderListItem(ctx, {
          id: 'illustrated',
          selectable: true,
          disabled,
          title: 'Orbit',
          subtitle: 'Read the relay status.',
          artwork: { src: 'mods/simian-space/galaxy.webp', alt: 'Orbit' },
        }),
      );
      try {
        view.click('illustrated-main');
        const main = findNodeById(view.root(), 'illustrated-main');
        if (!main) throw new Error('Missing row');
        expect(collectNodeText(main)).toContain('Read the relay status.');
        expect(attrOfNode(main, 'aria-current') === 'true').toBe(!disabled);
      } finally {
        view.dispose();
      }
    }
  });
  test('renders single-line (32/40) and two-line (48/56) rows with 14/16 glyph, 8px gap, and flexible content', () => {
    const tokens = resolveKitTokens();

    const singleCompact = mountKit((ctx) =>
      renderListItem(ctx, {
        id: 'li-sc',
        title: 'Compact Single',
        glyphText: '●',
        density: 'compact',
        interactive: true,
      }),
    );
    try {
      const root = singleCompact.root();
      const main = findNodeById(root, 'li-sc-main');
      const glyph = findNodeById(root, 'li-sc-glyph');
      const content = findNodeById(root, 'li-sc-content');
      expect(roleOfNode(root)).toBe('listitem');
      expect(readLastCallArg(root, 'min_h')).toBe(32);
      expect(main).not.toBeNull();
      expect(glyph).not.toBeNull();
      expect(content).not.toBeNull();
      if (main === null || glyph === null || content === null) return;
      expect(readLastCallArg(main, 'min_h')).toBe(32);
      expect(readLastCallArg(main, 'gap')).toBe(tokens.space.s8);
      expect(readLastCallArg(glyph, 'w')).toBe(14);
      expect(readLastCallArg(glyph, 'h')).toBe(14);
      expect(readLastCallArg(content, 'min_w')).toBe(0);
      expect(readLastCallArg(content, 'flex_grow')).toBe(1);
      expect(findNodesBySlot(root, 'list-item-subtitle')).toEqual([]);
      expect(findNodesBySlot(root, 'list-item-metadata')).toEqual([]);
      expect(findNodesBySlot(root, 'list-item-trailingAction')).toEqual([]);
      expect(findNodesBySlot(root, 'list-item-spinner')).toEqual([]);
      expect(listItemPrimitive.definitionName).toBe('list-item');
    } finally {
      singleCompact.dispose();
    }

    const singleRegular = mountKit((ctx) =>
      renderListItem(ctx, {
        id: 'li-sr',
        title: 'Regular Single',
        glyphText: '●',
        density: 'regular',
        interactive: true,
      }),
    );
    try {
      expect(readLastCallArg(singleRegular.root(), 'min_h')).toBe(40);
      const glyph = findNodeById(singleRegular.root(), 'li-sr-glyph');
      expect(glyph).not.toBeNull();
      if (glyph !== null) {
        expect(readLastCallArg(glyph, 'w')).toBe(16);
        expect(readLastCallArg(glyph, 'h')).toBe(16);
      }
    } finally {
      singleRegular.dispose();
    }

    const twoCompact = mountKit((ctx) =>
      renderListItem(ctx, {
        id: 'li-tc',
        title: 'Compact Two-Line',
        subtitle: 'Secondary line',
        density: 'compact',
        interactive: true,
      }),
    );
    try {
      expect(readLastCallArg(twoCompact.root(), 'min_h')).toBe(48);
      const main = findNodeById(twoCompact.root(), 'li-tc-main');
      expect(main !== null ? readLastCallArg(main, 'min_h') : undefined).toBe(48);
      expect(findNodesBySlot(twoCompact.root(), 'list-item-glyph')).toEqual([]);
    } finally {
      twoCompact.dispose();
    }

    const twoRegular = mountKit((ctx) =>
      renderListItem(ctx, {
        id: 'li-tr',
        title: 'Regular Two-Line',
        subtitle: 'Secondary line',
        density: 'regular',
        interactive: true,
      }),
    );
    try {
      expect(readLastCallArg(twoRegular.root(), 'min_h')).toBe(56);
      const main = findNodeById(twoRegular.root(), 'li-tr-main');
      expect(main !== null ? readLastCallArg(main, 'min_h') : undefined).toBe(56);
    } finally {
      twoRegular.dispose();
    }
  });

  test('makes main a tab-stop button when interactive/selectable/onPress and passive otherwise', () => {
    const passiveView = mountKit((ctx) =>
      renderListItem(ctx, {
        id: 'li-passive',
        title: 'Static Readout',
        metadata: '42',
      }),
    );
    try {
      const main = findNodeById(passiveView.root(), 'li-passive-main');
      expect(main).not.toBeNull();
      if (main === null) return;
      expect(tabStopInfoOf(main)).toEqual({ tabIndex: null, tabStop: false });
      expect(attrOfNode(main, 'data-passive')).toBe('');
      expect(main.calls.some((c) => c.method === 'hover')).toBe(false);
      expect(main.calls.some((c) => c.method === 'active')).toBe(false);
      expect(main.calls.some((c) => c.method === 'cursor_default')).toBe(true);
    } finally {
      passiveView.dispose();
    }

    const presses: string[] = [];
    const controller = createListItemController();
    const interactiveView = mountKit((ctx) =>
      renderListItem(ctx, {
        id: 'li-active',
        title: 'Selectable Target',
        selectable: true,
        defaultSelected: false,
        controller,
        onPress: (details) => {
          presses.push(details.source);
        },
      }),
    );
    try {
      const main = findNodeById(interactiveView.root(), 'li-active-main');
      expect(main).not.toBeNull();
      if (main === null) return;
      expect(roleOfNode(main)).toBe('button');
      expect(tabStopInfoOf(main)).toEqual({ tabIndex: 0, tabStop: true });
      expect(attrOfNode(main, 'data-interactive')).toBe('');
      expect(controller.call((api) => api.isInteractive())).toBe(true);
      expect(controller.call((api) => api.isSelected())).toBe(false);

      interactiveView.click('li-active-main');
      expect(controller.call((api) => api.isSelected())).toBe(true);
      expect(
        attrOfNode(findNodeById(interactiveView.root(), 'li-active-main') ?? main, 'aria-current'),
      ).toBe('true');

      interactiveView.focus('li-active-main');
      interactiveView.pressKey('Enter');
      expect(controller.call((api) => api.isSelected())).toBe(false);

      interactiveView.pressKey('Space');
      expect(controller.call((api) => api.isSelected())).toBe(true);
      expect(presses).toEqual(['pointer', 'keyboard', 'keyboard']);
    } finally {
      interactiveView.dispose();
    }
  });

  test('preserves 2px cyan left edge rule through hover, press, focus, and disabled while coexisting with warning metadata', () => {
    const tokens = simianSpaceTokens();

    const selectedRest = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'list-item',
      part: 'main',
      states: ['selected'],
    });
    expect(selectedRest.bg).toBe(tokens.colors.selected);
    expect(selectedRest.edgeRules?.left).toEqual({
      width: tokens.stroke.strong,
      color: tokens.colors.accent,
    });
    expect(selectedRest.hover?.bg).toBe(tokens.colors.selectedHover);
    expect(selectedRest.active?.bg).toBe(tokens.colors.press);

    const selectedPressed = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'list-item',
      part: 'main',
      states: ['selected', 'pressed'],
    });
    expect(selectedPressed.bg).toBe(tokens.colors.press);
    expect(selectedPressed.edgeRules?.left).toEqual({
      width: 2,
      color: tokens.colors.accent,
    });

    const selectedFocused = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'list-item',
      part: 'main',
      states: ['selected', 'focused'],
    });
    expect(selectedFocused.edgeRules?.left?.color).toBe(tokens.colors.accent);
    expect(selectedFocused.focusRing?.inset).toBe(tokens.stroke.strong);
    expect(selectedFocused.focusRing?.frameColor).toBe(tokens.colors.focusRing);

    const selectedDisabled = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'list-item',
      part: 'main',
      states: ['selected', 'disabled'],
    });
    expect(selectedDisabled.edgeRules?.left?.color).toBe(tokens.colors.accent);
    expect(selectedDisabled.hover).toBeUndefined();
    expect(selectedDisabled.active).toBeUndefined();

    const view = mountKit(
      (ctx) =>
        renderListItem(ctx, {
          id: 'li-warn',
          title: 'Alert Sector',
          metadata: '!',
          metadataTone: 'warning',
          selected: true,
          selectable: true,
          pressed: true,
        }),
      { tokens },
    );
    try {
      const edgeLeft = findNodeById(view.root(), 'li-warn-main-edge-left');
      expect(edgeLeft).not.toBeNull();
      if (edgeLeft !== null) {
        expect(readLastCallArg(edgeLeft, 'w')).toBe(2);
        expect(readLastCallArg(edgeLeft, 'bg')).toBe(tokens.colors.accent);
      }

      const metadata = findNodeById(view.root(), 'li-warn-metadata');
      expect(metadata).not.toBeNull();
      if (metadata !== null) {
        expect(collectNodeText(metadata)).toEqual(['!']);
        expect(readLastCallArg(metadata, 'text_color')).toBe(tokens.colors.warning);
      }
    } finally {
      view.dispose();
    }
  });

  test('truncates title at end and supports start-ellipsis subtitle for file paths', () => {
    const pathSubtitle = '/workspace/projects/simian-space/src/views/inspector/station.ts';
    const startView = mountKit((ctx) =>
      renderListItem(ctx, {
        id: 'li-path',
        title: 'Very Long Station Inspector Overview Title',
        subtitle: pathSubtitle,
        subtitleTruncate: 'start',
        interactive: true,
      }),
    );
    try {
      const titleNode = findNodeById(startView.root(), 'li-path-title');
      const subtitleNode = findNodeById(startView.root(), 'li-path-subtitle');
      expect(titleNode).not.toBeNull();
      expect(subtitleNode).not.toBeNull();
      if (titleNode === null || subtitleNode === null) return;

      expect(titleNode.calls.some((c) => c.method === 'truncate')).toBe(true);
      expect(titleNode.calls.some((c) => c.method === 'text_ellipsis_start')).toBe(false);

      expect(attrOfNode(subtitleNode, 'data-truncate')).toBe('start');
      expect(subtitleNode.calls.some((c) => c.method === 'text_ellipsis_start')).toBe(true);
      expect(subtitleNode.calls.some((c) => c.method === 'truncate')).toBe(false);
      expect(collectNodeText(subtitleNode)).toEqual([pathSubtitle]);
    } finally {
      startView.dispose();
    }

    const endView = mountKit((ctx) =>
      renderListItem(ctx, {
        id: 'li-end',
        title: 'Standard Title',
        subtitle: 'Standard subtitle clipped at end',
        interactive: true,
      }),
    );
    try {
      const subtitleNode = findNodeById(endView.root(), 'li-end-subtitle');
      expect(subtitleNode).not.toBeNull();
      if (subtitleNode !== null) {
        expect(attrOfNode(subtitleNode, 'data-truncate')).toBe('end');
        expect(subtitleNode.calls.some((c) => c.method === 'truncate')).toBe(true);
        expect(subtitleNode.calls.some((c) => c.method === 'text_ellipsis_start')).toBe(false);
      }
    } finally {
      endView.dispose();
    }
  });

  test('isolates trailingAction as a separate hit target outside main', () => {
    let rowClicks = 0;
    let actionClicks = 0;

    const view = mountKit((ctx) =>
      renderListItem(ctx, {
        id: 'li-trail',
        title: 'Worker Node',
        selectable: true,
        defaultSelected: false,
        onPress: () => {
          rowClicks += 1;
        },
        trailingActionZone: renderButton(ctx, {
          id: 'li-trail-btn',
          label: 'Restart',
          variant: 'ghost',
          density: 'compact',
          onPress: () => {
            actionClicks += 1;
          },
        }),
      }),
    );

    try {
      const root = view.root();
      const main = findNodeById(root, 'li-trail-main');
      const trailingAction = findNodeById(root, 'li-trail-trailingAction');
      expect(main).not.toBeNull();
      expect(trailingAction).not.toBeNull();
      if (main === null || trailingAction === null) return;

      expect(findNodeById(main, 'li-trail-btn')).toBeNull();
      expect(findNodeById(trailingAction, 'li-trail-btn')).not.toBeNull();

      view.click('li-trail-btn');
      expect(actionClicks).toBe(1);
      expect(rowClicks).toBe(0);
      expect(
        attrOfNode(findNodeById(view.root(), 'li-trail-main') ?? main, 'data-selected'),
      ).toBeUndefined();

      view.click('li-trail-main');
      expect(rowClicks).toBe(1);
      expect(actionClicks).toBe(1);
      expect(attrOfNode(findNodeById(view.root(), 'li-trail-main') ?? main, 'data-selected')).toBe(
        '',
      );
    } finally {
      view.dispose();
    }
  });

  test('handles async pending spinner, disabled guards, controlled selection, and error recovery', async () => {
    const tokens = resolveKitTokens();
    let resolveTask: (() => void) | undefined;
    let pressRuns = 0;
    const controller = createListItemController();

    const pendingView = mountKit(
      (ctx) =>
        renderListItem(ctx, {
          id: 'li-async',
          title: 'Sync Manifest',
          metadata: '42%',
          controller,
          onPress: () => {
            pressRuns += 1;
            return new Promise<void>((resolve) => {
              resolveTask = resolve;
            });
          },
        }),
      { tokens, reducedMotion: true },
    );

    try {
      expect(findNodesBySlot(pendingView.root(), 'list-item-spinner')).toEqual([]);
      pendingView.click('li-async-main');
      expect(pressRuns).toBe(1);
      expect(controller.call((api) => api.isPending())).toBe(true);
      expect(controller.call((api) => api.isUnavailable())).toBe(true);
      expect(findNodesBySlot(pendingView.root(), 'list-item-spinner').length).toBe(1);

      pendingView.click('li-async-main');
      expect(pressRuns).toBe(1);

      resolveTask?.();
      await Promise.resolve();
      await Promise.resolve();
      pendingView.rerender();
      expect(controller.call((api) => api.isPending())).toBe(false);
      expect(findNodesBySlot(pendingView.root(), 'list-item-spinner')).toEqual([]);
    } finally {
      pendingView.dispose();
    }

    let controlledSelected = false;
    let cancelNext = true;
    const controlledView = mountKit((ctx) =>
      renderListItem(ctx, {
        id: 'li-ctrl',
        title: 'Controlled Row',
        selectable: true,
        selected: controlledSelected,
        onSelectedChange: (next, details) => {
          if (cancelNext) {
            details.cancel();
            return;
          }
          controlledSelected = next;
        },
      }),
    );
    try {
      controlledView.click('li-ctrl-main');
      controlledView.rerender();
      expect(controlledSelected).toBe(false);

      cancelNext = false;
      controlledView.click('li-ctrl-main');
      expect(controlledSelected).toBe(true);
      controlledView.rerender();
      const ctrlMain = findNodeById(controlledView.root(), 'li-ctrl-main');
      expect(ctrlMain !== null ? attrOfNode(ctrlMain, 'data-selected') : undefined).toBe('');
    } finally {
      controlledView.dispose();
    }

    let disabledPresses = 0;
    const disabledView = mountKit(
      (ctx) =>
        renderListItem(ctx, {
          id: 'li-dis',
          title: 'Disabled Row',
          metadata: '99 ms',
          disabled: true,
          focusableWhenDisabled: true,
          selectable: true,
          onPress: () => {
            disabledPresses += 1;
          },
        }),
      { tokens },
    );
    try {
      const main = findNodeById(disabledView.root(), 'li-dis-main');
      const metadata = findNodeById(disabledView.root(), 'li-dis-metadata');
      expect(main).not.toBeNull();
      expect(metadata).not.toBeNull();
      if (main === null || metadata === null) return;
      expect(attrOfNode(main, 'aria-disabled')).toBe('true');
      expect(tabStopInfoOf(main)).toEqual({ tabIndex: 0, tabStop: true });
      expect(collectNodeText(metadata)).toEqual(['99 ms']);
      expect(readLastCallArg(metadata, 'text_color')).toBe(tokens.colors.disabled);

      disabledView.click('li-dis-main');
      expect(disabledPresses).toBe(0);
    } finally {
      disabledView.dispose();
    }

    const errController = createListItemController();
    const errView = mountKit((ctx) =>
      renderListItem(ctx, {
        id: 'li-err',
        title: 'Faulty Row',
        controller: errController,
        onPress: () => {
          throw new Error('boom');
        },
      }),
    );
    try {
      errView.click('li-err-main');
      expect(errController.call((api) => api.getError())).toBeInstanceOf(Error);
      errController.call((api) => api.clearError());
      expect(errController.call((api) => api.getError())).toBeNull();
    } finally {
      errView.dispose();
    }
  });

  test('registers category basics and renders every LIST_ITEM_CATALOGUE_ENTRY scene without duplicate IDs', () => {
    expect(LIST_ITEM_CATALOGUE_ENTRY.id).toBe('list-item');
    expect(LIST_ITEM_CATALOGUE_ENTRY.category).toBe('basics');

    for (const scene of LIST_ITEM_CATALOGUE_ENTRY.scenes) {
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
