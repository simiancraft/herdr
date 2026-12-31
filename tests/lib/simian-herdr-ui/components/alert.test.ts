import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { alertPrimitive, renderAlert } = await import(
  '../../../../src/lib/simian-herdr-ui/components/alert/alert.ts'
);
const { ALERT_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/alert/scene.ts'
);
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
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

describe('components/alert', () => {
  test('maps routine tones to role="status" and warning, danger, or urgent to role="alert"', () => {
    const routineCases = ['info', 'accent', 'success', 'neutral'] as const;
    for (const tone of routineCases) {
      const view = mountKit((ctx) =>
        renderAlert(ctx, {
          id: `alert-${tone}`,
          tone,
          heading: `${tone} heading`,
          message: `${tone} details`,
        }),
      );
      try {
        const root = view.root();
        expect(roleOfNode(root)).toBe('status');
        expect(gpuiRoleOfNode(root)).toBe('status');
        expect(attrOfNode(root, 'aria-live')).toBe('polite');
        expect(attrOfNode(root, 'data-tone')).toBe(tone);
        expect(attrOfNode(root, 'data-urgent')).toBe('false');
        expect(tabStopInfoOf(root)).toEqual({ tabIndex: null, tabStop: false });
      } finally {
        view.dispose();
      }
    }

    const urgentCases = [
      { id: 'alert-warning', tone: 'warning' as const, urgent: undefined },
      { id: 'alert-danger', tone: 'danger' as const, urgent: undefined },
      { id: 'alert-urgent-info', tone: 'info' as const, urgent: true },
    ];
    for (const item of urgentCases) {
      const view = mountKit((ctx) =>
        renderAlert(ctx, {
          id: item.id,
          tone: item.tone,
          urgent: item.urgent,
          heading: 'Immediate Attention',
          message: 'Requires operator review.',
        }),
      );
      try {
        const root = view.root();
        expect(roleOfNode(root)).toBe('alert');
        expect(gpuiRoleOfNode(root)).toBe('alert');
        expect(attrOfNode(root, 'aria-live')).toBe('assertive');
        expect(attrOfNode(root, 'data-urgent')).toBe('true');
      } finally {
        view.dispose();
      }
    }

    expect(alertPrimitive.definitionName).toBe('alert');
  });

  test('renders plate surface, 2px tone-colored left edge rule, and distinct 16px toneMark per tone', () => {
    const tokens = resolveKitTokens();
    const expectedColors = {
      info: tokens.colors.info,
      accent: tokens.colors.accent,
      success: tokens.colors.success,
      warning: tokens.colors.warning,
      danger: tokens.colors.danger,
      neutral: tokens.colors.soft,
    } as const;
    const seenSymbols = new Set<string>();

    for (const [tone, expectedColor] of Object.entries(expectedColors)) {
      const typedTone = tone as keyof typeof expectedColors;
      const view = mountKit((ctx) =>
        renderAlert(ctx, {
          id: `alert-mark-${typedTone}`,
          tone: typedTone,
          message: 'Notice body',
        }),
      );
      try {
        const root = view.root();
        expect(readLastCallArg(root, 'bg')).toBe(tokens.colors.plate);
        expect(readLastCallArg(root, 'border_color')).toBe(tokens.colors.rule);

        const leftEdge = findNodeById(root, `alert-mark-${typedTone}-edge-left`);
        expect(leftEdge).not.toBeNull();
        if (leftEdge !== null) {
          expect(readLastCallArg(leftEdge, 'w')).toBe(tokens.stroke.strong);
          expect(readLastCallArg(leftEdge, 'bg')).toBe(expectedColor);
        }

        const marks = findNodesBySlot(root, 'alert-toneMark');
        expect(marks.length).toBe(1);
        const mark = marks[0];
        expect(mark).toBeDefined();
        if (mark !== undefined) {
          expect(roleOfNode(mark)).toBe('presentation');
          expect(attrOfNode(mark, 'aria-hidden')).toBe('true');
          expect(readLastCallArg(mark, 'w')).toBe(tokens.control.iconMd);
          expect(readLastCallArg(mark, 'h')).toBe(tokens.control.iconMd);
          expect(readLastCallArg(mark, 'text_color')).toBe(expectedColor);
          const symbolText = collectNodeText(mark).join('');
          expect(symbolText.length).toBeGreaterThan(0);
          seenSymbols.add(symbolText);
        }
      } finally {
        view.dispose();
      }
    }

    expect(seenSymbols.size).toBe(6);
  });

  test('applies title ink heading, soft wrapping message, optional heading omission, and 10/12 padding', () => {
    const tokens = resolveKitTokens();
    const regularView = mountKit((ctx) =>
      renderAlert(ctx, {
        id: 'alert-regular',
        tone: 'info',
        density: 'regular',
        heading: 'Sync Summary',
        message:
          'Long multi-line diagnostic body text that must wrap cleanly without truncating important recovery details.',
      }),
    );

    try {
      const root = regularView.root();
      expect(readLastCallArg(root, 'p')).toBe(tokens.space.s12);
      expect(attrOfNode(root, 'aria-labelledby')).toBe('alert-regular-heading');
      expect(attrOfNode(root, 'aria-describedby')).toBe('alert-regular-message');
      expect(accessibleNameOf(root, root)).toBe('Sync Summary');

      const heading = findNodeById(root, 'alert-regular-heading');
      expect(heading).not.toBeNull();
      if (heading !== null) {
        expect(readLastCallArg(heading, 'text_color')).toBe(tokens.colors.foreground);
        expect(readLastCallArg(heading, 'text_size')).toBe(tokens.fontSize.title);
        expect(collectNodeText(heading)).toEqual(['Sync Summary']);
      }

      const message = findNodeById(root, 'alert-regular-message');
      expect(message).not.toBeNull();
      if (message !== null) {
        expect(readLastCallArg(message, 'text_color')).toBe(tokens.colors.soft);
        expect(readLastCallArg(message, 'text_size')).toBe(tokens.fontSize.md);
        expect(message.calls.some((c) => c.method === 'whitespace_normal')).toBe(true);
      }

      expect(findNodesBySlot(root, 'alert-actions').length).toBe(0);
      expect(findNodesBySlot(root, 'alert-spinner').length).toBe(0);
    } finally {
      regularView.dispose();
    }

    const compactNoHeading = mountKit((ctx) =>
      renderAlert(ctx, {
        id: 'alert-compact',
        tone: 'neutral',
        density: 'compact',
        heading: '   ',
        message: 'Compact notice without heading.',
      }),
    );

    try {
      const root = compactNoHeading.root();
      expect(readLastCallArg(root, 'p')).toBe(tokens.space.s10);
      expect(findNodesBySlot(root, 'alert-heading').length).toBe(0);
      expect(attrOfNode(root, 'aria-labelledby')).toBeUndefined();
      expect(attrOfNode(root, 'aria-describedby')).toBe('alert-compact-message');
    } finally {
      compactNoHeading.dispose();
    }
  });

  test('renders Retry, Dismiss, and custom actionsZone in separate focusable hit areas and supports pending spinner', () => {
    const events: string[] = [];
    const view = mountKit((ctx) =>
      renderAlert(ctx, {
        id: 'alert-actions',
        tone: 'danger',
        heading: 'Upload Interrupted',
        message: 'Network socket closed before the final chunk was acknowledged.',
        pending: true,
        onRetry: (details) => events.push(`retry:${details.source}`),
        onDismiss: (details) => events.push(`dismiss:${details.source}`),
        actionsZone: div().id('alert-actions-custom').child('Details'),
      }),
    );

    try {
      const root = view.root();
      expect(attrOfNode(root, 'aria-busy')).toBe('true');
      expect(findNodesBySlot(root, 'alert-spinner').length).toBe(1);
      expect(findNodesBySlot(root, 'alert-actions').length).toBe(1);
      expect(findNodeById(root, 'alert-actions-custom')).not.toBeNull();

      const retryBtn = findNodeById(root, 'alert-actions-retry');
      const dismissBtn = findNodeById(root, 'alert-actions-dismiss');
      expect(retryBtn).not.toBeNull();
      expect(dismissBtn).not.toBeNull();
      if (retryBtn !== null && dismissBtn !== null) {
        expect(gpuiRoleOfNode(retryBtn)).toBe('button');
        expect(gpuiRoleOfNode(dismissBtn)).toBe('button');
        expect(tabStopInfoOf(retryBtn)).toEqual({ tabIndex: 0, tabStop: true });
        expect(tabStopInfoOf(dismissBtn)).toEqual({ tabIndex: 0, tabStop: true });
      }

      const stops = view.tabStops().map((n) => n.idName);
      expect(stops).toEqual(['alert-actions-retry', 'alert-actions-dismiss']);

      view.click('alert-actions-retry');
      view.focus('alert-actions-dismiss');
      view.pressKey('Enter');
      expect(events).toEqual(['retry:pointer', 'dismiss:keyboard']);
    } finally {
      view.dispose();
    }
  });

  test('disables individual recovery buttons without dimming the whole alert container and supports reduced motion', () => {
    const calls: string[] = [];
    const view = mountKit(
      (ctx) =>
        renderAlert(ctx, {
          id: 'alert-disabled',
          tone: 'warning',
          heading: 'Reconnecting',
          message: 'Retry is disabled while reconnection is in flight.',
          pending: true,
          retryDisabled: true,
          onRetry: () => calls.push('retry'),
          onDismiss: () => calls.push('dismiss'),
        }),
      { reducedMotion: true },
    );

    try {
      const root = view.root();
      expect(readLastCallArg(root, 'opacity')).toBeUndefined();
      const spinner = findNodeById(root, 'alert-disabled-spinner');
      expect(spinner).not.toBeNull();
      if (spinner !== null) {
        expect(collectNodeText(spinner).join('')).toContain('…');
      }

      const stops = view.tabStops().map((n) => n.idName);
      expect(stops).toEqual(['alert-disabled-dismiss']);

      view.click('alert-disabled-retry');
      view.click('alert-disabled-dismiss');
      expect(calls).toEqual(['dismiss']);
    } finally {
      view.dispose();
    }

    const allDisabledCalls: string[] = [];
    const allDisabled = mountKit((ctx) =>
      renderAlert(ctx, {
        id: 'alert-all-disabled',
        tone: 'danger',
        disabled: true,
        toneMarkText: '!',
        message: 'Recovery temporarily unavailable.',
        onRetry: () => allDisabledCalls.push('retry'),
        onDismiss: () => allDisabledCalls.push('dismiss'),
      }),
    );

    try {
      const root = allDisabled.root();
      expect(readLastCallArg(root, 'opacity')).toBeUndefined();
      expect(allDisabled.tabStops()).toEqual([]);
      const mark = findNodeById(root, 'alert-all-disabled-toneMark');
      expect(mark !== null ? collectNodeText(mark) : []).toEqual(['!']);
      allDisabled.click('alert-all-disabled-retry');
      allDisabled.click('alert-all-disabled-dismiss');
      expect(allDisabledCalls).toEqual([]);
    } finally {
      allDisabled.dispose();
    }
  });

  test('syncs primitive API state and renders all scenes in ALERT_CATALOGUE_ENTRY without duplicate IDs', () => {
    const inst = alertPrimitive.create({ id: 'alert-sync', tone: 'info' });
    expect(inst.api.getRole()).toBe('status');
    expect(inst.api.getTone()).toBe('info');
    expect(inst.api.isUrgent()).toBe(false);
    expect(inst.api.isPending()).toBe(false);

    inst.setOptions({ id: 'alert-sync', tone: 'danger', pending: true });
    expect(inst.api.getRole()).toBe('alert');
    expect(inst.api.getTone()).toBe('danger');
    expect(inst.api.isUrgent()).toBe(true);
    expect(inst.api.isPending()).toBe(true);
    inst.destroy();

    expect(ALERT_CATALOGUE_ENTRY.category).toBe('basics');
    for (const scene of ALERT_CATALOGUE_ENTRY.scenes) {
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
