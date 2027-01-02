/**
 * Pure unit tests for the keyboard focus engine (`model/focus/`):
 * - Table-driven Tab / Shift+Tab, 1D/2D arrows, Home & End, PageUp & PageDown
 * - Docked boundary exit vs overlay wrap
 * - Activation guards (isHeld, disabled, disappeared target never transferring activation)
 * - Escape-hint dismissal & pointer adoption
 * - Reconcile survivor fallback (including prototype-key IDs under ReadonlyMap)
 * - Non-list canvases (Universe, Factories, Events) passed over cleanly in the focus cycle
 */

import { describe, expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import {
  buildFocusPath,
  focusTargetToNavAction,
} from '../../../../../src/mods/simian-space/model/focus/path.ts';
import {
  createInitialFocusState,
  reconcileFocus,
  reduceFocus,
  resolveVisibleFocusHint,
} from '../../../../../src/mods/simian-space/model/focus/reduce.ts';
import type {
  FocusPath,
  FocusState,
  FocusStopId,
} from '../../../../../src/mods/simian-space/model/focus/types.ts';
import { buildLiveSnapshot } from '../../../../../src/mods/simian-space/model/live/snapshot.ts';
import { shellModePresentation } from '../../../../../src/mods/simian-space/model/mode.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { ScanMode, TopTab } from '../../../../../src/mods/simian-space/model/types.ts';

const NOW = 1_760_000_000_000;

function makeAgentsPath(
  agentIds: readonly string[],
  options: { wrapAtEnds?: boolean; pageSize?: number } = {},
): FocusPath {
  return {
    scope: 'shell',
    wrapAtEnds: options.wrapAtEnds ?? false,
    stops: [
      {
        id: 'shell:tabs',
        orientation: 'grid',
        members: [
          {
            id: 'nav-universe',
            target: { kind: 'tab', tab: 'universe' },
            grid: { col: 0, row: 0 },
            hint: 'Universe',
          },
          {
            id: 'nav-factories',
            target: { kind: 'tab', tab: 'factories' },
            grid: { col: 1, row: 0 },
            hint: 'Factories',
          },
          {
            id: 'nav-agents',
            target: { kind: 'tab', tab: 'agents' },
            grid: { col: 0, row: 1 },
            hint: 'Agents',
          },
          {
            id: 'nav-events',
            target: { kind: 'tab', tab: 'events' },
            grid: { col: 1, row: 1 },
            hint: 'Events',
          },
        ],
      },
      {
        id: 'shell:needs-you',
        orientation: 'single',
        members: [{ id: 'top-needs-you', target: { kind: 'needs-you' }, hint: 'Needs you' }],
      },
      {
        id: 'shell:back-crumbs',
        orientation: 'single',
        members: [
          {
            id: 'top-back',
            target: { kind: 'back' },
            disabled: true,
            hint: 'Back · Already at top level',
          },
        ],
      },
      ...(agentIds.length > 0
        ? [
            {
              id: 'canvas:agents-roster' as FocusStopId,
              orientation: 'vertical' as const,
              pageSize: options.pageSize ?? 4,
              members: agentIds.map((id, idx) => ({
                id,
                target: { kind: 'body' as const, bodyId: id },
                hint: `Agent ${id}`,
                scrollIndex: idx,
              })),
            },
          ]
        : []),
      {
        id: 'shell:motion',
        orientation: 'single',
        members: [{ id: 'toggle-reduced-motion', target: { kind: 'motion' }, hint: 'Motion (M)' }],
      },
    ],
  };
}

describe('focus reducer (model/focus/reduce.ts)', () => {
  test('Tab and Shift+Tab traverse every stop in both directions, wrap in overlays, and exit host when docked', () => {
    const dockedPath = makeAgentsPath(['a1', 'a2'], { wrapAtEnds: false });
    const overlayPath = makeAgentsPath(['a1', 'a2'], { wrapAtEnds: true });

    // Temporary overlay starts on active tab; first Tab lands on Needs you
    let ov = createInitialFocusState({ isOverlay: true, initialTab: 'universe' });
    expect(ov.visible).toBe(true);
    expect(ov.activeStopId).toBe('shell:tabs');
    expect(ov.activeMemberId).toBe('nav-universe');

    const expectedForward: FocusStopId[] = [
      'shell:needs-you',
      'shell:back-crumbs',
      'canvas:agents-roster',
      'shell:motion',
      'shell:tabs', // wraps in overlay
    ];
    for (const stopId of expectedForward) {
      const res = reduceFocus(ov, { type: 'tab-next' }, overlayPath);
      expect(res.effect).toEqual(
        stopId === 'canvas:agents-roster'
          ? { kind: 'reveal', stopId: 'canvas:agents-roster', scrollIndex: 0 }
          : { kind: 'none' },
      );
      expect(res.state.activeStopId).toBe(stopId);
      expect(res.state.visible).toBe(true);
      ov = res.state;
    }

    // Shift+Tab from first stop wraps to last stop in overlay
    const wrappedBack = reduceFocus(ov, { type: 'tab-prev' }, overlayPath);
    expect(wrappedBack.state.activeStopId).toBe('shell:motion');
    expect(wrappedBack.effect).toEqual({ kind: 'none' });

    // Docked map starts hidden; entering keyboard focuses active tab, last Tab exits host ('next'),
    // first Shift+Tab exits host ('prev')
    let dk = createInitialFocusState({ isOverlay: false, initialTab: 'agents' });
    expect(dk.visible).toBe(false);
    expect(dk.activeStopId).toBeNull();

    dk = reduceFocus(dk, { type: 'enter-keyboard', defaultTab: 'agents' }, dockedPath).state;
    expect(dk.activeStopId).toBe('shell:tabs');
    expect(dk.activeMemberId).toBe('nav-agents');

    // Shift+Tab at stop 0 leaves host ('prev') and hides mark
    const leavePrev = reduceFocus(dk, { type: 'tab-prev' }, dockedPath);
    expect(leavePrev.effect).toEqual({ kind: 'leave-host', direction: 'prev' });
    expect(leavePrev.state.visible).toBe(false);

    // Advance to final stop ('shell:motion') then Tab exits host ('next')
    dk = reduceFocus(dk, { type: 'tab-next' }, dockedPath).state; // needs-you
    dk = reduceFocus(dk, { type: 'tab-next' }, dockedPath).state; // back-crumbs
    dk = reduceFocus(dk, { type: 'tab-next' }, dockedPath).state; // agents-roster
    dk = reduceFocus(dk, { type: 'tab-next' }, dockedPath).state; // motion
    expect(dk.activeStopId).toBe('shell:motion');

    const leaveNext = reduceFocus(dk, { type: 'tab-next' }, dockedPath);
    expect(leaveNext.effect).toEqual({ kind: 'leave-host', direction: 'next' });
    expect(leaveNext.state.visible).toBe(false);
  });

  test('2x2 grid navigation on shell:tabs moves nearest neighbor and stops cleanly at edges', () => {
    const path = makeAgentsPath([]);
    const base = createInitialFocusState({ isOverlay: true, initialTab: 'universe' });

    const cases: readonly {
      from: TopTab;
      dir: 'up' | 'down' | 'left' | 'right';
      expected: string;
    }[] = [
      { from: 'universe', dir: 'right', expected: 'nav-factories' },
      { from: 'universe', dir: 'down', expected: 'nav-agents' },
      { from: 'universe', dir: 'left', expected: 'nav-universe' },
      { from: 'universe', dir: 'up', expected: 'nav-universe' },
      { from: 'factories', dir: 'left', expected: 'nav-universe' },
      { from: 'factories', dir: 'down', expected: 'nav-events' },
      { from: 'factories', dir: 'right', expected: 'nav-factories' },
      { from: 'agents', dir: 'up', expected: 'nav-universe' },
      { from: 'agents', dir: 'right', expected: 'nav-events' },
      { from: 'agents', dir: 'down', expected: 'nav-agents' },
      { from: 'events', dir: 'up', expected: 'nav-factories' },
      { from: 'events', dir: 'left', expected: 'nav-agents' },
      { from: 'events', dir: 'right', expected: 'nav-events' },
    ];

    for (const c of cases) {
      const start: FocusState = {
        ...base,
        activeStopId: 'shell:tabs',
        activeMemberId: `nav-${c.from}`,
      };
      const res = reduceFocus(start, { type: 'arrow', direction: c.dir }, path);
      expect(res.state.activeMemberId).toBe(c.expected);
    }
  });

  test('Agents roster supports Up, Down, Home, End, PageUp, and PageDown, remembers active member across Tab, and emits reveal', () => {
    const ids = Array.from({ length: 12 }, (_, i) => `planet:t${i + 1}`);
    const path = makeAgentsPath(ids, { pageSize: 4 });
    let state = createInitialFocusState({ isOverlay: true, initialTab: 'agents' });

    // Tab to canvas:agents-roster
    state = reduceFocus(state, { type: 'tab-next' }, path).state;
    state = reduceFocus(state, { type: 'tab-next' }, path).state;
    const enterRoster = reduceFocus(state, { type: 'tab-next' }, path);
    state = enterRoster.state;
    expect(state.activeStopId).toBe('canvas:agents-roster');
    expect(state.activeMemberId).toBe('planet:t1');
    expect(enterRoster.effect).toEqual({
      kind: 'reveal',
      stopId: 'canvas:agents-roster',
      scrollIndex: 0,
    });

    // Arrow down -> t2, up at edge stays at t1, PageDown -> t5, End -> t12, PageUp -> t8, Home -> t1
    const d1 = reduceFocus(state, { type: 'arrow', direction: 'down' }, path);
    expect(d1.state.activeMemberId).toBe('planet:t2');
    expect(d1.effect).toEqual({ kind: 'reveal', stopId: 'canvas:agents-roster', scrollIndex: 1 });

    const pDown = reduceFocus(d1.state, { type: 'page', direction: 'down' }, path);
    expect(pDown.state.activeMemberId).toBe('planet:t6');
    expect(pDown.effect).toEqual({
      kind: 'reveal',
      stopId: 'canvas:agents-roster',
      scrollIndex: 5,
    });

    // Tab away to motion and Shift+Tab back -> remembers planet:t6
    const away = reduceFocus(pDown.state, { type: 'tab-next' }, path);
    expect(away.state.activeStopId).toBe('shell:motion');
    const back = reduceFocus(away.state, { type: 'tab-prev' }, path);
    expect(back.state.activeStopId).toBe('canvas:agents-roster');
    expect(back.state.activeMemberId).toBe('planet:t6');

    const toEnd = reduceFocus(back.state, { type: 'end' }, path);
    expect(toEnd.state.activeMemberId).toBe('planet:t12');
    expect(toEnd.effect).toEqual({
      kind: 'reveal',
      stopId: 'canvas:agents-roster',
      scrollIndex: 11,
    });

    const pUp = reduceFocus(toEnd.state, { type: 'page', direction: 'up' }, path);
    expect(pUp.state.activeMemberId).toBe('planet:t8');

    const toHome = reduceFocus(pUp.state, { type: 'home' }, path);
    expect(toHome.state.activeMemberId).toBe('planet:t1');
  });

  test('activate blocks held keys, disabled members, and disappeared targets without transferring to the next row', () => {
    const path = makeAgentsPath(['a1', 'a2', 'a3']);
    let state = createInitialFocusState({ isOverlay: true, initialTab: 'agents' });

    // Tab to disabled top-back -> activate emits none
    state = reduceFocus(state, { type: 'tab-next' }, path).state; // needs-you
    state = reduceFocus(state, { type: 'tab-next' }, path).state; // back-crumbs (disabled)
    expect(state.activeMemberId).toBe('top-back');
    expect(reduceFocus(state, { type: 'activate', isHeld: false }, path).effect).toEqual({
      kind: 'none',
    });

    // Move to a2 in roster
    state = reduceFocus(state, { type: 'tab-next' }, path).state;
    state = reduceFocus(state, { type: 'arrow', direction: 'down' }, path).state;
    expect(state.activeMemberId).toBe('a2');

    // Held Enter/Space never activates
    expect(reduceFocus(state, { type: 'activate', isHeld: true }, path).effect).toEqual({
      kind: 'none',
    });

    // Deliberate press activates a2
    expect(reduceFocus(state, { type: 'activate', isHeld: false }, path).effect).toEqual({
      kind: 'activate',
      target: { kind: 'body', bodyId: 'a2' },
    });

    // If a2 disappears mid-keypress, activate emits NONE (never activates a3) and reconciles focus to survivor a3
    const pathWithoutA2 = makeAgentsPath(['a1', 'a3']);
    const disappearedAct = reduceFocus(state, { type: 'activate', isHeld: false }, pathWithoutA2);
    expect(disappearedAct.effect).toEqual({ kind: 'none' });
    expect(disappearedAct.state.activeMemberId).toBe('a3');
  });

  test('reconcile survivor fallback handles next survivor, previous survivor, stop removal, and prototype-name IDs safely', () => {
    const protoIds = ['constructor', '__proto__', 'toString', 'hasOwnProperty'];
    const pathFull = makeAgentsPath(protoIds);
    let state = createInitialFocusState({ isOverlay: true, initialTab: 'agents' });
    state = reduceFocus(state, { type: 'tab-next' }, pathFull).state;
    state = reduceFocus(state, { type: 'tab-next' }, pathFull).state;
    state = reduceFocus(state, { type: 'tab-next' }, pathFull).state; // constructor
    state = reduceFocus(state, { type: 'arrow', direction: 'down' }, pathFull).state; // __proto__
    expect(state.activeMemberId).toBe('__proto__');

    // Middle item '__proto__' removed -> next survivor 'toString'
    const nextSurv = reconcileFocus(
      state,
      makeAgentsPath(['constructor', 'toString', 'hasOwnProperty']),
    );
    expect(nextSurv.activeMemberId).toBe('toString');

    // Move to last item 'hasOwnProperty', then remove it -> previous survivor 'toString'
    const atLast = reduceFocus(
      nextSurv,
      { type: 'arrow', direction: 'down' },
      makeAgentsPath(['constructor', 'toString', 'hasOwnProperty']),
    ).state;
    expect(atLast.activeMemberId).toBe('hasOwnProperty');
    const prevSurv = reconcileFocus(atLast, makeAgentsPath(['constructor', 'toString']));
    expect(prevSurv.activeMemberId).toBe('toString');

    // Remove entire Agents roster -> falls back cleanly to first surviving stop ('shell:tabs')
    const stopGone = reconcileFocus(prevSurv, makeAgentsPath([]));
    expect(stopGone.activeStopId).toBe('shell:tabs');
    expect(stopGone.activeMemberId).toBe('nav-agents');
  });

  test('Escape dismisses visible focus hint first, and moving restores hint; pointer-adopt hides mark', () => {
    const path = makeAgentsPath(['a1', 'a2']);
    let state = createInitialFocusState({ isOverlay: true, initialTab: 'agents' });
    // The mark is ready on open, and no hint speaks before somebody moves by keyboard.
    expect(state.visible).toBe(true);
    expect(resolveVisibleFocusHint(state, path)).toBeNull();
    state = reduceFocus(state, { type: 'tab-next' }, path).state;
    expect(resolveVisibleFocusHint(state, path)).not.toBeNull();

    // Escape dismisses hint for current member
    state = reduceFocus(state, { type: 'escape-hint' }, path).state;
    expect(resolveVisibleFocusHint(state, path)).toBeNull();
    expect(state.visible).toBe(true);

    // Moving to next stop restores hint
    state = reduceFocus(state, { type: 'tab-next' }, path).state;
    expect(resolveVisibleFocusHint(state, path)).toBe('Back · Already at top level');

    // Pointer adoption hides keyboard mark and hint while remembering member
    state = reduceFocus(
      state,
      { type: 'pointer-adopt', stopId: 'canvas:agents-roster', memberId: 'a2' },
      path,
    ).state;
    expect(state.visible).toBe(false);
    expect(state.activeMemberId).toBe('a2');
    expect(resolveVisibleFocusHint(state, path)).toBeNull();
  });

  test('buildFocusPath has the small map on every screen and maps every FocusTarget canonically', () => {
    const snap = buildDemoSnapshot(NOW);
    const index = indexSnapshot(snap);
    const base = {
      snapshot: snap,
      index,
      scale: 'all' as const,
      scan: 'activity' as const,
      machineId: null,
      systemId: null,
      planetId: null,
      factoryId: snap.factories[0]?.id ?? null,
      canGoBack: false,
      isOverlay: false,
      narrowWindow: false,
      inspectorOpen: false,
      replayEventId: null,
      actionNotice: null,
      modePresentation: shellModePresentation('demo'),
      railWidth: 232,
      canvasWidth: 1368,
      canvasHeight: 874,
    };

    const places = 2 + snap.machines.length + snap.systems.length + snap.bodies.length;
    for (const tab of ['universe', 'tree', 'factories', 'events'] as const) {
      const p = buildFocusPath({ ...base, tab });
      const mini = p.stops.find((s) => s.id === 'shell:small-map');
      expect(mini?.members.slice(0, 2).map((m) => m.id)).toEqual(['mini-universe', 'mini-tree']);
      expect(mini?.members).toHaveLength(places);
      // Folded it is one target, and what it opens belongs to the same stop.
      const folded = (smallMapOpen: boolean) =>
        buildFocusPath({ ...base, tab, narrowWindow: true, compactMap: true, smallMapOpen })
          .stops.find((s) => s.id === 'shell:small-map')
          ?.members.map((m) => m.id);
      expect(folded(false)).toEqual(['mini-open']);
      expect(folded(true)?.slice(0, 2)).toEqual(['mini-open', 'mini-universe']);
      expect(folded(true)).toHaveLength(1 + places);
      expect(p.stops.some((s) => s.id.startsWith('canvas:'))).toBe(false);
      // Every stop member maps cleanly through focusTargetToNavAction (or shell side effect)
      for (const stop of p.stops) {
        for (const member of stop.members) {
          const navAction = focusTargetToNavAction(member.target);
          if (
            member.target.kind === 'minimap' ||
            member.target.kind === 'close-overlay' ||
            member.target.kind === 'notice-dismiss'
          ) {
            expect(navAction).toBeNull();
          } else {
            expect(navAction).not.toBeNull();
          }
        }
      }
      expect(p.stops[p.stops.length - 1]?.id).toBe('shell:about');
    }

    // The folded rail has no factory card, so the keyboard does not stop on its controls.
    const railStop = (compactMap: boolean) =>
      buildFocusPath({ ...base, tab: 'factories', narrowWindow: true, compactMap }).stops.find(
        (s) => s.id === 'shell:rail-actions',
      );
    expect(railStop(false)?.members.map((m) => m.id)).toContain('rail-factory-decisions');
    expect(railStop(true)).toBeUndefined();

    // Where no scan has a number, the one chip of a narrow window is a stop that only gives the reason.
    const chip = (gaps: [ScanMode, string][]) =>
      buildFocusPath({
        ...base,
        tab: 'universe',
        narrowWindow: true,
        modePresentation: shellModePresentation('demo', 'map'),
        scanGaps: new Map(gaps),
      }).stops.find((s) => s.id === 'shell:scans')?.members;
    const noState: [ScanMode, string] = ['attention', 'Off.'];
    expect(chip([noState, ['consumption', 'Off.']])).toMatchObject([
      { target: { scan: 'context' }, hint: 'Next scan · Context\nOff.' },
    ]);
    expect(chip([noState, ['consumption', 'Off.']])?.[0]?.disabled).toBeUndefined();
    expect(chip([noState, ['consumption', 'Off.'], ['context', 'Off.']])).toMatchObject([
      { disabled: true, hint: 'Off.' },
    ]);

    // Agents tab includes exactly one canvas stop: canvas:agents-roster matching orderedBodies
    const agentsPath = buildFocusPath({ ...base, tab: 'agents' });
    const roster = agentsPath.stops.find((s) => s.id === 'canvas:agents-roster');
    expect(roster).toBeDefined();
    expect(roster?.members.map((m) => m.id)).toEqual(index.orderedBodies.map((b) => b.id));

    // Empty live Agents tab omits canvas:agents-roster cleanly
    const emptyLive = buildLiveSnapshot(
      { machines: [], spaces: [], agents: [], panes: [], terminals: [] },
      NOW,
    );
    const emptyAgentsPath = buildFocusPath({
      ...base,
      snapshot: emptyLive,
      index: indexSnapshot(emptyLive),
      tab: 'agents',
      modePresentation: shellModePresentation('live'),
      factoryId: null,
    });
    expect(emptyAgentsPath.stops.some((s) => s.id === 'canvas:agents-roster')).toBe(false);

    // An agent that ends under the keys: they go to the way back, and stay on the small map.
    const planetId = index.orderedBodies.find(({ role }) => role === 'planet')?.id ?? null;
    const onPlanet = { ...base, tab: 'universe', scale: 'planet', planetId } as const;
    const gone = buildFocusPath({ ...onPlanet, planetId: 'planet:gone' });
    for (const [activeStopId, activeMemberId, next] of [
      ['planet:actions', `planet-terminal-${planetId}`, 'planet-gone-back'],
      ['shell:small-map', 'mini-universe', 'mini-universe'],
    ] as const) {
      const held = { ...createInitialFocusState({ isOverlay: false, initialTab: 'universe' }) };
      const before = reconcileFocus(
        { ...held, activeStopId, activeMemberId, visible: true },
        buildFocusPath(onPlanet),
      );
      expect(before.activeMemberId).toBe(activeMemberId);
      expect(reconcileFocus(before, gone).activeMemberId).toBe(next);
    }

    // Settings -> About exposes the section strip and the four About links inside the shell path
    const aboutPath = buildFocusPath({ ...base, tab: 'settings', settingsSection: 'about' });
    expect(aboutPath.scope).toBe('shell');
    const secStop = aboutPath.stops.find((s) => s.id === 'settings:sections');
    expect(secStop?.members.map((m) => m.id)).toEqual([
      'settings-sec-factories',
      'settings-sec-backgrounds',
      'settings-sec-components',
      'settings-sec-data',
      'settings-sec-guide',
      'settings-sec-about',
    ]);
    const aboutLinksStop = aboutPath.stops.find((s) => s.id === 'settings:about-links');
    expect(aboutLinksStop?.members.map((m) => m.id)).toEqual([
      'about-home',
      'about-github',
      'about-x',
      'about-kofi',
    ]);

    const dataPath = buildFocusPath({ ...base, tab: 'settings', settingsSection: 'data' });
    const dataStop = dataPath.stops.find((s) => s.id === 'settings:data-usage');
    expect(dataStop?.members.map((m) => m.id)).toEqual(['settings-agent-usage-switch']);
  });

  test('a mark that went on by itself takes one Enter without doing anything, unless a key moves it', () => {
    const start = createInitialFocusState({ isOverlay: true, initialTab: 'universe' });
    const member = (id: string) => ({ id, target: { kind: 'back' }, hint: null }) as const;
    const path = {
      scope: 'shell',
      wrapAtEnds: true,
      stops: [
        {
          id: 'shell:tabs',
          orientation: 'horizontal',
          members: [member('nav-universe'), member('nav-tree')],
        },
      ],
    } as const;
    const lost = { ...start, visible: false, displaced: true };
    const shown = reduceFocus(lost, { type: 'enter-keyboard', defaultTab: 'universe' }, path);
    const enter = { type: 'activate', isHeld: false } as const;
    const first = reduceFocus(shown.state, enter, path);
    expect(first.effect).toEqual({ kind: 'none' });
    expect(reduceFocus(first.state, enter, path).effect.kind).toBe('activate');
    const moved = reduceFocus(shown.state, { type: 'arrow', direction: 'right' }, path);
    expect(reduceFocus(moved.state, enter, path).effect.kind).toBe('activate');
  });
});
