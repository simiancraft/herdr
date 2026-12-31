import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { renderButton } = await import(
  '../../../../src/lib/simian-herdr-ui/components/button/button.ts'
);
const { createDialogController, dialogPrimitive, renderDialog } = await import(
  '../../../../src/lib/simian-herdr-ui/components/dialog/dialog.ts'
);
const { DIALOG_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/dialog/scene.ts'
);
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const { checkPattern } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/check-pattern.ts'
);
const {
  accessibleNameOf,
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
  DialogChangeReason,
  DialogOptions,
  DialogPartState,
  DialogRenderOptions,
  DialogRole,
  DialogZone,
} from '../../../../src/lib/simian-herdr-ui/components/dialog/dialog.ts';

describe('components/dialog', () => {
  test('passes WAI-ARIA checkPattern(driver, "dialog") with full modal semantics and neutral skin tokens', () => {
    const tokens = resolveKitTokens();
    const bodyZone: DialogZone = div().id('dlg-pattern-body-copy').child('Concurrency limit: 4');
    const view = mountKit((ctx) =>
      renderDialog(ctx, {
        id: 'dlg-pattern',
        defaultOpen: true,
        triggerLabel: 'Open task',
        title: 'Mission configuration',
        description: 'Review parameters before dispatching the run.',
        bodyZone,
        footerZone: [
          renderButton(ctx, { id: 'dlg-pattern-cancel', label: 'Cancel', variant: 'outline' }),
          renderButton(ctx, { id: 'dlg-pattern-save', label: 'Save', variant: 'solid' }),
        ],
      }),
    );

    try {
      const root = view.root();
      const trigger = findNodeById(root, 'dlg-pattern-trigger');
      const veil = findNodeById(root, 'dlg-pattern-veil');
      const panel = findNodeById(root, 'dlg-pattern-panel');
      const header = findNodeById(root, 'dlg-pattern-header');
      const title = findNodeById(root, 'dlg-pattern-title');
      const description = findNodeById(root, 'dlg-pattern-description');
      const footer = findNodeById(root, 'dlg-pattern-footer');
      const closeBtn = findNodeById(root, 'dlg-pattern-close');

      expect(trigger).not.toBeNull();
      expect(veil).not.toBeNull();
      expect(panel).not.toBeNull();
      expect(header).not.toBeNull();
      expect(title).not.toBeNull();
      expect(description).not.toBeNull();
      expect(footer).not.toBeNull();
      expect(closeBtn).not.toBeNull();

      if (
        trigger === null ||
        veil === null ||
        panel === null ||
        header === null ||
        title === null ||
        description === null ||
        footer === null ||
        closeBtn === null
      ) {
        return;
      }

      expect(roleOfNode(trigger)).toBe('button');
      expect(attrOfNode(trigger, 'aria-haspopup')).toBe('dialog');
      expect(attrOfNode(trigger, 'aria-expanded')).toBe('true');
      expect(attrOfNode(trigger, 'aria-controls')).toBe('dlg-pattern-panel');

      expect(roleOfNode(panel)).toBe('dialog');
      expect(gpuiRoleOfNode(panel)).toBe('dialog');
      expect(attrOfNode(panel, 'aria-modal')).toBe('true');
      expect(attrOfNode(panel, 'aria-labelledby')).toBe('dlg-pattern-title');
      expect(attrOfNode(panel, 'aria-describedby')).toBe('dlg-pattern-description');
      expect(attrOfNode(panel, 'data-dismissible')).toBe('true');
      expect(accessibleNameOf(panel, root)).toBe('Mission configuration');

      expect(roleOfNode(title)).toBe('heading');
      expect(attrOfNode(title, 'aria-level')).toBe('2');
      expect(collectNodeText(title)).toEqual(['Mission configuration']);
      expect(collectNodeText(description)).toEqual([
        'Review parameters before dispatching the run.',
      ]);

      expect(roleOfNode(closeBtn)).toBe('button');
      expect(attrOfNode(closeBtn, 'aria-label')).toBe('Close dialog');
      expect(collectNodeText(closeBtn)).toEqual(['×']);
      expect(tabStopInfoOf(closeBtn)).toEqual({ tabIndex: 0, tabStop: true });

      expect(readLastCallArg(veil, 'bg')).toBe(tokens.colors.veil);
      expect(readLastCallArg(panel, 'bg')).toBe(tokens.colors.surface);
      expect(readLastCallArg(panel, 'border')).toBe(tokens.stroke.hairline);
      expect(readLastCallArg(panel, 'border_color')).toBe(tokens.colors.edge);
      expect(readLastCallArg(header, 'bg')).toBe(tokens.colors.plate);
      expect(readLastCallArg(footer, 'border_t')).toBe(tokens.stroke.hairline);
      expect(readLastCallArg(footer, 'border_color')).toBe(tokens.colors.rule);

      expect(() => checkPattern(view, 'dialog')).not.toThrow();
      expect(findNodeById(view.root(), 'dlg-pattern-panel')).toBeNull();
      expect(dialogPrimitive.definitionName).toBe('dialog');
    } finally {
      view.dispose();
    }
  });

  test('opens from trigger, dismisses via Escape, close button, and outside veil press, and restores focus to invoking trigger', () => {
    const events: Array<{ open: boolean; reason: DialogChangeReason; source: string }> = [];
    const returnedTargets: string[] = [];

    const view = mountKit((ctx) =>
      renderDialog(ctx, {
        id: 'dlg-flow',
        defaultOpen: false,
        triggerLabel: 'Configure run',
        title: 'Configure run',
        bodyZone: renderButton(ctx, { id: 'dlg-flow-inside-btn', label: 'Run check' }),
        onOpenChange: (open, details) => {
          events.push({ open, reason: details.reason, source: details.source });
        },
        onReturnFocus: (targetId) => {
          returnedTargets.push(targetId);
        },
      }),
    );

    try {
      const closedTrigger = findNodeById(view.root(), 'dlg-flow-trigger');
      expect(closedTrigger).not.toBeNull();
      if (closedTrigger === null) return;
      expect(attrOfNode(closedTrigger, 'aria-expanded')).toBe('false');
      expect(attrOfNode(closedTrigger, 'aria-controls')).toBeUndefined();
      expect(findNodeById(view.root(), 'dlg-flow-veil')).toBeNull();
      expect(findNodeById(view.root(), 'dlg-flow-panel')).toBeNull();

      // Open via trigger click, focus inside, and dismiss with Escape -> restores focus to trigger.
      view.click('dlg-flow-trigger');
      expect(findNodeById(view.root(), 'dlg-flow-panel')).not.toBeNull();
      expect(
        attrOfNode(findNodeById(view.root(), 'dlg-flow-trigger') ?? view.root(), 'aria-expanded'),
      ).toBe('true');

      view.focus('dlg-flow-inside-btn');
      expect(view.focusedId()).toBe('dlg-flow-inside-btn');

      view.pressKey('Escape');
      expect(findNodeById(view.root(), 'dlg-flow-panel')).toBeNull();
      expect(view.focusedId()).toBe('dlg-flow-trigger');
      expect(findNodeById(view.root(), 'dlg-flow-trigger-focus-ring')).not.toBeNull();

      // Open via keyboard on trigger, focus close button, and dismiss via close button -> restores focus.
      view.pressKey('Enter');
      expect(findNodeById(view.root(), 'dlg-flow-panel')).not.toBeNull();

      view.focus('dlg-flow-close');
      expect(findNodeById(view.root(), 'dlg-flow-close-focus-ring')).not.toBeNull();

      view.click('dlg-flow-close');
      expect(findNodeById(view.root(), 'dlg-flow-panel')).toBeNull();
      expect(view.focusedId()).toBe('dlg-flow-trigger');

      // Open again, click inside panel (must not dismiss), then click outside veil -> dismisses without focus yank.
      view.click('dlg-flow-trigger');
      expect(findNodeById(view.root(), 'dlg-flow-panel')).not.toBeNull();

      view.click('dlg-flow-panel');
      expect(findNodeById(view.root(), 'dlg-flow-panel')).not.toBeNull();

      view.click('dlg-flow-veil');
      expect(findNodeById(view.root(), 'dlg-flow-panel')).toBeNull();

      expect(returnedTargets).toEqual(['dlg-flow:trigger', 'dlg-flow:trigger']);
      expect(events).toEqual([
        { open: true, reason: 'trigger-press', source: 'pointer' },
        { open: false, reason: 'escape-key', source: 'keyboard' },
        { open: true, reason: 'trigger-key', source: 'keyboard' },
        { open: false, reason: 'close-press', source: 'pointer' },
        { open: true, reason: 'trigger-press', source: 'pointer' },
        { open: false, reason: 'outside-press', source: 'pointer' },
      ]);
    } finally {
      view.dispose();
    }
  });

  test('enforces dismissOnEscape: false and dismissOnOutsidePress: false guards while allowing close button or controller', () => {
    const controller = createDialogController();
    const view = mountKit((ctx) =>
      renderDialog(ctx, {
        id: 'dlg-locked',
        defaultOpen: true,
        dismissOnEscape: false,
        dismissOnOutsidePress: false,
        showCloseButton: false,
        controller,
        ariaLabel: 'Locked migration dialog',
        bodyZone: div().id('dlg-locked-copy').child('Migration in progress'),
        footerZone: renderButton(ctx, { id: 'dlg-locked-btn', label: 'Details' }),
      }),
    );

    try {
      const root = view.root();
      const panel = findNodeById(root, 'dlg-locked-panel');
      expect(panel).not.toBeNull();
      if (panel === null) return;

      expect(attrOfNode(panel, 'aria-label')).toBe('Locked migration dialog');
      expect(attrOfNode(panel, 'aria-labelledby')).toBeUndefined();
      expect(attrOfNode(panel, 'aria-describedby')).toBeUndefined();
      expect(attrOfNode(panel, 'data-dismissible')).toBe('false');
      expect(findNodesBySlot(root, 'dialog-trigger').length).toBe(0);
      expect(findNodesBySlot(root, 'dialog-close').length).toBe(0);

      // checkPattern verifies non-dismissible dialog semantics without expecting Escape to close it.
      expect(() => checkPattern(view, 'dialog')).not.toThrow();

      view.focus('dlg-locked-btn');
      view.pressKey('Escape');
      expect(findNodeById(view.root(), 'dlg-locked-panel')).not.toBeNull();

      view.click('dlg-locked-veil');
      expect(findNodeById(view.root(), 'dlg-locked-panel')).not.toBeNull();

      expect(controller.call((api) => api.close('imperative', 'programmatic'))).toBe(true);
      view.rerender();
      expect(findNodeById(view.root(), 'dlg-locked-panel')).toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('supports controlled open, cancelable onOpenChange, and reusable alertdialog role framing', () => {
    let controlledOpen = false;
    let cancelNext = true;
    const reasons: DialogChangeReason[] = [];
    const role: DialogRole = 'alertdialog';

    const view = mountKit((ctx) => {
      const opts: DialogRenderOptions = {
        id: 'dlg-ctrl',
        role,
        open: controlledOpen,
        triggerLabel: 'Delete snapshot',
        title: 'Delete snapshot?',
        description: 'This removes the stored build snapshot permanently.',
        onOpenChange: (nextOpen, details) => {
          if (cancelNext) {
            details.cancel();
            return;
          }
          reasons.push(details.reason);
          controlledOpen = nextOpen;
        },
        footerZone: renderButton(ctx, { id: 'dlg-ctrl-confirm', label: 'Confirm' }),
      };
      return renderDialog(ctx, opts);
    });

    try {
      // Canceled open keeps controlled dialog closed.
      view.click('dlg-ctrl-trigger');
      expect(controlledOpen).toBe(false);
      expect(findNodeById(view.root(), 'dlg-ctrl-panel')).toBeNull();

      // Uncanceled open mounts alertdialog panel.
      cancelNext = false;
      view.click('dlg-ctrl-trigger');
      expect(controlledOpen).toBe(true);
      const panel = findNodeById(view.root(), 'dlg-ctrl-panel');
      expect(panel).not.toBeNull();
      if (panel !== null) {
        expect(roleOfNode(panel)).toBe('alertdialog');
        expect(gpuiRoleOfNode(panel)).toBe('alert_dialog');
      }

      // Canceled Escape keeps controlled dialog open.
      cancelNext = true;
      view.focus('dlg-ctrl-confirm');
      view.pressKey('Escape');
      expect(controlledOpen).toBe(true);
      expect(findNodeById(view.root(), 'dlg-ctrl-panel')).not.toBeNull();

      // Uncanceled Escape closes controlled dialog and returns focus to trigger.
      cancelNext = false;
      view.pressKey('Escape');
      expect(controlledOpen).toBe(false);
      expect(findNodeById(view.root(), 'dlg-ctrl-panel')).toBeNull();
      expect(view.focusedId()).toBe('dlg-ctrl-trigger');
      expect(reasons).toEqual(['trigger-press', 'escape-key']);

      // Exercise typed options/state exports directly for headless composition.
      const headlessOpts: DialogOptions = {
        id: 'dlg-headless-types',
        title: 'Headless',
        defaultOpen: true,
      };
      const inst = dialogPrimitive.create(headlessOpts);
      const partState: DialogPartState = inst.part('panel').state;
      expect(partState.open).toBe(true);
      expect(partState.dismissOnEscape).toBe(true);
      inst.destroy();
    } finally {
      view.dispose();
    }
  });

  test('renders every scene in DIALOG_CATALOGUE_ENTRY cleanly without duplicate IDs', () => {
    expect(DIALOG_CATALOGUE_ENTRY.id).toBe('dialog');
    expect(DIALOG_CATALOGUE_ENTRY.title).toBe('Dialog');
    expect(DIALOG_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(DIALOG_CATALOGUE_ENTRY.parts).toEqual([
      'root',
      'trigger',
      'veil',
      'panel',
      'header',
      'title',
      'description',
      'body',
      'footer',
      'close',
    ]);
    expect(DIALOG_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of DIALOG_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      try {
        expect(view.root().childNodes.length).toBeGreaterThan(0);
        expect(findDuplicateIds(view.root())).toEqual([]);
      } finally {
        view.dispose();
      }
    }
  });

  test('holds keyboard focus inside an open dialog, wraps Tab and Shift+Tab, gives topmost stacked dialog precedence, and returns focus to opener', () => {
    let outerOpen = false;
    let nestedOpen = false;
    const outerController = createDialogController();
    const nestedController = createDialogController();

    const view = mountKit((ctx) =>
      div()
        .id('dlg-trap-workspace')
        .children([
          renderButton(ctx, { id: 'dlg-bg-before', label: 'Before workspace' }),
          renderButton(ctx, {
            id: 'dlg-ext-open',
            label: 'External open',
            onPress: () => {
              outerOpen = true;
            },
          }),
          renderDialog(ctx, {
            id: 'dlg-trap',
            open: outerOpen,
            controller: outerController,
            triggerLabel: 'Inline trigger',
            title: 'Primary dialog',
            onOpenChange: (next) => {
              outerOpen = next;
              if (!next) nestedOpen = false;
            },
            bodyZone: [
              renderButton(ctx, { id: 'dlg-trap-field', label: 'Edit quota' }),
              renderDialog(ctx, {
                id: 'dlg-nested',
                open: nestedOpen,
                controller: nestedController,
                showCloseButton: false,
                triggerLabel: 'Open nested confirmation',
                title: 'Nested confirmation',
                onOpenChange: (next) => {
                  nestedOpen = next;
                },
                footerZone: [
                  renderButton(ctx, {
                    id: 'dlg-nested-back',
                    label: 'Back',
                    variant: 'outline',
                    onPress: () => {
                      nestedController.call((api) => api.close('close-press', 'pointer'));
                    },
                  }),
                  renderButton(ctx, {
                    id: 'dlg-nested-apply',
                    label: 'Apply nested',
                    variant: 'solid',
                    onPress: () => {
                      nestedController.call((api) => api.close('close-press', 'pointer'));
                    },
                  }),
                ],
              }),
            ],
            footerZone: [
              renderButton(ctx, {
                id: 'dlg-trap-cancel',
                label: 'Cancel',
                variant: 'outline',
                onPress: () => {
                  outerController.call((api) => api.close('close-press', 'pointer'));
                },
              }),
              renderButton(ctx, {
                id: 'dlg-trap-save',
                label: 'Save',
                variant: 'solid',
                onPress: () => {
                  outerController.call((api) => api.close('close-press', 'pointer'));
                },
              }),
            ],
          }),
          renderButton(ctx, { id: 'dlg-bg-after', label: 'After workspace' }),
        ]),
    );

    try {
      expect(view.tabStops().map((n) => n.idName)).toEqual([
        'dlg-bg-before',
        'dlg-ext-open',
        'dlg-trap-trigger',
        'dlg-bg-after',
      ]);

      // Open from external control: focus starts inside, background stops disappear, Tab & Shift+Tab wrap.
      view.click('dlg-ext-open');
      expect(outerOpen).toBe(true);
      expect(view.focusedId()).toBe('dlg-trap-close');
      expect(view.tabStops().map((n) => n.idName)).toEqual([
        'dlg-trap-close',
        'dlg-trap-field',
        'dlg-nested-trigger',
        'dlg-trap-cancel',
        'dlg-trap-save',
      ]);

      expect(view.shiftTab()?.idName).toBe('dlg-trap-save');
      expect(view.tab()?.idName).toBe('dlg-trap-close');
      expect(view.tab()?.idName).toBe('dlg-trap-field');
      expect(view.tab()?.idName).toBe('dlg-nested-trigger');

      // Open stacked nested dialog: topmost modal layer wins and holds Tab until closed.
      view.pressKey('Enter');
      expect(nestedOpen).toBe(true);
      expect(view.focusedId()).toBe('dlg-nested-back');
      expect(view.tabStops().map((n) => n.idName)).toEqual(['dlg-nested-back', 'dlg-nested-apply']);

      expect(view.tab()?.idName).toBe('dlg-nested-apply');
      expect(view.tab()?.idName).toBe('dlg-nested-back');
      expect(view.shiftTab()?.idName).toBe('dlg-nested-apply');

      // Escape closes only topmost nested dialog and restores focus to its trigger inside primary dialog.
      view.pressKey('Escape');
      expect(nestedOpen).toBe(false);
      expect(outerOpen).toBe(true);
      expect(view.focusedId()).toBe('dlg-nested-trigger');
      expect(view.tabStops().map((n) => n.idName)).toEqual([
        'dlg-trap-close',
        'dlg-trap-field',
        'dlg-nested-trigger',
        'dlg-trap-cancel',
        'dlg-trap-save',
      ]);

      // Closing primary dialog returns focus to the external button that opened it.
      view.pressKey('Escape');
      expect(outerOpen).toBe(false);
      expect(view.focusedId()).toBe('dlg-ext-open');
      expect(view.tabStops().map((n) => n.idName)).toEqual([
        'dlg-bg-before',
        'dlg-ext-open',
        'dlg-trap-trigger',
        'dlg-bg-after',
      ]);
    } finally {
      view.dispose();
    }

    // containFocus: false leaves aria-modal="false", does not register as modal or take focus, and keeps normal tab order.
    const inlineView = mountKit((ctx) =>
      div()
        .id('dlg-inline-workspace')
        .children([
          renderButton(ctx, { id: 'dlg-inline-before', label: 'Before' }),
          renderDialog(ctx, {
            id: 'dlg-inline',
            defaultOpen: true,
            containFocus: false,
            title: 'Inline preview dialog',
            footerZone: renderButton(ctx, { id: 'dlg-inline-ok', label: 'OK' }),
          }),
          renderButton(ctx, { id: 'dlg-inline-after', label: 'After' }),
        ]),
    );
    try {
      expect(inlineView.host.hasActiveModalLayer()).toBe(false);
      expect(inlineView.focusedId()).toBeNull();
      expect(
        attrOfNode(findNodeById(inlineView.root(), 'dlg-inline-panel') as never, 'aria-modal'),
      ).toBe('false');
      expect(inlineView.tabStops().map((n) => n.idName)).toEqual([
        'dlg-inline-before',
        'dlg-inline-close',
        'dlg-inline-ok',
        'dlg-inline-after',
      ]);
    } finally {
      inlineView.dispose();
    }
  });
});
