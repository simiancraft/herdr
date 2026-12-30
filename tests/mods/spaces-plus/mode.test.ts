import { describe, expect, test } from 'bun:test';
import {
  actionTooltip,
  attentionAssistAction,
  bodyActions,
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

  test('live mode during event inspection disables Assist and Pin with replay reasons', () => {
    const actions = bodyActions({ paneId: 'pane-1', pinned: false }, 'live', true);
    expect(actions.peek.available).toBe(true);
    expect(actions.focus.available).toBe(true);
    expect(actions.assist).toEqual({
      available: false,
      reason: 'Return to Live before assisting a terminal',
    });
    expect(actions.pin.availability).toEqual({
      available: false,
      reason: 'Return to Live before pinning an agent',
    });
  });

  test('demo mode disables all four actions with demo reason (replay takes precedence on Assist)', () => {
    const demoNormal = bodyActions({ paneId: 'pane-1', pinned: true }, 'demo', false);
    expect(demoNormal.peek).toEqual({
      available: false,
      reason: 'Unavailable in synthetic demo mode',
    });
    expect(demoNormal.assist).toEqual({
      available: false,
      reason: 'Unavailable in synthetic demo mode',
    });
    expect(demoNormal.focus).toEqual({
      available: false,
      reason: 'Unavailable in synthetic demo mode',
    });
    expect(demoNormal.pin).toEqual({
      label: 'Unpin',
      active: true,
      availability: { available: false, reason: 'Unavailable in synthetic demo mode' },
    });

    const demoReplay = bodyActions({ paneId: 'pane-1', pinned: false }, 'demo', true);
    expect(demoReplay.assist).toEqual({
      available: false,
      reason: 'Return to Live before assisting a terminal',
    });
    expect(demoReplay.pin.availability).toEqual({
      available: false,
      reason: 'Unavailable in synthetic demo mode',
    });
  });

  test('actionTooltip returns tooltip when available and reason when unavailable', () => {
    expect(actionTooltip({ available: true, tooltip: 'Go' })).toBe('Go');
    expect(actionTooltip({ available: false, reason: 'Blocked' })).toBe('Blocked');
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
