import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { renderButton } = await import(
  '../../../../src/lib/simian-herdr-ui/components/button/button.ts'
);
const { alertDialogPrimitive, createAlertDialogController, renderAlertDialog } = await import(
  '../../../../src/lib/simian-herdr-ui/components/alert-dialog/alert-dialog.ts'
);
const { ALERT_DIALOG_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/alert-dialog/scene.ts'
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
  AlertDialogActionDetails,
  AlertDialogChangeReason,
  AlertDialogOptions,
  AlertDialogPartState,
  AlertDialogRenderOptions,
} from '../../../../src/lib/simian-herdr-ui/components/alert-dialog/alert-dialog.ts';

describe('components/alert-dialog', () => {
  test('passes WAI-ARIA checkPattern(driver, "alertdialog") with explicit decision semantics and neutral skin tokens', () => {
    const tokens = resolveKitTokens();
    const renderOptions: AlertDialogRenderOptions = {
      id: 'ad-pattern',
      defaultOpen: true,
      triggerLabel: 'Purge archive',
      title: 'Purge telemetry archive?',
      description: 'This permanently deletes 14 days of stored telemetry.',
      bodyZone: div().id('ad-pattern-body-copy').child('Affected region: us-east-1'),
      cancelLabel: 'Cancel',
      confirmLabel: 'Purge archive',
    };
    const view = mountKit((ctx) => renderAlertDialog(ctx, renderOptions));

    try {
      const root = view.root();
      const trigger = findNodeById(root, 'ad-pattern-trigger');
      const veil = findNodeById(root, 'ad-pattern-veil');
      const panel = findNodeById(root, 'ad-pattern-panel');
      const symbol = findNodeById(root, 'ad-pattern-symbol');
      const title = findNodeById(root, 'ad-pattern-title');
      const description = findNodeById(root, 'ad-pattern-description');
      const body = findNodeById(root, 'ad-pattern-body');
      const footer = findNodeById(root, 'ad-pattern-footer');
      const cancelBtn = findNodeById(root, 'ad-pattern-cancel');
      const confirmBtn = findNodeById(root, 'ad-pattern-confirm');

      expect(trigger).not.toBeNull();
      expect(veil).not.toBeNull();
      expect(panel).not.toBeNull();
      expect(symbol).not.toBeNull();
      expect(title).not.toBeNull();
      expect(description).not.toBeNull();
      expect(body).not.toBeNull();
      expect(footer).not.toBeNull();
      expect(cancelBtn).not.toBeNull();
      expect(confirmBtn).not.toBeNull();

      if (
        trigger === null ||
        veil === null ||
        panel === null ||
        symbol === null ||
        title === null ||
        description === null ||
        body === null ||
        footer === null ||
        cancelBtn === null ||
        confirmBtn === null
      ) {
        return;
      }

      expect(roleOfNode(panel)).toBe('alertdialog');
      expect(gpuiRoleOfNode(panel)).toBe('alert_dialog');
      expect(attrOfNode(panel, 'aria-modal')).toBe('true');
      expect(attrOfNode(panel, 'aria-labelledby')).toBe('ad-pattern-title');
      expect(attrOfNode(panel, 'aria-describedby')).toBe('ad-pattern-description');
      expect(attrOfNode(panel, 'data-dismissible')).toBe('true');
      expect(accessibleNameOf(panel, root)).toContain('Purge telemetry archive?');

      expect(attrOfNode(veil, 'data-dismissible')).toBe('false');
      expect(findNodesBySlot(root, 'dialog-close').length).toBe(0);
      expect(attrOfNode(symbol, 'aria-hidden')).toBe('true');
      expect(attrOfNode(symbol, 'data-tone')).toBe('danger');
      expect(collectNodeText(symbol)).toEqual(['✕']);

      expect(collectNodeText(cancelBtn)).toEqual(['Cancel']);
      expect(collectNodeText(confirmBtn)).toEqual(['Purge archive']);
      expect(tabStopInfoOf(cancelBtn)).toEqual({ tabIndex: 0, tabStop: true });
      expect(tabStopInfoOf(confirmBtn)).toEqual({ tabIndex: 0, tabStop: true });

      expect(readLastCallArg(panel, 'border_color')).toBe(tokens.colors.danger);
      expect(readLastCallArg(symbol, 'bg')).toBe(tokens.colors.dangerSubtle);
      expect(readLastCallArg(cancelBtn, 'bg')).toBe(tokens.colors.transparent);
      expect(readLastCallArg(confirmBtn, 'bg')).toBe(tokens.colors.danger);

      expect(() => checkPattern(view, 'alertdialog')).not.toThrow();
      expect(findNodeById(view.root(), 'ad-pattern-panel')).toBeNull();
      expect(alertDialogPrimitive.definitionName).toBe('alert-dialog');
    } finally {
      view.dispose();
    }
  });

  test('ignores outside veil press by default and distinguishes Cancel vs Confirm with trigger focus return', () => {
    const cancelEvents: AlertDialogActionDetails[] = [];
    const confirmEvents: AlertDialogActionDetails[] = [];
    const openEvents: Array<{ open: boolean; reason: AlertDialogChangeReason; source: string }> =
      [];
    const returnedTargets: string[] = [];

    const view = mountKit((ctx) =>
      renderAlertDialog(ctx, {
        id: 'ad-decision',
        defaultOpen: false,
        triggerLabel: 'Terminate worker',
        title: 'Terminate worker node-07?',
        description: 'Active work on node-07 will be aborted immediately.',
        cancelLabel: 'Cancel',
        confirmLabel: 'Terminate worker',
        onCancel: (details) => {
          cancelEvents.push(details);
        },
        onConfirm: (details) => {
          confirmEvents.push(details);
        },
        onOpenChange: (open, details) => {
          openEvents.push({ open, reason: details.reason, source: details.source });
        },
        onReturnFocus: (targetId) => {
          returnedTargets.push(targetId);
        },
      }),
    );

    try {
      expect(findNodeById(view.root(), 'ad-decision-panel')).toBeNull();

      // Open from trigger, verify outside veil click does NOT dismiss the alert dialog.
      view.click('ad-decision-trigger');
      expect(findNodeById(view.root(), 'ad-decision-panel')).not.toBeNull();

      view.click('ad-decision-veil');
      expect(findNodeById(view.root(), 'ad-decision-panel')).not.toBeNull();
      expect(cancelEvents.length).toBe(0);
      expect(confirmEvents.length).toBe(0);

      // Explicit Cancel invokes onCancel, closes with close-press, and restores focus to trigger.
      view.focus('ad-decision-cancel');
      view.click('ad-decision-cancel');
      expect(findNodeById(view.root(), 'ad-decision-panel')).toBeNull();
      expect(view.focusedId()).toBe('ad-decision-trigger');
      expect(findNodeById(view.root(), 'ad-decision-trigger-focus-ring')).not.toBeNull();
      expect(cancelEvents.length).toBe(1);
      expect(confirmEvents.length).toBe(0);

      // Reopen via keyboard on trigger and choose Confirm via keyboard -> restores focus to trigger.
      view.pressKey('Enter');
      expect(findNodeById(view.root(), 'ad-decision-panel')).not.toBeNull();

      view.focus('ad-decision-confirm');
      view.pressKey('Enter');
      expect(findNodeById(view.root(), 'ad-decision-panel')).toBeNull();
      expect(view.focusedId()).toBe('ad-decision-trigger');
      expect(cancelEvents.length).toBe(1);
      expect(confirmEvents.length).toBe(1);
      expect(confirmEvents[0]?.source).toBe('keyboard');
      expect(returnedTargets).toEqual(['ad-decision:trigger', 'ad-decision:trigger']);
      expect(openEvents).toEqual([
        { open: true, reason: 'trigger-press', source: 'pointer' },
        { open: false, reason: 'close-press', source: 'pointer' },
        { open: true, reason: 'trigger-key', source: 'keyboard' },
        { open: false, reason: 'close-press', source: 'keyboard' },
      ]);
    } finally {
      view.dispose();
    }
  });

  test('enforces dismissOnEscape: false warning lock and confirmDisabled guard', () => {
    const controller = createAlertDialogController();
    let confirmCalls = 0;
    let cancelCalls = 0;

    const view = mountKit((ctx) =>
      renderAlertDialog(ctx, {
        id: 'ad-locked',
        defaultOpen: true,
        controller,
        tone: 'warning',
        dismissOnEscape: false,
        confirmDisabled: true,
        title: 'Fail over primary cluster?',
        description: 'Escape is disabled for this high-severity decision.',
        cancelLabel: 'Keep primary',
        confirmLabel: 'Fail over now',
        onCancel: () => {
          cancelCalls += 1;
        },
        onConfirm: () => {
          confirmCalls += 1;
        },
      }),
    );

    try {
      const root = view.root();
      const panel = findNodeById(root, 'ad-locked-panel');
      const symbol = findNodeById(root, 'ad-locked-symbol');
      const confirmBtn = findNodeById(root, 'ad-locked-confirm');

      expect(panel).not.toBeNull();
      expect(symbol).not.toBeNull();
      expect(confirmBtn).not.toBeNull();
      if (panel === null || symbol === null || confirmBtn === null) return;

      expect(attrOfNode(panel, 'data-dismissible')).toBe('false');
      expect(collectNodeText(symbol)).toEqual(['▲']);
      expect(attrOfNode(confirmBtn, 'data-disabled')).toBe('');

      // Non-dismissible alertdialog still passes APG alertdialog pattern checks.
      expect(() => checkPattern(view, 'alertdialog')).not.toThrow();

      // Escape and outside veil click stay locked.
      view.focus('ad-locked-cancel');
      view.pressKey('Escape');
      expect(findNodeById(view.root(), 'ad-locked-panel')).not.toBeNull();

      view.click('ad-locked-veil');
      expect(findNodeById(view.root(), 'ad-locked-panel')).not.toBeNull();

      // Disabled confirm button and imperative confirm are both ignored.
      view.click('ad-locked-confirm');
      expect(controller.call((api) => api.confirm('programmatic'))).toBe(false);
      expect(confirmCalls).toBe(0);
      expect(findNodeById(view.root(), 'ad-locked-panel')).not.toBeNull();

      // Cancel remains available to safely exit.
      view.click('ad-locked-cancel');
      expect(cancelCalls).toBe(1);
      expect(findNodeById(view.root(), 'ad-locked-panel')).toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('holds alert dialog open with pending spinner during async onConfirm and closes once resolved', async () => {
    let resolveConfirm: (() => void) | undefined;
    let rejectConfirm: ((err: Error) => void) | undefined;
    let confirmCount = 0;
    let cancelCount = 0;
    let failNext = true;

    const view = mountKit(
      (ctx) =>
        renderAlertDialog(ctx, {
          id: 'ad-async',
          defaultOpen: true,
          triggerLabel: 'Revoke keys',
          title: 'Revoke signing keys?',
          description: 'Active credentials will be invalidated immediately.',
          confirmLabel: 'Revoke keys',
          onCancel: () => {
            cancelCount += 1;
          },
          onConfirm: () => {
            confirmCount += 1;
            return new Promise<void>((res, rej) => {
              resolveConfirm = res;
              rejectConfirm = rej;
            });
          },
        }),
      { reducedMotion: true },
    );

    try {
      // First attempt rejects -> stays open, clears pending, allows retry.
      view.click('ad-async-confirm');
      expect(confirmCount).toBe(1);
      expect(findNodeById(view.root(), 'ad-async-panel')).not.toBeNull();

      const pendingAction = findNodeById(view.root(), 'ad-async-confirm-action');
      const pendingBtn = findNodeById(view.root(), 'ad-async-confirm');
      const pendingPanel = findNodeById(view.root(), 'ad-async-panel');
      expect(pendingAction).not.toBeNull();
      expect(pendingBtn).not.toBeNull();
      expect(pendingPanel).not.toBeNull();
      if (pendingAction === null || pendingBtn === null || pendingPanel === null) return;

      expect(attrOfNode(pendingAction, 'aria-busy')).toBe('true');
      expect(attrOfNode(pendingBtn, 'aria-busy')).toBe('true');
      expect(attrOfNode(pendingPanel, 'data-dismissible')).toBe('false');
      expect(findNodeById(view.root(), 'ad-async-confirm-spinner')).not.toBeNull();

      // Re-entrant confirm, Cancel, and Escape are blocked while async confirm is pending.
      view.click('ad-async-confirm');
      view.click('ad-async-cancel');
      view.focus('ad-async-confirm');
      view.pressKey('Escape');
      expect(confirmCount).toBe(1);
      expect(cancelCount).toBe(0);
      expect(findNodeById(view.root(), 'ad-async-panel')).not.toBeNull();

      if (failNext) {
        failNext = false;
        rejectConfirm?.(new Error('network timeout'));
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      }
      expect(findNodeById(view.root(), 'ad-async-panel')).not.toBeNull();
      expect(
        attrOfNode(
          findNodeById(view.root(), 'ad-async-confirm-action') ?? view.root(),
          'aria-busy',
        ),
      ).toBeUndefined();

      // Second attempt resolves -> closes alert dialog and restores focus to trigger.
      view.click('ad-async-confirm');
      expect(confirmCount).toBe(2);
      resolveConfirm?.();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      expect(findNodeById(view.root(), 'ad-async-panel')).toBeNull();
      expect(view.focusedId()).toBe('ad-async-trigger');

      // Exercise headless primitive types directly.
      const headlessOpts: AlertDialogOptions = {
        id: 'ad-headless',
        title: 'Confirm reset',
        defaultOpen: true,
      };
      const inst = alertDialogPrimitive.create(headlessOpts);
      const state: AlertDialogPartState = inst.part('panel').state;
      expect(state.open).toBe(true);
      expect(state.dismissOnOutsidePress).toBe(false);
      expect(state.showCloseButton).toBe(false);
      expect(state.tone).toBe('danger');
      inst.destroy();
    } finally {
      view.dispose();
    }
  });

  test('renders external pending prop and all ALERT_DIALOG_CATALOGUE_ENTRY scenes cleanly across regular and compact densities', () => {
    expect(ALERT_DIALOG_CATALOGUE_ENTRY.id).toBe('alert-dialog');
    expect(ALERT_DIALOG_CATALOGUE_ENTRY.title).toBe('Alert Dialog');
    expect(ALERT_DIALOG_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(ALERT_DIALOG_CATALOGUE_ENTRY.parts).toEqual([
      'root',
      'trigger',
      'veil',
      'panel',
      'symbol',
      'header',
      'title',
      'description',
      'body',
      'footer',
      'cancelAction',
      'confirmAction',
    ]);
    expect(ALERT_DIALOG_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const density of ['regular', 'compact'] as const) {
      for (const scene of ALERT_DIALOG_CATALOGUE_ENTRY.scenes) {
        const view = mountKit((ctx) => scene.render(ctx), { density });
        try {
          expect(view.root().childNodes.length).toBeGreaterThan(0);
          expect(findDuplicateIds(view.root())).toEqual([]);
        } finally {
          view.dispose();
        }
      }
    }

    const pendingView = mountKit(
      (ctx) =>
        renderAlertDialog(ctx, {
          id: 'ad-ext-pending',
          defaultOpen: true,
          pending: true,
          title: 'Deleting archive',
          confirmLabel: 'Deleting…',
        }),
      { reducedMotion: true },
    );
    try {
      const action = findNodeById(pendingView.root(), 'ad-ext-pending-confirm-action');
      const btn = findNodeById(pendingView.root(), 'ad-ext-pending-confirm');
      expect(action).not.toBeNull();
      expect(btn).not.toBeNull();
      if (action === null || btn === null) return;
      expect(attrOfNode(action, 'aria-busy')).toBe('true');
      expect(attrOfNode(btn, 'aria-disabled')).toBe('true');
      expect(collectNodeText(btn).join(' ')).toContain('…');
    } finally {
      pendingView.dispose();
    }
  });

  test('holds keyboard focus inside an open alert dialog, wraps Tab and Shift+Tab across its actions, and returns focus to opener', () => {
    const view = mountKit((ctx) =>
      div()
        .id('ad-trap-workspace')
        .children([
          renderButton(ctx, { id: 'ad-bg-before', label: 'Previous control' }),
          renderAlertDialog(ctx, {
            id: 'ad-trap',
            defaultOpen: false,
            triggerLabel: 'Purge logs',
            title: 'Purge system logs?',
            description: 'Stored logs cannot be recovered once purged.',
            cancelLabel: 'Cancel',
            confirmLabel: 'Purge logs',
          }),
          renderButton(ctx, { id: 'ad-bg-after', label: 'Next control' }),
        ]),
    );

    try {
      expect(view.tabStops().map((n) => n.idName)).toEqual([
        'ad-bg-before',
        'ad-trap-trigger',
        'ad-bg-after',
      ]);

      view.click('ad-trap-trigger');
      expect(findNodeById(view.root(), 'ad-trap-panel')).not.toBeNull();
      expect(view.focusedId()).toBe('ad-trap-cancel');
      expect(view.tabStops().map((n) => n.idName)).toEqual(['ad-trap-cancel', 'ad-trap-confirm']);

      expect(view.tab()?.idName).toBe('ad-trap-confirm');
      expect(view.tab()?.idName).toBe('ad-trap-cancel');
      expect(view.shiftTab()?.idName).toBe('ad-trap-confirm');
      expect(view.shiftTab()?.idName).toBe('ad-trap-cancel');

      // Activate Cancel via keyboard -> closes and restores focus to trigger.
      view.pressKey('Enter');
      expect(findNodeById(view.root(), 'ad-trap-panel')).toBeNull();
      expect(view.focusedId()).toBe('ad-trap-trigger');
      expect(view.tabStops().map((n) => n.idName)).toEqual([
        'ad-bg-before',
        'ad-trap-trigger',
        'ad-bg-after',
      ]);
    } finally {
      view.dispose();
    }

    const inlineView = mountKit((ctx) =>
      div()
        .id('ad-inline-workspace')
        .children([
          renderButton(ctx, { id: 'ad-inline-before', label: 'Before' }),
          renderAlertDialog(ctx, {
            id: 'ad-inline',
            defaultOpen: true,
            containFocus: false,
            title: 'Inline preview alert',
            cancelLabel: 'Cancel',
            confirmLabel: 'Confirm',
          }),
          renderButton(ctx, { id: 'ad-inline-after', label: 'After' }),
        ]),
    );
    try {
      expect(inlineView.host.hasActiveModalLayer()).toBe(false);
      expect(inlineView.focusedId()).toBeNull();
      expect(
        attrOfNode(findNodeById(inlineView.root(), 'ad-inline-panel') as never, 'aria-modal'),
      ).toBe('false');
      expect(inlineView.tabStops().map((n) => n.idName)).toEqual([
        'ad-inline-before',
        'ad-inline-cancel',
        'ad-inline-confirm',
        'ad-inline-after',
      ]);
    } finally {
      inlineView.dispose();
    }
  });

  test('a dialog that its owner removes while open works again when it is shown again', () => {
    let confirmed = 0;
    const options = () => ({
      id: 'reopen',
      open: true,
      title: 'Create?',
      onOpenChange: () => undefined,
      onConfirm: () => {
        confirmed += 1;
      },
    });
    const dialog = alertDialogPrimitive.create(options());
    expect(dialog.api.confirm('pointer')).toBe(true);
    dialog.setOptions(options());
    expect(dialog.api.isOpen()).toBe(true);
    expect(dialog.api.confirm('pointer')).toBe(true);
    expect(confirmed).toBe(2);
  });
});
