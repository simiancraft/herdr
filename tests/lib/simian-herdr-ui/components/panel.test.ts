import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { renderButton } = await import(
  '../../../../src/lib/simian-herdr-ui/components/button/button.ts'
);
const { panelPrimitive, renderPanel } = await import(
  '../../../../src/lib/simian-herdr-ui/components/panel/panel.ts'
);
const { PANEL_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/panel/scene.ts'
);
const { renderSeparator } = await import(
  '../../../../src/lib/simian-herdr-ui/components/separator/separator.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  accessibleNameOf,
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/panel', () => {
  test('exposes region landmark only when title or ariaLabel is present, with default heading level 2 and 17px foreground ink', () => {
    const tokens = resolveKitTokens();

    const titled = mountKit((ctx) =>
      renderPanel(ctx, {
        id: 'panel-titled',
        title: 'System Overview',
        bodyZone: div().id('panel-titled-content').child('Body text'),
      }),
    );

    try {
      const root = titled.root();
      expect(roleOfNode(root)).toBe('region');
      expect(attrOfNode(root, 'aria-labelledby')).toBe('panel-titled-heading');
      expect(attrOfNode(root, 'aria-label')).toBeUndefined();
      expect(accessibleNameOf(root, root)).toBe('System Overview');
      expect(attrOfNode(root, 'data-variant')).toBe('docked');

      const heading = findNodeById(root, 'panel-titled-heading');
      expect(heading).not.toBeNull();
      if (heading !== null) {
        expect(roleOfNode(heading)).toBe('heading');
        expect(attrOfNode(heading, 'aria-level')).toBe('2');
        expect(readLastCallArg(heading, 'aria_level')).toBe(2);
        expect(readLastCallArg(heading, 'text_size')).toBe(tokens.fontSize.xl);
        expect(readLastCallArg(heading, 'text_size')).toBe(17);
        expect(readLastCallArg(heading, 'text_color')).toBe(tokens.colors.foreground);
        expect(collectNodeText(heading)).toEqual(['System Overview']);
      }
      expect(panelPrimitive.definitionName).toBe('panel');
    } finally {
      titled.dispose();
    }

    const ariaLabeled = mountKit((ctx) =>
      renderPanel(ctx, {
        id: 'panel-labeled',
        ariaLabel: 'Diagnostics Region',
        bodyZone: div().id('panel-labeled-body').child('Only body'),
      }),
    );

    try {
      const root = ariaLabeled.root();
      expect(roleOfNode(root)).toBe('region');
      expect(attrOfNode(root, 'aria-label')).toBe('Diagnostics Region');
      expect(readLastCallArg(root, 'accessibility_label')).toBe('Diagnostics Region');
      expect(accessibleNameOf(root, root)).toBe('Diagnostics Region');
      expect(findNodesBySlot(root, 'panel-header').length).toBe(0);
      expect(findNodesBySlot(root, 'panel-heading').length).toBe(0);
    } finally {
      ariaLabeled.dispose();
    }

    const unnamed = mountKit((ctx) =>
      renderPanel(ctx, {
        id: 'panel-unnamed',
        bodyZone: div().id('panel-unnamed-body').child('Plain container'),
      }),
    );

    try {
      const root = unnamed.root();
      expect(roleOfNode(root)).toBeUndefined();
      expect(attrOfNode(root, 'aria-label')).toBeUndefined();
      expect(attrOfNode(root, 'aria-labelledby')).toBeUndefined();
      expect(findNodesBySlot(root, 'panel-header').length).toBe(0);
    } finally {
      unnamed.dispose();
    }

    const customLevel = mountKit((ctx) =>
      renderPanel(ctx, {
        id: 'panel-h3',
        title: 'Nested Inspector',
        headingLevel: 3,
      }),
    );
    try {
      const heading = findNodeById(customLevel.root(), 'panel-h3-heading');
      expect(heading).not.toBeNull();
      if (heading !== null) {
        expect(attrOfNode(heading, 'aria-level')).toBe('3');
      }
    } finally {
      customLevel.dispose();
    }
  });

  test('renders docked glass shell vs opaque overlay backing for legibility above bright backdrops', () => {
    const tokens = resolveKitTokens();

    const docked = mountKit((ctx) =>
      renderPanel(ctx, {
        id: 'panel-docked',
        title: 'Docked',
        variant: 'docked',
        bodyZone: div().child('Docked content'),
      }),
    );

    try {
      const root = docked.root();
      const header = findNodeById(root, 'panel-docked-header');
      expect(readLastCallArg(root, 'bg')).toBe(tokens.colors.glass);
      expect(readLastCallArg(root, 'border_color')).toBe(tokens.colors.rule);
      expect(header).not.toBeNull();
      if (header !== null) {
        expect(readLastCallArg(header, 'bg')).toBe(tokens.colors.plate);
        expect(header.calls.some((call) => call.method === 'justify_between')).toBe(true);
      }
    } finally {
      docked.dispose();
    }

    const overlay = mountKit((ctx) =>
      renderPanel(ctx, {
        id: 'panel-overlay',
        title: 'Overlay',
        variant: 'overlay',
        bodyZone: div().child('Overlay content'),
        footerZone: div().child('Overlay footer'),
      }),
    );

    try {
      const root = overlay.root();
      const header = findNodeById(root, 'panel-overlay-header');
      const body = findNodeById(root, 'panel-overlay-body');
      expect(attrOfNode(root, 'data-variant')).toBe('overlay');
      expect(readLastCallArg(root, 'bg')).toBe(tokens.colors.surface);
      expect(readLastCallArg(root, 'bg')).not.toBe(tokens.colors.glass);
      expect(readLastCallArg(root, 'border_color')).toBe(tokens.colors.edge);
      expect(root.calls.some((call) => call.method === 'shadow_md')).toBe(true);
      expect(header).not.toBeNull();
      expect(body).not.toBeNull();
      if (header !== null) {
        expect(readLastCallArg(header, 'bg')).toBe(tokens.colors.plate);
      }
      if (body !== null) {
        expect(readLastCallArg(body, 'bg')).toBe(tokens.colors.surface);
      }
    } finally {
      overlay.dispose();
    }
  });

  test('omits optional utilities and footer when absent and visually attaches footer with a 1px top rule when present', () => {
    const tokens = resolveKitTokens();

    const minimal = mountKit((ctx) =>
      renderPanel(ctx, {
        id: 'panel-min',
        title: 'Minimal',
        bodyZone: div().child('Body only'),
      }),
    );

    try {
      expect(findNodesBySlot(minimal.root(), 'panel-utilities').length).toBe(0);
      expect(findNodesBySlot(minimal.root(), 'panel-footer').length).toBe(0);
    } finally {
      minimal.dispose();
    }

    const withZones = mountKit((ctx) =>
      renderPanel(ctx, {
        id: 'panel-full',
        title: 'Full Shell',
        utilitiesZone: renderButton(ctx, { id: 'panel-full-btn', label: 'Close' }),
        bodyZone: [
          div().id('panel-full-g1').child('Group A'),
          renderSeparator(ctx, { id: 'panel-full-sep' }),
          div().id('panel-full-g2').child('Group B'),
        ],
        footerZone: div().id('panel-full-foot-text').child('Attached footer'),
      }),
    );

    try {
      const root = withZones.root();
      const utilities = findNodesBySlot(root, 'panel-utilities');
      const footers = findNodesBySlot(root, 'panel-footer');
      expect(utilities.length).toBe(1);
      expect(footers.length).toBe(1);

      const utilNode = utilities[0];
      expect(utilNode).toBeDefined();
      if (utilNode !== undefined) {
        expect(utilNode.calls.some((call) => call.method === 'justify_end')).toBe(true);
      }

      const footerNode = footers[0];
      expect(footerNode).toBeDefined();
      if (footerNode !== undefined) {
        expect(readLastCallArg(footerNode, 'border_t')).toBe(tokens.stroke.hairline);
        expect(readLastCallArg(footerNode, 'border_color')).toBe(tokens.colors.rule);
        expect(collectNodeText(footerNode)).toEqual(['Attached footer']);
      }
    } finally {
      withZones.dispose();
    }

    const utilitiesOnly = mountKit((ctx) =>
      renderPanel(ctx, {
        id: 'panel-util-only',
        ariaLabel: 'Actions Panel',
        utilitiesZone: renderButton(ctx, { id: 'panel-util-only-btn', label: 'Pin' }),
      }),
    );

    try {
      const header = findNodeById(utilitiesOnly.root(), 'panel-util-only-header');
      expect(header).not.toBeNull();
      if (header !== null) {
        expect(header.calls.some((call) => call.method === 'justify_end')).toBe(true);
      }
    } finally {
      utilitiesOnly.dispose();
    }
  });

  test('keeps panel shell non-focusable so embedded utility buttons receive single focus with zero double focus', () => {
    let clicks = 0;

    const view = mountKit((ctx) =>
      renderPanel(ctx, {
        id: 'panel-focus',
        title: 'Controls',
        utilitiesZone: [
          renderButton(ctx, {
            id: 'panel-util-a',
            label: 'Pin',
            onPress: () => {
              clicks += 1;
            },
          }),
          renderButton(ctx, {
            id: 'panel-util-b',
            label: 'Close',
          }),
        ],
        bodyZone: div().id('panel-focus-body-text').child('Inspecting metrics'),
        footerZone: renderButton(ctx, {
          id: 'panel-footer-action',
          label: 'Apply',
        }),
      }),
    );

    try {
      const root = view.root();
      for (const slotName of [
        'panel',
        'panel-header',
        'panel-heading',
        'panel-utilities',
        'panel-body',
        'panel-footer',
      ]) {
        for (const node of findNodesBySlot(root, slotName)) {
          expect(tabStopInfoOf(node)).toEqual({ tabIndex: null, tabStop: false });
        }
      }

      const stopIds = view.tabStops().map((n) => n.idName);
      expect(stopIds).toEqual(['panel-util-a', 'panel-util-b', 'panel-footer-action']);

      const focusedFirst = view.tab();
      expect(focusedFirst?.idName).toBe('panel-util-a');

      const nextRoot = view.root();
      expect(findNodeById(nextRoot, 'panel-util-a-focus-ring')).not.toBeNull();
      expect(findNodeById(nextRoot, 'panel-focus-focus-ring')).toBeNull();
      expect(findNodeById(nextRoot, 'panel-focus-header-focus-ring')).toBeNull();
      expect(findNodeById(nextRoot, 'panel-focus-utilities-focus-ring')).toBeNull();

      view.click('panel-util-a');
      expect(clicks).toBe(1);
    } finally {
      view.dispose();
    }
  });

  test('applies compact 10px and regular 12px insets, 16px body section gap, selection edge, and busy state', () => {
    const tokens = resolveKitTokens();

    const compactBodyStyle = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'panel',
      part: 'body',
      density: 'compact',
    });
    expect(compactBodyStyle.padding).toEqual({
      x: tokens.density.compact.rowInsetX,
      y: tokens.space.s10,
    });
    expect(compactBodyStyle.gap).toBe(16);

    const regularBodyStyle = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'panel',
      part: 'body',
      density: 'regular',
    });
    expect(regularBodyStyle.padding).toEqual({
      x: tokens.density.regular.rowInsetX,
      y: tokens.space.s12,
    });
    expect(regularBodyStyle.gap).toBe(16);

    const compactPanel = mountKit(
      (ctx) =>
        renderPanel(ctx, {
          id: 'panel-compact',
          title: 'Compact Selected',
          selected: true,
          busy: true,
          bodyZone: div().child('Compact metrics'),
          footerZone: div().child('Footer'),
        }),
      { density: 'compact' },
    );

    try {
      const root = compactPanel.root();
      const header = findNodeById(root, 'panel-compact-header');
      const body = findNodeById(root, 'panel-compact-body');
      const footer = findNodeById(root, 'panel-compact-footer');
      expect(attrOfNode(root, 'aria-busy')).toBe('true');
      expect(attrOfNode(root, 'data-selected')).toBe('');
      expect(findNodeById(root, 'panel-compact-edge-left')).not.toBeNull();
      expect(header).not.toBeNull();
      expect(body).not.toBeNull();
      expect(footer).not.toBeNull();
      if (header !== null) expect(readLastCallArg(header, 'px')).toBe(10);
      if (body !== null) {
        expect(readLastCallArg(body, 'px')).toBe(10);
        expect(readLastCallArg(body, 'gap')).toBe(16);
      }
      if (footer !== null) expect(readLastCallArg(footer, 'px')).toBe(10);
    } finally {
      compactPanel.dispose();
    }
  });

  test('syncs primitive options and renders every scene in PANEL_CATALOGUE_ENTRY without duplicate IDs', () => {
    const inst = panelPrimitive.create({ id: 'panel-sync', headingLevel: 0 });
    expect(inst.api.getVariant()).toBe('docked');
    expect(inst.api.getTitle()).toBe('');
    expect(inst.api.getHeadingLevel()).toBe(1);
    expect(inst.api.isRegion()).toBe(false);
    expect(inst.api.hasHeader()).toBe(false);
    expect(inst.api.hasUtilities()).toBe(false);
    expect(inst.api.hasFooter()).toBe(false);

    inst.setOptions({
      id: 'panel-sync',
      variant: 'overlay',
      title: 'Overlay Panel',
      headingLevel: 9,
      hasUtilities: true,
      hasFooter: true,
    });
    expect(inst.api.getVariant()).toBe('overlay');
    expect(inst.api.getTitle()).toBe('Overlay Panel');
    expect(inst.api.getHeadingLevel()).toBe(6);
    expect(inst.api.isRegion()).toBe(true);
    expect(inst.api.hasHeader()).toBe(true);
    expect(inst.api.hasUtilities()).toBe(true);
    expect(inst.api.hasFooter()).toBe(true);
    inst.destroy();

    expect(PANEL_CATALOGUE_ENTRY.category).toBe('basics');
    expect(PANEL_CATALOGUE_ENTRY.parts).toEqual([
      'root',
      'header',
      'heading',
      'utilities',
      'body',
      'footer',
    ]);

    for (const scene of PANEL_CATALOGUE_ENTRY.scenes) {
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
