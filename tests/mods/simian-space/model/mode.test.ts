import { describe, expect, test } from 'bun:test';
import { ICONS } from '../../../../src/mods/simian-space/model/assets.ts';
import {
  agentStatusLabel,
  drawnScan,
  eventBadgePresentation,
  eventsModePresentation,
  formatEventsCountLabel,
  matchesEventFilter,
  nextScan,
  nextScanChip,
  shellModePresentation,
} from '../../../../src/mods/simian-space/model/mode.ts';
import type { ScanMode } from '../../../../src/mods/simian-space/model/types.ts';

describe('model/mode shellModePresentation', () => {
  test('live presentation exposes only live-supported scans and LIVE labels', () => {
    const live = shellModePresentation('live');
    expect(live.modeBadgeLabel).toBe('LIVE');
    expect(live.modeToggleActive).toBe(false);
    expect(live.returnFromEventLabel).toBe('Back to live');
    expect([...live.allowedScanIds]).toEqual(['activity', 'attention', 'consumption', 'context']);
    expect(live.cycleScansOnNarrow).toBe(true);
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

  test('only the scans and their cycle depend on the place', () => {
    for (const mode of ['live', 'demo'] as const)
      for (const place of ['map', 'all', 'galaxy', 'planet'] as const) {
        const { allowedScanIds, cycleScansOnNarrow, ...rest } = shellModePresentation(mode, place);
        expect(shellModePresentation(mode)).toMatchObject(rest);
        // One chip that steps through two would hide that there are two.
        expect(cycleScansOnNarrow).toBe(place === 'map');
        expect([...allowedScanIds]).toEqual(
          place === 'map'
            ? ['activity', 'attention', 'consumption', 'context']
            : place === 'planet'
              ? []
              : ['activity', 'attention'],
        );
      }
  });

  test('a scan that is not shown, or has nothing to answer with, is drawn as Activity', () => {
    const none = new Map<ScanMode, string>();
    const context = (mode: 'live' | 'demo', place?: 'all' | 'map') =>
      drawnScan(shellModePresentation(mode, place), 'context', none);
    expect(context('demo')).toBe('context');
    expect(context('demo', 'all')).toBe('activity');
    expect(context('demo', 'map')).toBe('context');
    expect(drawnScan(shellModePresentation('demo', 'map'), 'ownership', none)).toBe('activity');
    expect(context('live')).toBe('context');
    expect(context('live', 'all')).toBe('activity');
    expect(drawnScan(shellModePresentation('live', 'all'), 'attention', none)).toBe('attention');
    const gaps = new Map<ScanMode, string>([['context', 'No number.']]);
    expect(drawnScan(shellModePresentation('live'), 'context', gaps)).toBe('activity');
    expect(drawnScan(shellModePresentation('live'), 'consumption', gaps)).toBe('consumption');
  });

  test('one chip for all steps over the scans that have nothing to answer with, and says why', () => {
    const live = shellModePresentation('live');
    const steps = (gaps: ReadonlyMap<ScanMode, string>) => {
      const seen: ScanMode[] = ['activity'];
      for (let step = 0; step < 4; step++)
        seen.push(nextScan(live, seen.at(-1) ?? 'activity', gaps));
      return seen;
    };
    const off = new Map<ScanMode, string>([
      ['consumption', 'Turn it on.'],
      ['context', 'Turn it on.'],
    ]);
    expect(steps(new Map())).toEqual([
      'activity',
      'attention',
      'consumption',
      'context',
      'activity',
    ]);
    expect(steps(off)).toEqual(['activity', 'attention', 'activity', 'attention', 'activity']);
    const chip = (place: 'map' | 'system', chosen: ScanMode, gaps: ReadonlyMap<ScanMode, string>) =>
      nextScanChip(shellModePresentation('live', place), 'activity', chosen, gaps, (id) => id);
    expect(chip('system', 'activity', new Map())).toEqual({
      next: 'attention',
      isIdle: false,
      hint: 'Next scan · attention',
    });
    expect(chip('system', 'context', off).hint).toBe('Next scan · attention\nTurn it on.');
    // On the map, who needs a person is known without the numbers.
    expect(chip('map', 'activity', off)).toEqual({
      next: 'attention',
      isIdle: false,
      hint: 'Next scan · attention\nTurn it on.',
    });
    const none = new Map([...off, ['attention', 'No state.'] as const]);
    expect(chip('map', 'activity', none)).toEqual({
      next: 'activity',
      isIdle: true,
      hint: 'Turn it on.\nNo state.',
    });
    // A chosen one that waits for its numbers can be taken off; one of another place cannot.
    expect(chip('map', 'context', none)).toEqual({
      next: 'activity',
      isIdle: false,
      hint: 'Take context off\nTurn it on.\nNo state.',
    });
    expect(chip('map', 'ownership', none).isIdle).toBe(true);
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
      ['error', 'Failed'],
    ]);
    expect(live.uncollectedNote).toContain('Exchanges');
    expect(live.uncollectedNote).toContain('Gaps');
    expect(live.uncollectedNote.toLowerCase()).toContain('not collected');

    // Status labels for every agent status plus null -> Unknown
    expect(agentStatusLabel('working')).toBe('Working');
    expect(agentStatusLabel('idle')).toBe('Idle');
    expect(agentStatusLabel('done')).toBe('Finished');
    expect(agentStatusLabel('blocked')).toBe('Needs you');
    expect(agentStatusLabel('error')).toBe('Failed');
    expect(agentStatusLabel('unknown')).toBe('Unknown');
    expect(agentStatusLabel(null)).toBe('Unknown');

    // Live badge uses current body status, never TRANSITION
    expect(eventBadgePresentation({ kind: 'transition' }, 'working', live)).toEqual({
      icon: ICONS.working,
      ink: 'working',
      label: 'Working',
      tone: 'working',
    });
    expect(eventBadgePresentation({ kind: 'transition' }, 'idle', live)).toEqual({
      icon: ICONS.idle,
      ink: 'idle',
      label: 'Idle',
      tone: 'idle',
    });
    expect(eventBadgePresentation({ kind: 'transition' }, 'error', live)).toEqual({
      icon: ICONS.failed,
      ink: 'error',
      label: 'Failed',
      tone: 'error',
    });
    expect(eventBadgePresentation({ kind: 'transition' }, 'unknown', live)).toEqual({
      icon: null,
      ink: 'dim',
      label: 'Unknown',
      tone: 'unknown',
    });
    expect(eventBadgePresentation({ kind: 'transition' }, null, live)).toEqual({
      icon: null,
      ink: 'dim',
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
      ['error', 'Failed'],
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
      icon: ICONS.message,
      ink: 'link',
      label: 'EXCHANGE',
      tone: 'exchange',
    });
    expect(eventBadgePresentation({ kind: 'gap' }, null, demo)).toEqual({
      icon: null,
      ink: 'error',
      label: 'GAP',
      tone: 'gap',
    });
    expect(matchesEventFilter({ kind: 'exchange' }, 'working', 'exchange', demo)).toBe(true);
    expect(matchesEventFilter({ kind: 'transition' }, 'working', 'exchange', demo)).toBe(false);
    expect(formatEventsCountLabel(4, 14, true, demo)).toBe('4 of 14 shown');
    expect(formatEventsCountLabel(14, 14, false, demo)).toBe('14 demo events');
  });
});
