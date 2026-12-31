import { describe, expect, test } from 'bun:test';
import type { PopupChangeReason } from '../../../../src/lib/simian-herdr-ui/behaviors/popup.ts';
import type { DrawerSide } from '../../../../src/lib/simian-herdr-ui/components/drawer/drawer.ts';
import type { ChangeDetails } from '../../../../src/lib/simian-herdr-ui/store.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { formatPartAddress } = await import('../../../../src/lib/simian-herdr-ui/adapter/host.ts');
const { renderButton } = await import(
  '../../../../src/lib/simian-herdr-ui/components/button/button.ts'
);
const { createDrawerController, drawerPrimitive, renderDrawer } = await import(
  '../../../../src/lib/simian-herdr-ui/components/drawer/drawer.ts'
);
const { renderPopover } = await import(
  '../../../../src/lib/simian-herdr-ui/components/popover/popover.ts'
);
const { DRAWER_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/drawer/scene.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const { checkPattern } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/check-pattern.ts'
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

describe('components/drawer', () => {
  test('passes checkPattern(driver, "dialog") in both non-modal and modal modes with expected ARIA semantics', () => {
    for (const modal of [false, true] as const) {
      const view = mountKit((ctx) =>
        renderDrawer(ctx, {
          id: modal ? 'drw-modal' : 'drw-split',
          side: 'right',
          modal,
          defaultOpen: true,
          triggerLabel: 'Inspect sector',
          title: 'Sector inspector',
          description: 'Active node telemetry.',
          contextZone: div()
            .id(modal ? 'ctx-modal' : 'ctx-split')
            .child('Viewport canvas'),
          bodyZone: div()
            .id(modal ? 'body-modal' : 'body-split')
            .child('Body details'),
          footerZone: div()
            .id(modal ? 'foot-modal' : 'foot-split')
            .child('Footer notes'),
        }),
      );

      try {
        const id = modal ? 'drw-modal' : 'drw-split';
        const root = view.root();
        const trigger = findNodeById(root, `${id}-trigger`);
        const panel = findNodeById(root, `${id}-panel`);
        const title = findNodeById(root, `${id}-title`);
        const description = findNodeById(root, `${id}-description`);
        const close = findNodeById(root, `${id}-close`);
        const veil = findNodeById(root, `${id}-veil`);

        expect(trigger).not.toBeNull();
        expect(panel).not.toBeNull();
        expect(title).not.toBeNull();
        expect(description).not.toBeNull();
        expect(close).not.toBeNull();
        expect(veil !== null).toBe(modal);

        if (trigger !== null) {
          expect(roleOfNode(trigger)).toBe('button');
          expect(attrOfNode(trigger, 'aria-expanded')).toBe('true');
          expect(attrOfNode(trigger, 'aria-controls')).toBe(`${id}-panel`);
          expect(tabStopInfoOf(trigger)).toEqual({ tabIndex: 0, tabStop: true });
        }

        if (panel !== null) {
          expect(roleOfNode(panel)).toBe('dialog');
          expect(attrOfNode(panel, 'aria-modal')).toBe(modal ? 'true' : 'false');
          expect(attrOfNode(panel, 'aria-labelledby')).toBe(`${id}-title`);
          expect(attrOfNode(panel, 'aria-describedby')).toBe(`${id}-description`);
        }

        if (title !== null) {
          expect(roleOfNode(title)).toBe('heading');
          expect(attrOfNode(title, 'aria-level')).toBe('2');
        }

        if (close !== null) {
          expect(roleOfNode(close)).toBe('button');
          expect(attrOfNode(close, 'aria-label')).toBe('Close drawer');
          expect(collectNodeText(close).join('')).toBe('×');
          expect(tabStopInfoOf(close)).toEqual({ tabIndex: 0, tabStop: true });
        }

        checkPattern(view, 'dialog');
        expect(drawerPrimitive.definitionName).toBe('drawer');
      } finally {
        view.dispose();
      }
    }
  });

  test('supports right, left, and bottom sides with inward docked edge rules and custom size', () => {
    const tokens = resolveKitTokens();
    const cases: ReadonlyArray<{
      readonly side: DrawerSide;
      readonly size: number;
      readonly expectedEdge: 'left' | 'right' | 'top';
      readonly expectedSizeMethod: 'w' | 'h';
      readonly panelFirst: boolean;
    }> = [
      {
        side: 'right',
        size: 288,
        expectedEdge: 'left',
        expectedSizeMethod: 'w',
        panelFirst: false,
      },
      {
        side: 'left',
        size: 244,
        expectedEdge: 'right',
        expectedSizeMethod: 'w',
        panelFirst: true,
      },
      {
        side: 'bottom',
        size: 184,
        expectedEdge: 'top',
        expectedSizeMethod: 'h',
        panelFirst: false,
      },
    ];

    for (const c of cases) {
      const style = resolvePartStyle(NEUTRAL_SKIN, tokens, {
        component: 'drawer',
        part: 'panel',
        variant: c.side,
      });
      expect(style.edgeRules?.[c.expectedEdge]?.color).toBe(tokens.colors.accent);
      expect(style.edgeRules?.[c.expectedEdge]?.width).toBe(tokens.stroke.strong);

      const view = mountKit((ctx) =>
        renderDrawer(ctx, {
          id: `drw-${c.side}`,
          side: c.side,
          modal: false,
          defaultOpen: true,
          size: c.size,
          title: `Panel ${c.side}`,
          contextZone: div().id(`ctx-${c.side}`).child('Spatial canvas'),
          bodyZone: div().id(`body-${c.side}`).child('Docked body'),
        }),
      );

      try {
        const root = view.root();
        const panel = findNodeById(root, `drw-${c.side}-panel`);
        const context = findNodesBySlot(root, 'drawer-context')[0];
        const edgeOverlay = findNodeById(root, `drw-${c.side}-panel-edge-${c.expectedEdge}`);

        expect(panel).not.toBeNull();
        expect(context).toBeDefined();
        expect(edgeOverlay).not.toBeNull();

        if (panel !== null) {
          expect(attrOfNode(panel, 'data-side')).toBe(c.side);
          expect(readLastCallArg(panel, c.expectedSizeMethod)).toBe(c.size);
        }

        const firstChild = root.childNodes[0];
        const secondChild = root.childNodes[1];
        if (c.panelFirst) {
          expect(firstChild?.idName).toBe(`drw-${c.side}-panel`);
          expect(secondChild?.idName).toBe(`drw-${c.side}-context`);
        } else {
          expect(firstChild?.idName).toBe(`drw-${c.side}-context`);
          expect(secondChild?.idName).toBe(`drw-${c.side}-panel`);
        }
      } finally {
        view.dispose();
      }
    }
  });

  test('retains visible interactive context in non-modal mode and dismisses modal veil on click', () => {
    let contextClicks = 0;
    const splitView = mountKit((ctx) =>
      renderDrawer(ctx, {
        id: 'drw-non-modal',
        side: 'right',
        modal: false,
        defaultOpen: true,
        title: 'Inspector',
        contextZone: renderButton(ctx, {
          id: 'ctx-action-btn',
          label: 'Ping relay',
          onPress: () => {
            contextClicks += 1;
          },
        }),
        bodyZone: div().id('non-modal-body').child('Details'),
      }),
    );

    try {
      expect(findNodeById(splitView.root(), 'drw-non-modal-veil')).toBeNull();
      expect(findNodeById(splitView.root(), 'ctx-action-btn')).not.toBeNull();
      expect(findNodeById(splitView.root(), 'drw-non-modal-panel')).not.toBeNull();

      splitView.click('ctx-action-btn');
      expect(contextClicks).toBe(1);
      expect(findNodeById(splitView.root(), 'drw-non-modal-panel')).not.toBeNull();
    } finally {
      splitView.dispose();
    }

    const modalReasons: PopupChangeReason[] = [];
    const modalView = mountKit((ctx) =>
      renderDrawer(ctx, {
        id: 'drw-modal-veil',
        side: 'right',
        modal: true,
        defaultOpen: true,
        triggerLabel: 'Open modal',
        title: 'Modal drawer',
        onOpenChange: (_open: boolean, details: ChangeDetails<PopupChangeReason>) => {
          modalReasons.push(details.reason);
        },
        contextZone: div().id('modal-ctx').child('Framed canvas'),
        bodyZone: div().id('modal-body').child('Overlay body'),
      }),
    );

    try {
      expect(findNodeById(modalView.root(), 'modal-ctx')).not.toBeNull();
      expect(findNodeById(modalView.root(), 'drw-modal-veil-veil')).not.toBeNull();
      modalView.focus('drw-modal-veil-close');
      modalView.click('drw-modal-veil-veil');

      expect(findNodeById(modalView.root(), 'drw-modal-veil-panel')).toBeNull();
      expect(findNodeById(modalView.root(), 'drw-modal-veil-veil')).toBeNull();
      expect(modalReasons).toEqual(['outside-press']);
      // Outside-press dismissal does not yank focus back to the trigger.
      expect(modalView.focusedId()).not.toBe('drw-modal-veil-trigger');
    } finally {
      modalView.dispose();
    }

    const nonDismissible = mountKit((ctx) =>
      renderDrawer(ctx, {
        id: 'drw-locked-veil',
        modal: true,
        defaultOpen: true,
        dismissOnOutsidePress: false,
        title: 'Locked modal',
        contextZone: div().id('locked-ctx').child('Canvas'),
      }),
    );

    try {
      nonDismissible.click('drw-locked-veil-veil');
      expect(findNodeById(nonDismissible.root(), 'drw-locked-veil-panel')).not.toBeNull();
    } finally {
      nonDismissible.dispose();
    }
  });

  test('restores focus to invoking trigger on Escape and close button, and supports controlled mode, cancellation, and controller API', () => {
    const events: Array<{ open: boolean; reason: PopupChangeReason }> = [];
    const returnedTargets: string[] = [];
    let cancelNext = false;

    const view = mountKit((ctx) =>
      renderDrawer(ctx, {
        id: 'drw-focus',
        side: 'right',
        modal: true,
        defaultOpen: false,
        triggerLabel: 'Open inspector',
        title: 'Inspector panel',
        onOpenChange: (open: boolean, details: ChangeDetails<PopupChangeReason>) => {
          if (cancelNext) {
            details.cancel();
            return;
          }
          events.push({ open, reason: details.reason });
        },
        onReturnFocus: (targetId: string) => {
          returnedTargets.push(targetId);
        },
        contextZone: div().id('focus-ctx').child('Workspace'),
        bodyZone: div().id('focus-body').child('Inspector content'),
      }),
    );

    try {
      const triggerBefore = findNodeById(view.root(), 'drw-focus-trigger');
      expect(triggerBefore).not.toBeNull();
      if (triggerBefore !== null) {
        expect(attrOfNode(triggerBefore, 'aria-expanded')).toBe('false');
        expect(attrOfNode(triggerBefore, 'aria-controls')).toBeUndefined();
      }
      expect(findNodeById(view.root(), 'drw-focus-panel')).toBeNull();

      // Open via trigger click, focus close button, and press Escape -> focus returns to trigger.
      view.click('drw-focus-trigger');
      expect(findNodeById(view.root(), 'drw-focus-panel')).not.toBeNull();
      view.focus('drw-focus-close');
      expect(view.focusedId()).toBe('drw-focus-close');

      cancelNext = true;
      view.pressKey('Escape');
      expect(findNodeById(view.root(), 'drw-focus-panel')).not.toBeNull();
      cancelNext = false;

      view.pressKey('Escape');
      expect(findNodeById(view.root(), 'drw-focus-panel')).toBeNull();
      expect(view.focusedId()).toBe('drw-focus-trigger');
      expect(view.host.focusedPartAddress()).toBe(formatPartAddress('drw-focus', 'trigger', ''));

      // Reopen with Enter on focused trigger, then click close button -> focus returns to trigger.
      view.pressKey('Enter');
      expect(findNodeById(view.root(), 'drw-focus-panel')).not.toBeNull();
      view.click('drw-focus-close');
      expect(findNodeById(view.root(), 'drw-focus-panel')).toBeNull();
      expect(view.focusedId()).toBe('drw-focus-trigger');

      expect(events).toEqual([
        { open: true, reason: 'trigger-press' },
        { open: false, reason: 'escape-key' },
        { open: true, reason: 'trigger-key' },
        { open: false, reason: 'close-press' },
      ]);
      expect(returnedTargets).toEqual([
        formatPartAddress('drw-focus', 'trigger', ''),
        formatPartAddress('drw-focus', 'trigger', ''),
      ]);
    } finally {
      view.dispose();
    }

    let controlledOpen = false;
    const controller = createDrawerController();
    const controlled = mountKit((ctx) =>
      renderDrawer(ctx, {
        id: 'drw-ctrl',
        open: controlledOpen,
        side: 'left',
        controller,
        triggerLabel: 'Toggle drawer',
        title: 'Controlled drawer',
        onOpenChange: (next: boolean) => {
          controlledOpen = next;
        },
        contextZone: div().id('ctrl-ctx').child('Canvas'),
      }),
    );

    try {
      expect(controller.call((api) => api.isOpen())).toBe(false);
      expect(controller.call((api) => api.getSide())).toBe('left');
      expect(controller.call((api) => api.isModal())).toBe(false);

      controller.call((api) => api.open());
      controlled.rerender();
      expect(controlledOpen).toBe(true);
      expect(findNodeById(controlled.root(), 'drw-ctrl-panel')).not.toBeNull();

      controller.call((api) => api.close());
      controlled.rerender();
      expect(controlledOpen).toBe(false);
      expect(findNodeById(controlled.root(), 'drw-ctrl-panel')).toBeNull();
    } finally {
      controlled.dispose();
    }

    const disabledView = mountKit((ctx) =>
      renderDrawer(ctx, {
        id: 'drw-dis',
        disabled: true,
        triggerLabel: 'Locked drawer',
        title: 'Unavailable',
        contextZone: div().id('dis-ctx').child('Canvas'),
      }),
    );

    try {
      disabledView.click('drw-dis-trigger');
      expect(findNodeById(disabledView.root(), 'drw-dis-panel')).toBeNull();
    } finally {
      disabledView.dispose();
    }
  });

  test('renders every scene in DRAWER_CATALOGUE_ENTRY cleanly without duplicate IDs', () => {
    expect(DRAWER_CATALOGUE_ENTRY.id).toBe('drawer');
    expect(DRAWER_CATALOGUE_ENTRY.title).toBe('Drawer');
    expect(DRAWER_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(DRAWER_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of DRAWER_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      try {
        expect(view.root().childNodes.length).toBeGreaterThan(0);
        expect(findDuplicateIds(view.root())).toEqual([]);
      } finally {
        view.dispose();
      }
    }
  });

  test('holds keyboard focus inside a modal drawer while leaving non-modal drawers and popovers untrapped', () => {
    const modalController = createDrawerController();
    const modalView = mountKit((ctx) =>
      div()
        .id('drw-trap-workspace')
        .children([
          renderButton(ctx, { id: 'drw-bg-before', label: 'Header action' }),
          renderDrawer(ctx, {
            id: 'drw-trap-modal',
            side: 'right',
            modal: true,
            defaultOpen: false,
            controller: modalController,
            triggerLabel: 'Open handoff',
            title: 'Relay handoff',
            contextZone: renderButton(ctx, { id: 'drw-ctx-btn', label: 'Ping sector' }),
            bodyZone: renderButton(ctx, { id: 'drw-body-btn', label: 'Inspect node' }),
            footerZone: [
              renderButton(ctx, {
                id: 'drw-cancel-btn',
                label: 'Cancel',
                variant: 'outline',
                onPress: () => {
                  modalController.call((api) => api.close('close-press', 'pointer'));
                },
              }),
              renderButton(ctx, {
                id: 'drw-apply-btn',
                label: 'Apply',
                variant: 'solid',
                onPress: () => {
                  modalController.call((api) => api.close('close-press', 'pointer'));
                },
              }),
            ],
          }),
          renderButton(ctx, { id: 'drw-bg-after', label: 'Footer action' }),
        ]),
    );

    try {
      expect(modalView.tabStops().map((n) => n.idName)).toEqual([
        'drw-bg-before',
        'drw-ctx-btn',
        'drw-trap-modal-trigger',
        'drw-bg-after',
      ]);

      modalView.click('drw-trap-modal-trigger');
      expect(findNodeById(modalView.root(), 'drw-trap-modal-panel')).not.toBeNull();
      expect(modalView.focusedId()).toBe('drw-trap-modal-close');
      expect(modalView.tabStops().map((n) => n.idName)).toEqual([
        'drw-trap-modal-close',
        'drw-body-btn',
        'drw-cancel-btn',
        'drw-apply-btn',
      ]);

      expect(modalView.shiftTab()?.idName).toBe('drw-apply-btn');
      expect(modalView.tab()?.idName).toBe('drw-trap-modal-close');
      expect(modalView.tab()?.idName).toBe('drw-body-btn');

      modalView.pressKey('Escape');
      expect(findNodeById(modalView.root(), 'drw-trap-modal-panel')).toBeNull();
      expect(modalView.focusedId()).toBe('drw-trap-modal-trigger');
      expect(modalView.tabStops().map((n) => n.idName)).toEqual([
        'drw-bg-before',
        'drw-ctx-btn',
        'drw-trap-modal-trigger',
        'drw-bg-after',
      ]);
    } finally {
      modalView.dispose();
    }

    // Non-modal Drawer and open Popover must NOT trap Tab or hide surrounding controls.
    const splitView = mountKit((ctx) =>
      div()
        .id('drw-split-workspace')
        .children([
          renderButton(ctx, { id: 'drw-split-before', label: 'Before split' }),
          renderDrawer(ctx, {
            id: 'drw-split-open',
            side: 'right',
            modal: false,
            defaultOpen: true,
            title: 'Live inspector',
            contextZone: renderButton(ctx, { id: 'drw-split-ctx-btn', label: 'Canvas action' }),
            footerZone: renderButton(ctx, { id: 'drw-split-foot-btn', label: 'Save' }),
          }),
          renderPopover(ctx, {
            id: 'pop-open',
            defaultOpen: true,
            triggerLabel: 'Details',
            title: 'Relay details',
            contentZone: renderButton(ctx, { id: 'pop-body-btn', label: 'Copy address' }),
          }),
        ]),
    );

    try {
      expect(splitView.tabStops().map((n) => n.idName)).toEqual([
        'drw-split-before',
        'drw-split-ctx-btn',
        'drw-split-open-close',
        'drw-split-foot-btn',
        'pop-open-trigger',
        'pop-open-close',
        'pop-body-btn',
      ]);
      splitView.focus('pop-body-btn');
      expect(splitView.tab()).toBeNull();
    } finally {
      splitView.dispose();
    }

    // Modal Drawer with containFocus: false leaves aria-modal="false", takes no focus, and does not trap Tab.
    const previewModal = mountKit((ctx) =>
      div()
        .id('drw-preview-workspace')
        .children([
          renderButton(ctx, { id: 'drw-preview-before', label: 'Before' }),
          renderDrawer(ctx, {
            id: 'drw-preview-modal',
            side: 'right',
            modal: true,
            containFocus: false,
            defaultOpen: true,
            title: 'Preview modal drawer',
            contextZone: renderButton(ctx, { id: 'drw-preview-ctx', label: 'Context' }),
            footerZone: renderButton(ctx, { id: 'drw-preview-ok', label: 'OK' }),
          }),
          renderButton(ctx, { id: 'drw-preview-after', label: 'After' }),
        ]),
    );
    try {
      expect(previewModal.host.hasActiveModalLayer()).toBe(false);
      expect(previewModal.focusedId()).toBeNull();
      expect(
        attrOfNode(
          findNodeById(previewModal.root(), 'drw-preview-modal-panel') as never,
          'aria-modal',
        ),
      ).toBe('false');
      expect(previewModal.tabStops().map((n) => n.idName)).toEqual([
        'drw-preview-before',
        'drw-preview-ctx',
        'drw-preview-modal-close',
        'drw-preview-ok',
        'drw-preview-after',
      ]);
    } finally {
      previewModal.dispose();
    }
  });
});
