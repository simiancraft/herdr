import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { renderButton } = await import(
  '../../../../src/lib/simian-herdr-ui/components/button/button.ts'
);
const { cardPrimitive, createCardController, renderCard } = await import(
  '../../../../src/lib/simian-herdr-ui/components/card/card.ts'
);
const { CARD_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/card/scene.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  attrOfNode,
  buildParentMap,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  findNodesByRole,
  findNodesBySlot,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/card', () => {
  test('renders square glass surface with and without art, optional subtitle, and no fake interactivity on static cards', () => {
    const tokens = resolveKitTokens();
    const plainView = mountKit((ctx) =>
      renderCard(ctx, {
        id: 'card-plain',
        title: 'Build Cache',
        subtitle: '   ',
        selected: true,
        rows: [{ id: 'size', label: 'Size', value: '128 MB' }],
      }),
    );

    try {
      const root = plainView.root();
      expect(roleOfNode(root)).toBe('article');
      expect(attrOfNode(root, 'aria-labelledby')).toBe('card-plain-title');
      expect(attrOfNode(root, 'data-selected')).toBeUndefined();
      expect(readLastCallArg(root, 'bg')).toBe(tokens.colors.glass);
      expect(readLastCallArg(root, 'border')).toBe(tokens.stroke.hairline);
      expect(readLastCallArg(root, 'border_color')).toBe(tokens.colors.rule);
      expect(readLastCallArg(root, 'rounded')).toBe(tokens.radius.none);
      expect(tabStopInfoOf(root)).toEqual({ tabIndex: null, tabStop: false });

      expect(findNodesBySlot(root, 'card-art').length).toBe(0);
      expect(findNodesBySlot(root, 'card-identity').length).toBe(1);
      expect(findNodesBySlot(root, 'card-selectTrigger').length).toBe(0);
      expect(findNodesBySlot(root, 'card-subtitle').length).toBe(0);
      expect(findNodesBySlot(root, 'card-rows').length).toBe(1);
      expect(findNodesBySlot(root, 'card-footer').length).toBe(0);
      expect(findNodesByRole(root, ['button']).length).toBe(0);
      expect(plainView.tabStops().length).toBe(0);
    } finally {
      plainView.dispose();
    }

    const artView = mountKit((ctx) =>
      renderCard(ctx, {
        id: 'card-art',
        artSrc: 'mods/simian-space/galaxy.webp',
        artAlt: 'Sector spiral backdrop',
        title: 'Vega Relay',
        subtitle: 'Core sector',
        bodyZone: div().id('card-art-custom-body').child('Custom telemetry'),
      }),
    );

    try {
      const root = artView.root();
      const artNodes = findNodesBySlot(root, 'card-art');
      expect(artNodes.length).toBe(1);
      const artNode = artNodes[0];
      expect(artNode).toBeDefined();
      if (artNode !== undefined) {
        expect(readLastCallArg(artNode, 'p')).toBe(tokens.space.s0);
        expect(attrOfNode(artNode, 'aria-label')).toBe('Sector spiral backdrop');
        const imgNode = findAllNodes(artNode).find((node) => node.kind === 'image');
        expect(imgNode).toBeDefined();
        expect((imgNode as { srcPath?: string | null } | undefined)?.srcPath).toBe(
          'mods/simian-space/galaxy.webp',
        );
      }

      const subtitleNodes = findNodesBySlot(root, 'card-subtitle');
      expect(subtitleNodes.length).toBe(1);
      expect(collectNodeText(subtitleNodes[0] ?? root)).toEqual(['Core sector']);
      expect(findNodeById(root, 'card-art-custom-body')).not.toBeNull();
    } finally {
      artView.dispose();
    }

    const artZoneView = mountKit((ctx) =>
      renderCard(ctx, {
        id: 'card-art-zone',
        artZone: div().id('card-custom-art').child('Custom art'),
        title: 'Custom Art Card',
      }),
    );
    try {
      expect(findNodesBySlot(artZoneView.root(), 'card-art').length).toBe(1);
      expect(findNodeById(artZoneView.root(), 'card-custom-art')).not.toBeNull();
    } finally {
      artZoneView.dispose();
    }
  });

  test('supports selectable header trigger with click, Enter, Space, cyan edge, controller, and disabled guard', () => {
    const controller = createCardController();
    const changes: boolean[] = [];
    let presses = 0;

    const view = mountKit((ctx) =>
      renderCard(ctx, {
        id: 'card-select',
        title: 'Primary Cluster',
        subtitle: 'Selectable header',
        selectable: true,
        defaultSelected: false,
        controller,
        onPress: () => {
          presses += 1;
        },
        onSelectedChange: (next) => {
          changes.push(next);
        },
      }),
    );

    try {
      const triggerBefore = findNodeById(view.root(), 'card-select-select-trigger');
      expect(triggerBefore).not.toBeNull();
      if (triggerBefore === null) return;
      expect(roleOfNode(triggerBefore)).toBe('button');
      expect(tabStopInfoOf(triggerBefore)).toEqual({ tabIndex: 0, tabStop: true });
      expect(attrOfNode(triggerBefore, 'aria-pressed')).toBe('false');
      expect(
        findNodeById(view.root(), 'card-select-select-trigger-edge-left')?.calls.find(
          (c) => c.method === 'opacity',
        )?.args[0],
      ).toBe(0);

      view.click('card-select-select-trigger');
      const triggerSelected = findNodeById(view.root(), 'card-select-select-trigger');
      expect(triggerSelected).not.toBeNull();
      if (triggerSelected === null) return;
      expect(attrOfNode(triggerSelected, 'aria-pressed')).toBe('true');
      expect(attrOfNode(triggerSelected, 'data-selected')).toBe('');
      expect(
        findNodeById(view.root(), 'card-select-select-trigger-edge-left')?.calls.find(
          (c) => c.method === 'opacity',
        )?.args[0],
      ).toBe(1);
      expect(
        findNodeById(view.root(), 'card-select-select-trigger-edge-left')?.calls.find(
          (c) => c.method === 'transition',
        )?.args[0],
      ).toBe('opacity');

      view.focus('card-select-select-trigger');
      view.pressKey('Enter');
      expect(
        attrOfNode(
          findNodeById(view.root(), 'card-select-select-trigger') ?? triggerSelected,
          'aria-pressed',
        ),
      ).toBe('false');

      view.pressKey('Space');
      expect(
        attrOfNode(
          findNodeById(view.root(), 'card-select-select-trigger') ?? triggerSelected,
          'aria-pressed',
        ),
      ).toBe('true');

      expect(controller.call((api) => api.isSelected())).toBe(true);
      expect(controller.call((api) => api.setSelected(false))).toBe(true);
      view.rerender();
      expect(controller.call((api) => api.isSelected())).toBe(false);

      expect(presses).toBe(3);
      expect(changes).toEqual([true, false, true, false]);
      expect(cardPrimitive.definitionName).toBe('card');
    } finally {
      view.dispose();
    }

    let disabledPresses = 0;
    const disabledView = mountKit((ctx) =>
      renderCard(ctx, {
        id: 'card-disabled',
        title: 'Locked Card',
        selectable: true,
        defaultSelected: true,
        disabled: true,
        focusableWhenDisabled: true,
        onPress: () => {
          disabledPresses += 1;
        },
      }),
    );

    try {
      const trigger = findNodeById(disabledView.root(), 'card-disabled-select-trigger');
      expect(trigger).not.toBeNull();
      if (trigger === null) return;
      expect(attrOfNode(trigger, 'aria-disabled')).toBe('true');
      expect(attrOfNode(trigger, 'aria-pressed')).toBe('true');

      disabledView.click('card-disabled-select-trigger');
      disabledView.focus('card-disabled-select-trigger');
      disabledView.pressKey('Enter');
      disabledView.pressKey('Space');
      expect(disabledPresses).toBe(0);
      expect(
        attrOfNode(
          findNodeById(disabledView.root(), 'card-disabled-select-trigger') ?? trigger,
          'aria-pressed',
        ),
      ).toBe('true');
    } finally {
      disabledView.dispose();
    }
  });

  test('keeps embedded footer renderButton actions outside selectTrigger with independent focus and clicks', () => {
    let cardPresses = 0;
    let inspectPresses = 0;
    let syncPresses = 0;

    const view = mountKit((ctx) =>
      renderCard(ctx, {
        id: 'card-embedded',
        artSrc: 'mods/simian-space/galaxy.webp',
        title: 'Orbital Watchdog',
        subtitle: 'Interactive header and footer actions',
        selectable: true,
        defaultSelected: false,
        onPress: () => {
          cardPresses += 1;
        },
        rows: [{ id: 'nodes', label: 'Nodes', value: '5' }],
        footerZone: [
          renderButton(ctx, {
            id: 'card-embedded-inspect',
            label: 'Inspect',
            variant: 'ghost',
            onPress: () => {
              inspectPresses += 1;
            },
          }),
          renderButton(ctx, {
            id: 'card-embedded-sync',
            label: 'Sync',
            variant: 'solid',
            tone: 'accent',
            onPress: () => {
              syncPresses += 1;
            },
          }),
        ],
      }),
    );

    try {
      const root = view.root();
      const parents = buildParentMap(root);
      const buttonNodes = findNodesByRole(root, ['button']);
      expect(buttonNodes.map((n) => n.idName)).toEqual([
        'card-embedded-select-trigger',
        'card-embedded-inspect',
        'card-embedded-sync',
      ]);

      for (const btn of buttonNodes) {
        let ancestor = parents.get(btn);
        while (ancestor !== undefined) {
          expect(roleOfNode(ancestor)).not.toBe('button');
          ancestor = parents.get(ancestor);
        }
      }

      expect(view.tab()?.idName).toBe('card-embedded-select-trigger');
      expect(view.tab()?.idName).toBe('card-embedded-inspect');
      expect(view.tab()?.idName).toBe('card-embedded-sync');

      view.click('card-embedded-inspect');
      expect(inspectPresses).toBe(1);
      expect(cardPresses).toBe(0);
      expect(syncPresses).toBe(0);
      expect(
        attrOfNode(
          findNodeById(view.root(), 'card-embedded-select-trigger') ?? root,
          'aria-pressed',
        ),
      ).toBe('false');

      view.click('card-embedded-sync');
      expect(syncPresses).toBe(1);
      expect(cardPresses).toBe(0);

      view.click('card-embedded-select-trigger');
      expect(cardPresses).toBe(1);
      expect(inspectPresses).toBe(1);
      expect(syncPresses).toBe(1);
      expect(
        attrOfNode(
          findNodeById(view.root(), 'card-embedded-select-trigger') ?? root,
          'aria-pressed',
        ),
      ).toBe('true');
    } finally {
      view.dispose();
    }
  });

  test('resolves compact 10px and regular 12px insets, 8px rows gap, cyan selected edge, and ruled footer', () => {
    const tokens = resolveKitTokens();

    const rootStyle = resolvePartStyle(NEUTRAL_SKIN, tokens, { component: 'card', part: 'root' });
    expect(rootStyle.bg).toBe(tokens.colors.glass);
    expect(rootStyle.borderWidth).toBe(tokens.stroke.hairline);
    expect(rootStyle.borderColor).toBe(tokens.colors.rule);
    expect(rootStyle.radius).toBe(tokens.radius.none);

    const compactIdentity = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'card',
      part: 'identity',
      density: 'compact',
    });
    expect(compactIdentity.bg).toBe(tokens.colors.plate);
    expect(compactIdentity.padding).toEqual({
      x: tokens.density.compact.rowInsetX,
      y: tokens.space.s8,
    });

    const regularRows = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'card',
      part: 'rows',
      density: 'regular',
    });
    expect(regularRows.gap).toBe(tokens.space.s8);
    expect(regularRows.padding).toEqual({
      x: tokens.density.regular.rowInsetX,
      y: tokens.space.s12,
    });

    const compactRows = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'card',
      part: 'rows',
      density: 'compact',
    });
    expect(compactRows.padding).toEqual({
      x: tokens.density.compact.rowInsetX,
      y: tokens.space.s10,
    });

    const selectedFocused = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'card',
      part: 'selectTrigger',
      states: ['selected', 'focused'],
    });
    expect(selectedFocused.edgeRules?.left).toEqual({
      width: tokens.stroke.strong,
      color: tokens.colors.accent,
    });
    expect(selectedFocused.focusRing?.inset).toBe(tokens.stroke.strong);
    expect(selectedFocused.focusRing?.radius).toBe(tokens.radius.none);

    const footerStyle = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'card',
      part: 'footer',
    });
    expect(footerStyle.borderWidth).toEqual({ top: tokens.stroke.hairline });
    expect(footerStyle.borderColor).toBe(tokens.colors.rule);
  });

  test('renders every scene in CARD_CATALOGUE_ENTRY cleanly with unique IDs and galaxy.webp art', () => {
    expect(CARD_CATALOGUE_ENTRY.category).toBe('basics');
    expect(CARD_CATALOGUE_ENTRY.scenes.length).toBeGreaterThanOrEqual(3);

    let sawGalaxyArt = false;
    for (const scene of CARD_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      try {
        const root = view.root();
        expect(root.childNodes.length).toBeGreaterThan(0);
        expect(findDuplicateIds(root)).toEqual([]);
        if (
          findAllNodes(root).some(
            (node) =>
              node.kind === 'image' &&
              (node as { srcPath?: string | null }).srcPath === 'mods/simian-space/galaxy.webp',
          )
        ) {
          sawGalaxyArt = true;
        }
      } finally {
        view.dispose();
      }
    }
    expect(sawGalaxyArt).toBe(true);
  });
});
