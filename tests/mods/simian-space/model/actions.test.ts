import { describe, expect, test } from 'bun:test';
import {
  actionTooltip,
  attentionTerminalAction,
  bodyActions,
  externalUrlAction,
} from '../../../../src/mods/simian-space/model/actions.ts';

describe('model/actions bodyActions', () => {
  test('live mode with pane enables Terminal, Focus, and Pin/Unpin', () => {
    const unpinned = bodyActions(
      { paneId: 'pane-1', pinned: false, role: 'planet' },
      'live',
      false,
    );
    expect(unpinned.terminal).toEqual({
      available: true,
      tooltip: 'Open terminal, click it to type',
    });
    expect(unpinned.focus).toEqual({
      available: true,
      tooltip: 'Focus this agent in its workspace',
    });
    expect(unpinned.pin).toEqual({
      label: 'Pin',
      active: false,
      availability: { available: true, tooltip: 'Pin agent to top of agent lists' },
    });

    const pinned = bodyActions({ paneId: 'pane-1', pinned: true, role: 'planet' }, 'live', false);
    expect(pinned.pin.label).toBe('Unpin');
    expect(pinned.pin.active).toBe(true);
    expect(pinned.pin.availability.available).toBe(true);
  });

  test('live mode paneless bodies keep Terminal available and distinguish moon vs planet in Focus reason', () => {
    const moonActions = bodyActions({ paneId: null, pinned: null, role: 'moon' }, 'live', false);
    expect(moonActions.terminal.available).toBe(true);
    expect(moonActions.focus).toEqual({
      available: false,
      reason: 'Moon has no pane; use Terminal',
    });
    expect(moonActions.pin).toEqual({
      label: 'Pin',
      active: false,
      availability: {
        available: false,
        reason: 'Herdr has no pin for a moon; pin its planet',
      },
    });

    // A body WITH a paneId whose pinned state is null (not listed by agents()) keeps Focus available
    // while reporting the honest Pin reason rather than blaming a missing pane
    const paneNoPin = bodyActions(
      { paneId: 'pane-9', pinned: null, role: 'planet' },
      'live',
      false,
    );
    expect(paneNoPin.focus.available).toBe(true);
    expect(paneNoPin.pin.availability).toEqual({
      available: false,
      reason: 'Pin state not reported by Herdr.',
    });

    // A planet without a pane is never called a moon
    const planetActions = bodyActions(
      { paneId: null, pinned: null, role: 'planet' },
      'live',
      false,
    );
    expect(planetActions.focus).toEqual({
      available: false,
      reason: 'Agent has no pane; use Terminal',
    });
    expect(
      planetActions.focus.available ? '' : planetActions.focus.reason.toLowerCase(),
    ).not.toContain('moon');
  });

  test('live mode during event inspection (replay) disables all three actions with return-to-live reasons', () => {
    const paneBacked = bodyActions(
      { paneId: 'pane-1', pinned: false, role: 'planet' },
      'live',
      true,
    );
    expect(paneBacked.terminal).toEqual({
      available: false,
      reason: 'Return to Live before opening a terminal',
    });
    expect(paneBacked.focus).toEqual({
      available: false,
      reason: 'Return to Live before focusing an agent',
    });
    expect(paneBacked.pin.availability).toEqual({
      available: false,
      reason: 'Return to Live before pinning an agent',
    });

    const paneless = bodyActions({ paneId: null, pinned: null, role: 'moon' }, 'live', true);
    expect(paneless.terminal).toEqual({
      available: false,
      reason: 'Return to Live before opening a terminal',
    });
    expect(paneless.focus).toEqual({
      available: false,
      reason: 'Return to Live before focusing an agent',
    });
    expect(paneless.pin.availability).toEqual({
      available: false,
      reason: 'Return to Live before pinning an agent',
    });
  });

  test('demo mode and demo replay disable all three actions with demo reason taking precedence over replay', () => {
    const demoReason = 'Unavailable in synthetic demo mode';
    for (const isReplay of [false, true]) {
      const actions = bodyActions(
        { paneId: 'pane-1', pinned: true, role: 'planet' },
        'demo',
        isReplay,
      );
      expect(actions.terminal).toEqual({ available: false, reason: demoReason });
      expect(actions.focus).toEqual({ available: false, reason: demoReason });
      expect(actions.pin).toEqual({
        label: 'Unpin',
        active: true,
        availability: { available: false, reason: demoReason },
      });
    }
  });

  test('an unreachable machine disables Terminal with the reason, for a body and for a waiting card', () => {
    const unreachable = { available: false, reason: 'Machine unavailable' } as const;
    const body = { paneId: 'pane-1', pinned: false, role: 'planet' } as const;
    expect(bodyActions(body, 'live', false, true).terminal).toEqual(unreachable);
    expect(attentionTerminalAction(true, 'live', false, true)).toEqual(unreachable);
    expect(attentionTerminalAction(false, 'live', false)).toEqual({
      available: false,
      reason: 'This agent is no longer listed',
    });
  });

  test('actionTooltip returns tooltip when available and reason when unavailable', () => {
    expect(actionTooltip({ available: true, tooltip: 'Go' })).toBe('Go');
    expect(actionTooltip({ available: false, reason: 'Blocked' })).toBe('Blocked');
  });
});

describe('model/actions externalUrlAction', () => {
  test('allows valid https GitHub URLs in both live and live replay with current-page tooltip in replay', () => {
    const url = 'https://github.com/example/repo/issues/12';
    expect(externalUrlAction(url, 'live', false)).toEqual({ available: true, tooltip: url });
    expect(externalUrlAction(url, 'live', true)).toEqual({
      available: true,
      tooltip: 'Opens the current GitHub page. The card may have changed since this event.',
    });
  });

  test('disables demo, demo replay, missing, and invalid or non-GitHub URLs', () => {
    const url = 'https://github.com/example/repo/issues/12';
    expect(externalUrlAction(url, 'demo', false)).toEqual({
      available: false,
      reason: 'Unavailable in synthetic demo mode',
    });
    expect(externalUrlAction(url, 'demo', true)).toEqual({
      available: false,
      reason: 'Unavailable in synthetic demo mode',
    });
    expect(externalUrlAction(null, 'live', false)).toEqual({
      available: false,
      reason: 'No URL recorded',
    });
    expect(externalUrlAction(null, 'live', true)).toEqual({
      available: false,
      reason: 'No URL recorded',
    });

    const invalidUrls = [
      '',
      'not-a-url',
      'http://github.com/example/repo/issues/12',
      'https://example.com/example/repo/issues/12',
      'https://github.com.evil.test/example/repo/issues/12',
      'https://github.com',
      'https://github.com/',
      'https://github.com/?q=1',
      'javascript:alert(1)',
      ' https://github.com/example/repo/issues/12',
      'https://github.com/example/repo/issues/12 trailing',
    ];
    for (const bad of invalidUrls) {
      expect(externalUrlAction(bad, 'live', false)).toEqual({
        available: false,
        reason: 'Invalid GitHub URL',
      });
      expect(externalUrlAction(bad, 'live', true)).toEqual({
        available: false,
        reason: 'Invalid GitHub URL',
      });
    }
  });
});

describe('model/actions attentionTerminalAction', () => {
  test('resolves demo, replay, missing body, and live ready states', () => {
    expect(attentionTerminalAction(true, 'demo', false)).toEqual({
      available: false,
      reason: 'Unavailable in synthetic demo mode',
    });
    expect(attentionTerminalAction(true, 'demo', true)).toEqual({
      available: false,
      reason: 'Unavailable in synthetic demo mode',
    });
    expect(attentionTerminalAction(true, 'live', true)).toEqual({
      available: false,
      reason: 'Return to Live before opening a terminal',
    });
    expect(attentionTerminalAction(false, 'live', false)).toEqual({
      available: false,
      reason: 'This agent is no longer listed',
    });
    expect(attentionTerminalAction(true, 'live', false)).toEqual({
      available: true,
      tooltip: 'Open terminal, click it to type',
    });
  });
});
