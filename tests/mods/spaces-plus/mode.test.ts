import { describe, expect, test } from 'bun:test';
import {
  actionTooltip,
  attentionAssistAction,
  bodyActions,
  eventsModePresentation,
  externalUrlAction,
  shellModePresentation,
} from '../../../src/mods/spaces-plus/model/mode.ts';

describe('model/mode bodyActions', () => {
  test('live mode with pane enables Peek, Assist, Focus, and Pin/Unpin', () => {
    const unpinned = bodyActions({ paneId: 'pane-1', pinned: false }, 'live', false);
    expect(unpinned.peek).toEqual({
      available: true,
      tooltip: 'Temporarily peek at this live terminal',
    });
    expect(unpinned.assist).toEqual({
      available: true,
      tooltip: 'Open live terminal window over scene to respond',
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

    const pinned = bodyActions({ paneId: 'pane-1', pinned: true }, 'live', false);
    expect(pinned.pin.label).toBe('Unpin');
    expect(pinned.pin.active).toBe(true);
    expect(pinned.pin.availability.available).toBe(true);
  });

  test('live mode paneless helper keeps Peek/Assist available and disables Focus/Pin with reasons', () => {
    const actions = bodyActions({ paneId: null, pinned: null }, 'live', false);
    expect(actions.peek.available).toBe(true);
    expect(actions.assist.available).toBe(true);
    expect(actions.focus).toEqual({
      available: false,
      reason: 'Moon has no pane; use Peek or Assist',
    });
    expect(actions.pin).toEqual({
      label: 'Pin',
      active: false,
      availability: {
        available: false,
        reason: 'Pin is unavailable for agents without a pane',
      },
    });
  });

  test('live mode during event inspection (replay) disables all four actions with return-to-live reasons', () => {
    const paneBacked = bodyActions({ paneId: 'pane-1', pinned: false }, 'live', true);
    expect(paneBacked.peek).toEqual({
      available: false,
      reason: 'Return to Live before peeking at a terminal',
    });
    expect(paneBacked.assist).toEqual({
      available: false,
      reason: 'Return to Live before assisting a terminal',
    });
    expect(paneBacked.focus).toEqual({
      available: false,
      reason: 'Return to Live before focusing an agent',
    });
    expect(paneBacked.pin.availability).toEqual({
      available: false,
      reason: 'Return to Live before pinning an agent',
    });

    const paneless = bodyActions({ paneId: null, pinned: null }, 'live', true);
    expect(paneless.peek).toEqual({
      available: false,
      reason: 'Return to Live before peeking at a terminal',
    });
    expect(paneless.assist).toEqual({
      available: false,
      reason: 'Return to Live before assisting a terminal',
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

  test('demo mode and demo replay disable all four actions with demo reason taking precedence over replay', () => {
    const demoReason = 'Unavailable in synthetic demo mode';
    for (const isReplay of [false, true]) {
      const actions = bodyActions({ paneId: 'pane-1', pinned: true }, 'demo', isReplay);
      expect(actions.peek).toEqual({ available: false, reason: demoReason });
      expect(actions.assist).toEqual({ available: false, reason: demoReason });
      expect(actions.focus).toEqual({ available: false, reason: demoReason });
      expect(actions.pin).toEqual({
        label: 'Unpin',
        active: true,
        availability: { available: false, reason: demoReason },
      });
    }
  });

  test('actionTooltip returns tooltip when available and reason when unavailable', () => {
    expect(actionTooltip({ available: true, tooltip: 'Go' })).toBe('Go');
    expect(actionTooltip({ available: false, reason: 'Blocked' })).toBe('Blocked');
  });
});

describe('model/mode externalUrlAction', () => {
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

describe('model/mode attentionAssistAction', () => {
  test('resolves demo, replay, missing body, and live ready states', () => {
    expect(attentionAssistAction(true, 'demo', false)).toEqual({
      available: false,
      reason: 'Unavailable in synthetic demo mode',
    });
    expect(attentionAssistAction(true, 'demo', true)).toEqual({
      available: false,
      reason: 'Unavailable in synthetic demo mode',
    });
    expect(attentionAssistAction(true, 'live', true)).toEqual({
      available: false,
      reason: 'Return to Live first',
    });
    expect(attentionAssistAction(false, 'live', false)).toEqual({
      available: false,
      reason: 'Open live terminal to answer',
    });
    expect(attentionAssistAction(true, 'live', false)).toEqual({
      available: true,
      tooltip: 'Open live terminal to answer',
    });
  });
});

describe('model/mode shellModePresentation', () => {
  test('live presentation exposes only live-supported scans and LIVE labels', () => {
    const live = shellModePresentation('live');
    expect(live.modeBadgeLabel).toBe('LIVE');
    expect(live.modeToggleActive).toBe(false);
    expect(live.returnFromEventLabel).toBe('Back to live');
    expect([...live.allowedScanIds]).toEqual(['activity', 'attention']);
    expect(live.cycleScansOnNarrow).toBe(false);
    expect(live.preferDirectoriesWhenEmpty).toBe(true);
  });

  test('demo presentation exposes all six scans and DEMO labels', () => {
    const demo = shellModePresentation('demo');
    expect(demo.modeBadgeLabel).toBe('DEMO');
    expect(demo.modeToggleActive).toBe(true);
    expect(demo.returnFromEventLabel).toBe('Back to demo');
    expect([...demo.allowedScanIds]).toEqual([
      'activity',
      'attention',
      'communication',
      'consumption',
      'context',
      'ownership',
    ]);
    expect(demo.cycleScansOnNarrow).toBe(true);
    expect(demo.preferDirectoriesWhenEmpty).toBe(false);
  });
});

describe('model/mode eventsModePresentation', () => {
  test('live presentation names Latest reported states, State since, and omits Exchanges and Gaps with explanation', () => {
    const live = eventsModePresentation('live');
    expect(live.heading).toBe('Latest reported states');
    expect(live.timePrefix).toBe('State since');
    expect(live.inspectorTimeLabel).toBe('State since');
    expect(live.filters.map((f) => f.id)).toEqual(['all', 'attention', 'completion', 'transition']);
    expect(live.uncollectedNote).toContain('Exchanges');
    expect(live.uncollectedNote).toContain('Gaps');
    expect(live.uncollectedNote.toLowerCase()).toContain('not collected');
  });

  test('demo presentation keeps Exchanges and Gaps explicitly labeled as demo', () => {
    const demo = eventsModePresentation('demo');
    expect(demo.heading).toContain('Latest reported states');
    expect(demo.heading.toLowerCase()).toContain('demo');
    expect(demo.timePrefix).toBe('State since');
    expect(demo.inspectorTimeLabel).toBe('State since');
    expect(demo.filters.map((f) => f.id)).toEqual([
      'all',
      'attention',
      'completion',
      'exchange',
      'transition',
      'gap',
    ]);
    const exchangeFilter = demo.filters.find((f) => f.id === 'exchange');
    const gapFilter = demo.filters.find((f) => f.id === 'gap');
    expect(exchangeFilter?.label).toBe('Exchanges (demo)');
    expect(gapFilter?.label).toBe('Gaps (demo)');
  });
});
