import { describe, expect, test } from 'bun:test';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { h_flex } = await import('gpui-base');
const { renderButton } = await import(
  '../../../../src/lib/simian-herdr-ui/components/button/button.ts'
);
const { TOOLTIP_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/tooltip/scene.ts'
);
const { createTooltipController, renderTooltip, tooltipPrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/tooltip/tooltip.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  findNodesBySlot,
  gpuiRoleOfNode,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

import type {
  TooltipChangeReason,
  TooltipPlacement,
} from '../../../../src/lib/simian-herdr-ui/components/tooltip/tooltip.ts';

describe('components/tooltip', () => {
  test('renders closed at rest with native .tooltip(text) on anchor and omits surface and aria-describedby', () => {
    const view = mountKit((ctx) =>
      renderTooltip(ctx, {
        id: 'tip-rest',
        text: 'Inspect node telemetry.',
        anchorLabel: 'Telemetry',
      }),
    );

    try {
      const root = view.root();
      expect(attrOfNode(root, 'data-state')).toBe('closed');
      expect(root.calls.some((call) => call.method === 'relative')).toBe(true);

      const anchor = findNodeById(root, 'tip-rest-anchor');
      expect(anchor).not.toBeNull();
      if (anchor === null) return;
      expect(anchor.tooltipText).toBe('Inspect node telemetry.');
      expect(attrOfNode(anchor, 'aria-describedby')).toBeUndefined();
      expect(attrOfNode(anchor, 'data-state')).toBe('closed');
      expect(tabStopInfoOf(anchor)).toEqual({ tabIndex: 0, tabStop: true });

      expect(findNodeById(root, 'tip-rest-surface')).toBeNull();
      expect(tooltipPrimitive.definitionName).toBe('tooltip');
    } finally {
      view.dispose();
    }
  });

  test('reveals role="tooltip" surface on anchor hoverChange and hides on pointer leave unless focused', () => {
    const events: Array<{ open: boolean; reason: TooltipChangeReason; source: string }> = [];
    const view = mountKit((ctx) =>
      renderTooltip(ctx, {
        id: 'tip-hover',
        text: 'Hover explanation text.',
        anchorLabel: 'Hover Target',
        onOpenChange: (open, details) => {
          events.push({ open, reason: details.reason, source: details.source });
        },
      }),
    );

    try {
      const anchorBefore = findNodeById(view.root(), 'tip-hover-anchor');
      expect(anchorBefore).not.toBeNull();
      if (anchorBefore === null) return;

      const hoverHandler = readLastCallArg(anchorBefore, 'on_hover') as
        | ((hovered: boolean, cx: unknown) => void)
        | undefined;
      expect(typeof hoverHandler).toBe('function');

      let notifyCount = 0;
      const fakeCx = {
        ...makeFakeContext(),
        notify: () => {
          notifyCount += 1;
        },
      };

      hoverHandler?.(true, fakeCx);
      expect(notifyCount).toBe(1);
      view.rerender();

      const anchorOpen = findNodeById(view.root(), 'tip-hover-anchor');
      const surfaceOpen = findNodeById(view.root(), 'tip-hover-surface');
      expect(anchorOpen).not.toBeNull();
      expect(surfaceOpen).not.toBeNull();
      if (anchorOpen === null || surfaceOpen === null) return;

      expect(attrOfNode(anchorOpen, 'aria-describedby')).toBe('tip-hover-surface');
      expect(roleOfNode(surfaceOpen)).toBe('tooltip');
      expect(gpuiRoleOfNode(surfaceOpen)).toBe('tooltip');
      expect(collectNodeText(surfaceOpen)).toEqual(['Hover explanation text.']);
      expect(surfaceOpen.onClick).toBeNull();
      expect(surfaceOpen.onKeyDown).toBeNull();
      expect(tabStopInfoOf(surfaceOpen)).toEqual({ tabIndex: null, tabStop: false });

      hoverHandler?.(false, fakeCx);
      expect(notifyCount).toBe(2);
      view.rerender();
      expect(findNodeById(view.root(), 'tip-hover-surface')).toBeNull();
      expect(
        attrOfNode(findNodeById(view.root(), 'tip-hover-anchor') ?? anchorOpen, 'aria-describedby'),
      ).toBeUndefined();

      expect(events).toEqual([
        { open: true, reason: 'trigger-hover', source: 'pointer' },
        { open: false, reason: 'trigger-hover', source: 'pointer' },
      ]);
    } finally {
      view.dispose();
    }
  });

  test('reveals on keyboard focus, dismisses on Escape, and closes on blur without shifting anchor', () => {
    const events: Array<{ open: boolean; reason: TooltipChangeReason; source: string }> = [];
    const view = mountKit((ctx) =>
      h_flex()
        .id('tip-focus-harness')
        .children([
          renderTooltip(ctx, {
            id: 'tip-kbd',
            text: 'Keyboard focus help.',
            anchorLabel: 'First Target',
            onOpenChange: (open, details) => {
              events.push({ open, reason: details.reason, source: details.source });
            },
          }),
          renderButton(ctx, {
            id: 'tip-next-btn',
            label: 'Next Control',
          }),
        ]),
    );

    try {
      expect(findNodeById(view.root(), 'tip-kbd-surface')).toBeNull();

      view.tab();
      expect(view.focusedId()).toBe('tip-kbd-anchor');
      expect(findNodeById(view.root(), 'tip-kbd-surface')).not.toBeNull();
      expect(
        attrOfNode(findNodeById(view.root(), 'tip-kbd-anchor') ?? view.root(), 'aria-describedby'),
      ).toBe('tip-kbd-surface');

      view.pressKey('Escape');
      expect(view.focusedId()).toBe('tip-kbd-anchor');
      expect(findNodeById(view.root(), 'tip-kbd-surface')).toBeNull();

      view.tab();
      expect(view.focusedId()).toBe('tip-next-btn');
      expect(findNodeById(view.root(), 'tip-kbd-surface')).toBeNull();

      view.shiftTab();
      expect(view.focusedId()).toBe('tip-kbd-anchor');
      expect(findNodeById(view.root(), 'tip-kbd-surface')).not.toBeNull();

      view.tab();
      expect(findNodeById(view.root(), 'tip-kbd-surface')).toBeNull();

      expect(events).toEqual([
        { open: true, reason: 'trigger-focus', source: 'keyboard' },
        { open: false, reason: 'escape-key', source: 'keyboard' },
        { open: true, reason: 'trigger-focus', source: 'keyboard' },
        { open: false, reason: 'focus-out', source: 'keyboard' },
      ]);
    } finally {
      view.dispose();
    }
  });

  test('supports headless onFocus, onBlur, hover coexistence, non-interactive anchors, controlled open, and controller', () => {
    const inst = tooltipPrimitive.create({
      id: 'tip-headless',
      text: 'Coexistence check.',
    });
    const anchorPart = inst.part('anchor');
    anchorPart.onFocus?.();
    expect(inst.api.isOpen()).toBe(true);

    anchorPart.onHoverChange?.(true);
    anchorPart.onHoverChange?.(false);
    expect(inst.api.isOpen()).toBe(true);

    anchorPart.onBlur?.();
    expect(inst.api.isOpen()).toBe(false);
    inst.destroy();

    const nonInteractive = mountKit((ctx) =>
      renderTooltip(ctx, {
        id: 'tip-passive-anchor',
        text: 'Hover-only hint.',
        interactive: false,
        anchorLabel: 'Static Badge',
      }),
    );
    try {
      const anchor = findNodeById(nonInteractive.root(), 'tip-passive-anchor-anchor');
      expect(anchor).not.toBeNull();
      if (anchor !== null) {
        expect(tabStopInfoOf(anchor)).toEqual({ tabIndex: null, tabStop: false });
      }
    } finally {
      nonInteractive.dispose();
    }

    const controller = createTooltipController();
    let controlledOpen = false;
    let cancelNext = true;
    const controlledView = mountKit((ctx) =>
      renderTooltip(ctx, {
        id: 'tip-ctrl',
        text: 'Controlled tooltip.',
        open: controlledOpen,
        controller,
        anchorLabel: 'Controlled',
        onOpenChange: (nextOpen, details) => {
          if (cancelNext) {
            details.cancel();
            return;
          }
          controlledOpen = nextOpen;
        },
      }),
    );

    try {
      expect(controller.call((api) => api.open())).toBe(false);
      expect(controlledOpen).toBe(false);

      cancelNext = false;
      expect(controller.call((api) => api.open())).toBe(true);
      expect(controlledOpen).toBe(true);
      controlledView.rerender();
      expect(findNodeById(controlledView.root(), 'tip-ctrl-surface')).not.toBeNull();

      expect(controller.call((api) => api.close())).toBe(true);
      expect(controlledOpen).toBe(false);
      controlledView.rerender();
      expect(findNodeById(controlledView.root(), 'tip-ctrl-surface')).toBeNull();
    } finally {
      controlledView.dispose();
    }
  });

  test('applies all four placements with 6px gap, whitespace_normal wrapping, multi-line preservation, and compact/regular metrics', () => {
    const tokens = resolveKitTokens();
    const placements: ReadonlyArray<{
      readonly side: TooltipPlacement;
      readonly anchorEdge: 'bottom' | 'top' | 'right' | 'left';
      readonly gapMethod: 'mb' | 'mt' | 'mr' | 'ml';
    }> = [
      { side: 'top', anchorEdge: 'bottom', gapMethod: 'mb' },
      { side: 'bottom', anchorEdge: 'top', gapMethod: 'mt' },
      { side: 'left', anchorEdge: 'right', gapMethod: 'mr' },
      { side: 'right', anchorEdge: 'left', gapMethod: 'ml' },
    ];

    for (const spec of placements) {
      const view = mountKit((ctx) =>
        renderTooltip(ctx, {
          id: `tip-place-${spec.side}`,
          placement: spec.side,
          defaultOpen: true,
          text: `Placed ${spec.side}.`,
          anchorLabel: spec.side,
        }),
      );
      try {
        const surface = findNodeById(view.root(), `tip-place-${spec.side}-surface`);
        expect(surface).not.toBeNull();
        if (surface === null) continue;
        expect(attrOfNode(surface, 'data-placement')).toBe(spec.side);
        expect(surface.calls.some((call) => call.method === 'whitespace_normal')).toBe(true);
        expect(readLastCallArg(surface, spec.anchorEdge)).toBe('100%');
        expect(readLastCallArg(surface, spec.gapMethod)).toBe(tokens.space.s6);
        expect(readLastCallArg(surface, 'bg')).toBe(tokens.colors.plate);
        expect(readLastCallArg(surface, 'border')).toBe(tokens.stroke.hairline);
        expect(readLastCallArg(surface, 'border_color')).toBe(tokens.colors.edge);
        expect(readLastCallArg(surface, 'text_color')).toBe(tokens.colors.foreground);
      } finally {
        view.dispose();
      }
    }

    const compactStyle = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'tooltip',
      part: 'surface',
      density: 'compact',
      variant: 'top',
    });
    expect(compactStyle.maxWidth).toBe(280);
    expect(compactStyle.padding).toBe(6);

    const regularStyle = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'tooltip',
      part: 'surface',
      density: 'regular',
      variant: 'bottom',
    });
    expect(regularStyle.maxWidth).toBe(320);
    expect(regularStyle.padding).toBe(8);

    const multilineView = mountKit((ctx) =>
      renderTooltip(ctx, {
        id: 'tip-multiline',
        density: 'compact',
        defaultOpen: true,
        text: 'First line of help.\nSecond line preserved.',
        anchorLabel: 'Multi-line',
      }),
    );

    try {
      const surface = findNodeById(multilineView.root(), 'tip-multiline-surface');
      expect(surface).not.toBeNull();
      if (surface === null) return;
      expect(readLastCallArg(surface, 'max_w')).toBe(280);
      expect(readLastCallArg(surface, 'p')).toBe(6);
      expect(surface.childNodes.length).toBe(2);
      expect(collectNodeText(surface)).toEqual(['First line of help.', 'Second line preserved.']);
      for (const lineNode of surface.childNodes) {
        expect(lineNode.calls.some((call) => call.method === 'whitespace_normal')).toBe(true);
      }
    } finally {
      multilineView.dispose();
    }
  });

  test('suppresses disabled tooltips while supporting disabled-control reason tooltips and renders all catalogue scenes', () => {
    const suppressed = mountKit((ctx) =>
      renderTooltip(ctx, {
        id: 'tip-disabled',
        disabled: true,
        defaultOpen: true,
        text: 'Should remain hidden.',
        anchorLabel: 'Suppressed',
      }),
    );

    try {
      expect(findNodeById(suppressed.root(), 'tip-disabled-surface')).toBeNull();
      const anchor = findNodeById(suppressed.root(), 'tip-disabled-anchor');
      expect(anchor?.tooltipText).toBeNull();
      expect(findNodesBySlot(suppressed.root(), 'tooltip-surface').length).toBe(0);
    } finally {
      suppressed.dispose();
    }

    const reasonView = mountKit((ctx) =>
      renderTooltip(ctx, {
        id: 'tip-disabled-control',
        defaultOpen: true,
        text: 'Unavailable: no build target selected.',
        anchorZone: renderButton(ctx, {
          id: 'tip-disabled-control-btn',
          label: 'Deploy',
          disabled: true,
          focusableWhenDisabled: true,
        }),
      }),
    );

    try {
      const surface = findNodeById(reasonView.root(), 'tip-disabled-control-surface');
      expect(surface).not.toBeNull();
      if (surface !== null) {
        expect(collectNodeText(surface)).toEqual(['Unavailable: no build target selected.']);
      }
    } finally {
      reasonView.dispose();
    }

    const combinedDescriptions = TOOLTIP_CATALOGUE_ENTRY.scenes
      .map((scene) => scene.description)
      .join(' ');
    expect(combinedDescriptions).toContain('Element.tooltip(str)');

    for (const scene of TOOLTIP_CATALOGUE_ENTRY.scenes) {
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
