import { describe, expect, test } from 'bun:test';
import {
  actionTooltip,
  agentStatusLabel,
  attentionAssistAction,
  bodyActions,
  eventBadgePresentation,
  eventsModePresentation,
  externalUrlAction,
  formatEventsCountLabel,
  matchesEventFilter,
  shellModePresentation,
} from '../../../src/mods/spaces-plus/model/mode.ts';

describe('model/mode bodyActions', () => {
  test('live mode with pane enables Peek, Assist, Focus, and Pin/Unpin', () => {
    const unpinned = bodyActions(
      { paneId: 'pane-1', pinned: false, role: 'planet' },
      'live',
      false,
    );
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

    const pinned = bodyActions({ paneId: 'pane-1', pinned: true, role: 'planet' }, 'live', false);
    expect(pinned.pin.label).toBe('Unpin');
    expect(pinned.pin.active).toBe(true);
    expect(pinned.pin.availability.available).toBe(true);
  });

  test('live mode paneless bodies keep Peek/Assist available and distinguish moon vs planet in Focus reason', () => {
    const moonActions = bodyActions({ paneId: null, pinned: null, role: 'moon' }, 'live', false);
    expect(moonActions.peek.available).toBe(true);
    expect(moonActions.assist.available).toBe(true);
    expect(moonActions.focus).toEqual({
      available: false,
      reason: 'Moon has no pane; use Peek or Assist',
    });
    expect(moonActions.pin).toEqual({
      label: 'Pin',
      active: false,
      availability: {
        available: false,
        reason: 'Pin state not reported by Herdr.',
      },
    });

    // F6: a body WITH a paneId whose pinned state is null (not listed by agents()) keeps Focus available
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
      reason: 'Agent has no pane; use Peek or Assist',
    });
    expect(
      planetActions.focus.available ? '' : planetActions.focus.reason.toLowerCase(),
    ).not.toContain('moon');
  });

  test('live mode during event inspection (replay) disables all four actions with return-to-live reasons', () => {
    const paneBacked = bodyActions(
      { paneId: 'pane-1', pinned: false, role: 'planet' },
      'live',
      true,
    );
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

    const paneless = bodyActions({ paneId: null, pinned: null, role: 'moon' }, 'live', true);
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
      const actions = bodyActions(
        { paneId: 'pane-1', pinned: true, role: 'planet' },
        'demo',
        isReplay,
      );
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
  test('live presentation shows Latest reported states, State since, State field, status filters, and no TRANSITION', () => {
    const live = eventsModePresentation('live');
    expect(live.entryDisplay).toBe('status');
    expect(live.heading).toBe('Latest reported states');
    expect(live.timePrefix).toBe('State since');
    expect(live.inspectorKindLabel).toBe('State');
    expect(live.inspectorTimeLabel).toBe('State since');
    expect(live.filters.map((f) => [f.id, f.label])).toEqual([
      ['all', 'All'],
      ['blocked', 'Needs you'],
      ['working', 'Working'],
      ['done', 'Finished'],
      ['idle', 'Idle'],
      ['error', 'Error'],
    ]);
    expect(live.uncollectedNote).toContain('Exchanges');
    expect(live.uncollectedNote).toContain('Gaps');
    expect(live.uncollectedNote.toLowerCase()).toContain('not collected');

    // Status labels for every agent status plus null -> Unknown
    expect(agentStatusLabel('working')).toBe('Working');
    expect(agentStatusLabel('idle')).toBe('Idle');
    expect(agentStatusLabel('done')).toBe('Finished');
    expect(agentStatusLabel('blocked')).toBe('Needs you');
    expect(agentStatusLabel('error')).toBe('Error');
    expect(agentStatusLabel('unknown')).toBe('Unknown');
    expect(agentStatusLabel(null)).toBe('Unknown');

    // Live badge uses current body status, never TRANSITION
    expect(eventBadgePresentation({ kind: 'transition' }, 'working', live)).toEqual({
      label: 'Working',
      tone: 'working',
    });
    expect(eventBadgePresentation({ kind: 'transition' }, 'idle', live)).toEqual({
      label: 'Idle',
      tone: 'idle',
    });
    expect(eventBadgePresentation({ kind: 'transition' }, 'error', live)).toEqual({
      label: 'Error',
      tone: 'error',
    });
    expect(eventBadgePresentation({ kind: 'transition' }, 'unknown', live)).toEqual({
      label: 'Unknown',
      tone: 'unknown',
    });
    expect(eventBadgePresentation({ kind: 'transition' }, null, live)).toEqual({
      label: 'Unknown',
      tone: 'unknown',
    });

    // Live filter matches actual body status
    expect(matchesEventFilter({ kind: 'transition' }, 'working', 'working', live)).toBe(true);
    expect(matchesEventFilter({ kind: 'transition' }, 'idle', 'working', live)).toBe(false);
    expect(matchesEventFilter({ kind: 'completion' }, 'done', 'done', live)).toBe(true);
    expect(matchesEventFilter({ kind: 'attention' }, 'blocked', 'blocked', live)).toBe(true);
    expect(matchesEventFilter({ kind: 'transition' }, 'working', 'all', live)).toBe(true);

    // Count wording uses 'N of M shown' when filtered and 'M reported' when unfiltered
    expect(formatEventsCountLabel(18, 48, true, live)).toBe('18 of 48 shown');
    expect(formatEventsCountLabel(48, 48, false, live)).toBe('48 reported');

    // Conditional Unknown status filter: absent when no agent has status unknown, present when nonzero
    expect(live.filters.some((f) => f.id === 'unknown')).toBe(false);
    const liveWithUnknown = eventsModePresentation('live', { hasUnknownStatus: true });
    expect(liveWithUnknown.filters.map((f) => [f.id, f.label])).toEqual([
      ['all', 'All'],
      ['blocked', 'Needs you'],
      ['working', 'Working'],
      ['done', 'Finished'],
      ['idle', 'Idle'],
      ['error', 'Error'],
      ['unknown', 'Unknown'],
    ]);
    expect(matchesEventFilter({ kind: 'transition' }, 'unknown', 'unknown', liveWithUnknown)).toBe(
      true,
    );
    expect(matchesEventFilter({ kind: 'transition' }, 'working', 'unknown', liveWithUnknown)).toBe(
      false,
    );
    // Demo mode never adds the Unknown live status filter even if hasUnknownStatus is passed
    expect(
      eventsModePresentation('demo', { hasUnknownStatus: true }).filters.some(
        (f) => f.id === 'unknown',
      ),
    ).toBe(false);
  });

  test('demo presentation uses Demo timeline, Event time, Type field, and demo-labeled Exchanges and Gaps', () => {
    const demo = eventsModePresentation('demo');
    expect(demo.entryDisplay).toBe('event-type');
    expect(demo.heading).toBe('Demo timeline');
    expect(demo.timePrefix).toBe('Event time');
    expect(demo.inspectorKindLabel).toBe('Type');
    expect(demo.inspectorTimeLabel).toBe('Event time');
    expect(demo.filters.map((f) => [f.id, f.label])).toEqual([
      ['all', 'All'],
      ['attention', 'Needs you'],
      ['completion', 'Completions'],
      ['exchange', 'Exchanges (demo)'],
      ['transition', 'Transitions'],
      ['gap', 'Gaps (demo)'],
    ]);

    expect(eventBadgePresentation({ kind: 'exchange' }, 'working', demo)).toEqual({
      label: 'EXCHANGE',
      tone: 'exchange',
    });
    expect(eventBadgePresentation({ kind: 'gap' }, null, demo)).toEqual({
      label: 'GAP',
      tone: 'gap',
    });
    expect(matchesEventFilter({ kind: 'exchange' }, 'working', 'exchange', demo)).toBe(true);
    expect(matchesEventFilter({ kind: 'transition' }, 'working', 'exchange', demo)).toBe(false);
    expect(formatEventsCountLabel(4, 14, true, demo)).toBe('4 of 14 shown');
    expect(formatEventsCountLabel(14, 14, false, demo)).toBe('14 demo events');
  });
});
