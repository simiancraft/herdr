/**
 * Pure unit tests for keyboard mapping, repeat-key gating, Escape ladder, and focus auto-entry:
 * - Table-driven `keyToIntent(key, isHeld, context)` across every key spelling,
 *   held-key suppression, text-field focus guard, canGoBack guard, and prototype keys.
 * - Ordered `resolveEscapeLadder` with one test per rung and priority verification.
 * - Reducer auto-entry on arrow, Home, End, PageUp, PageDown, and Tab when no stop is active.
 */

import { describe, expect, test } from 'bun:test';
import {
  ACTION_ESCAPE,
  ACTION_FOCUS_NEXT,
  ACTION_FOCUS_PREV,
  activationKeyToken,
  FOCUS_KEY_CONTEXT,
  type KeyIntent,
  type KeyIntentContext,
  keyToIntent,
  resolveEscapeLadder,
  SCOPED_KEY_BINDINGS,
} from '../../../../../src/mods/simian-space/model/focus/keys.ts';
import {
  createInitialFocusState,
  reduceFocus,
} from '../../../../../src/mods/simian-space/model/focus/reduce.ts';
import type { FocusPath } from '../../../../../src/mods/simian-space/model/focus/types.ts';
import {
  createInitialNavState,
  type NavState,
} from '../../../../../src/mods/simian-space/model/nav/state.ts';

const BASE_CTX: KeyIntentContext = {
  textFieldFocused: false,
  canGoBack: true,
  activeTab: 'agents',
};

describe('pure key map (model/focus/keys.ts)', () => {
  test('SCOPED_KEY_BINDINGS binds tab, shift-tab, and escape strictly to FOCUS_KEY_CONTEXT', () => {
    expect(SCOPED_KEY_BINDINGS).toEqual([
      { keystroke: 'tab', action: ACTION_FOCUS_NEXT, context: FOCUS_KEY_CONTEXT },
      { keystroke: 'shift-tab', action: ACTION_FOCUS_PREV, context: FOCUS_KEY_CONTEXT },
      { keystroke: 'escape', action: ACTION_ESCAPE, context: FOCUS_KEY_CONTEXT },
    ]);
  });

  test('keyToIntent maps every recognized key spelling cleanly and ignores unknown or prototype keys', () => {
    const cases: readonly { key: string; expected: KeyIntent }[] = [
      { key: 'escape', expected: { kind: 'escape-ladder' } },
      { key: 'backspace', expected: { kind: 'back' } },
      {
        key: 'enter',
        expected: {
          kind: 'focus-action',
          action: { type: 'activate', isHeld: false },
          activationKey: 'enter',
        },
      },
      {
        key: 'space',
        expected: {
          kind: 'focus-action',
          action: { type: 'activate', isHeld: false },
          activationKey: 'space',
        },
      },
      {
        key: ' ',
        expected: {
          kind: 'focus-action',
          action: { type: 'activate', isHeld: false },
          activationKey: 'space',
        },
      },
      {
        key: 'up',
        expected: {
          kind: 'focus-action',
          action: { type: 'arrow', direction: 'up', defaultTab: 'agents' },
        },
      },
      {
        key: 'arrowup',
        expected: {
          kind: 'focus-action',
          action: { type: 'arrow', direction: 'up', defaultTab: 'agents' },
        },
      },
      {
        key: 'down',
        expected: {
          kind: 'focus-action',
          action: { type: 'arrow', direction: 'down', defaultTab: 'agents' },
        },
      },
      {
        key: 'arrowdown',
        expected: {
          kind: 'focus-action',
          action: { type: 'arrow', direction: 'down', defaultTab: 'agents' },
        },
      },
      {
        key: 'left',
        expected: {
          kind: 'focus-action',
          action: { type: 'arrow', direction: 'left', defaultTab: 'agents' },
        },
      },
      {
        key: 'arrowleft',
        expected: {
          kind: 'focus-action',
          action: { type: 'arrow', direction: 'left', defaultTab: 'agents' },
        },
      },
      {
        key: 'right',
        expected: {
          kind: 'focus-action',
          action: { type: 'arrow', direction: 'right', defaultTab: 'agents' },
        },
      },
      {
        key: 'arrowright',
        expected: {
          kind: 'focus-action',
          action: { type: 'arrow', direction: 'right', defaultTab: 'agents' },
        },
      },
      {
        key: 'home',
        expected: { kind: 'focus-action', action: { type: 'home', defaultTab: 'agents' } },
      },
      {
        key: 'end',
        expected: { kind: 'focus-action', action: { type: 'end', defaultTab: 'agents' } },
      },
      {
        key: 'pageup',
        expected: {
          kind: 'focus-action',
          action: { type: 'page', direction: 'up', defaultTab: 'agents' },
        },
      },
      {
        key: 'pagedown',
        expected: {
          kind: 'focus-action',
          action: { type: 'page', direction: 'down', defaultTab: 'agents' },
        },
      },
      { key: '1', expected: { kind: 'shortcut', target: { kind: 'tab', tab: 'universe' } } },
      { key: '2', expected: { kind: 'shortcut', target: { kind: 'tab', tab: 'tree' } } },
      { key: '3', expected: { kind: 'shortcut', target: { kind: 'tab', tab: 'factories' } } },
      { key: '4', expected: { kind: 'shortcut', target: { kind: 'tab', tab: 'agents' } } },
      { key: '5', expected: { kind: 'shortcut', target: { kind: 'tab', tab: 'events' } } },
      { key: '6', expected: { kind: 'shortcut', target: { kind: 'tab', tab: 'settings' } } },
      { key: '7', expected: { kind: 'none' } },
      { key: 'm', expected: { kind: 'shortcut', target: { kind: 'motion' } } },
      { key: '[', expected: { kind: 'shortcut', target: { kind: 'peer-step', delta: -1 } } },
      { key: ']', expected: { kind: 'shortcut', target: { kind: 'peer-step', delta: 1 } } },
      // Unknown and Object.prototype names must return none
      { key: '', expected: { kind: 'none' } },
      { key: 'x', expected: { kind: 'none' } },
      { key: 'tab', expected: { kind: 'none' } },
      { key: 'constructor', expected: { kind: 'none' } },
      { key: '__proto__', expected: { kind: 'none' } },
      { key: 'toString', expected: { kind: 'none' } },
      { key: 'valueOf', expected: { kind: 'none' } },
      { key: 'hasOwnProperty', expected: { kind: 'none' } },
    ];

    for (const c of cases) {
      expect(keyToIntent(c.key, false, BASE_CTX), `key=${JSON.stringify(c.key)}`).toEqual(
        c.expected,
      );
    }
  });

  test('keyToIntent suppresses activation on held keys (both isHeld and per-key key-down gate) while allowing held navigation repeats', () => {
    for (const key of ['enter', 'space', ' ']) {
      expect(keyToIntent(key, true, BASE_CTX)).toEqual({ kind: 'consume' });
    }
    expect(activationKeyToken('enter')).toBe('enter');
    expect(activationKeyToken('space')).toBe('space');
    expect(activationKeyToken(' ')).toBe('space');
    expect(activationKeyToken('down')).toBeNull();
    expect(activationKeyToken('constructor')).toBeNull();

    // Per-key gate blocks repeat downs even when the host reports isHeld === false
    const spaceHeldCtx: KeyIntentContext = {
      ...BASE_CTX,
      heldActivationKeys: new Set(['space']),
    };
    expect(keyToIntent('space', false, spaceHeldCtx)).toEqual({ kind: 'consume' });
    expect(keyToIntent(' ', false, spaceHeldCtx)).toEqual({ kind: 'consume' });
    // Independent key ('enter') still activates while 'space' is gated
    expect(keyToIntent('enter', false, spaceHeldCtx)).toEqual({
      kind: 'focus-action',
      action: { type: 'activate', isHeld: false },
      activationKey: 'enter',
    });

    expect(keyToIntent('down', true, BASE_CTX)).toEqual({
      kind: 'focus-action',
      action: { type: 'arrow', direction: 'down', defaultTab: 'agents' },
    });
    expect(keyToIntent('pagedown', true, BASE_CTX)).toEqual({
      kind: 'focus-action',
      action: { type: 'page', direction: 'down', defaultTab: 'agents' },
    });
  });

  test('keyToIntent guards text-field focus (only Escape passes) and canGoBack for Backspace', () => {
    const typingCtx: KeyIntentContext = {
      textFieldFocused: true,
      canGoBack: true,
      activeTab: 'factories',
    };
    expect(keyToIntent('escape', false, typingCtx)).toEqual({ kind: 'escape-ladder' });
    for (const key of [
      'enter',
      'space',
      ' ',
      'backspace',
      'up',
      'down',
      'left',
      'right',
      'home',
      'end',
      'pageup',
      'pagedown',
      '1',
      '2',
      '3',
      '4',
      '5',
      'm',
      '[',
      ']',
    ]) {
      expect(keyToIntent(key, false, typingCtx), `typing key=${JSON.stringify(key)}`).toEqual({
        kind: 'none',
      });
    }

    expect(
      keyToIntent('backspace', false, {
        textFieldFocused: false,
        canGoBack: false,
        activeTab: 'universe',
      }),
    ).toEqual({ kind: 'none' });
  });
});

describe('ordered Escape ladder (resolveEscapeLadder)', () => {
  function makeNav(overrides: Partial<NavState> = {}): NavState {
    return {
      ...createInitialNavState({
        demo: true,
        initialTab: 'factories',
        initialScale: null,
      }),
      ...overrides,
    };
  }

  test('rung 1: focused text input blurs before hint, navigation, or overlay', () => {
    const nav = makeNav({ selection: { kind: 'attention' } });
    expect(
      resolveEscapeLadder({
        textFieldFocused: true,
        hasVisibleHint: true,
        isOverlay: true,
        nav,
      }),
    ).toEqual({ kind: 'blur-input' });
  });

  test('rung 2: visible focus hint dismisses before navigation or overlay', () => {
    const nav = makeNav({ selection: { kind: 'attention' } });
    expect(
      resolveEscapeLadder({
        textFieldFocused: false,
        hasVisibleHint: true,
        isOverlay: true,
        nav,
      }),
    ).toEqual({ kind: 'dismiss-hint' });
  });

  test('with a moon chosen, Escape closes the column, clears the moon, then hides the key mark', () => {
    const nav = makeNav({
      selection: { kind: 'attention' },
      camera: {
        tab: 'universe',
        scale: 'planet',
        machineId: 'host',
        systemId: 's',
        bodyId: 'root',
      },
      inspectedMoon: { id: 'm', label: 'Finch', machineId: 'host' },
    });
    const onEscape = (state: typeof nav) =>
      resolveEscapeLadder({
        nav: state,
        textFieldFocused: false,
        hasVisibleHint: true,
        isOverlay: true,
      });
    const column = onEscape(nav);
    if (column.kind !== 'nav-escape') throw new Error('Expected Escape to close the column');
    expect(column.nextState.selection.kind).toBe('none');
    expect(column.nextState.inspectedMoon).toBe(nav.inspectedMoon);
    const moon = onEscape(column.nextState);
    if (moon.kind !== 'nav-escape') throw new Error('Expected Escape to clear the moon');
    expect(moon.nextState.inspectedMoon).toBeUndefined();
    expect(onEscape(moon.nextState).kind).toBe('dismiss-hint');
  });

  test('rung 3: navigation escape closes replay, inspector, or focused phase before overlay close', () => {
    const nav = makeNav({ selection: { kind: 'attention' } });
    const step = resolveEscapeLadder({
      textFieldFocused: false,
      hasVisibleHint: false,
      isOverlay: true,
      nav,
    });
    expect(step.kind).toBe('nav-escape');
    if (step.kind === 'nav-escape') {
      expect(step.nextState.selection).toEqual({ kind: 'none' });
    }
  });

  test('rung 4: temporary overlay closes when no higher rung applies', () => {
    const nav = makeNav();
    expect(
      resolveEscapeLadder({
        textFieldFocused: false,
        hasVisibleHint: false,
        isOverlay: true,
        nav,
      }),
    ).toEqual({ kind: 'close-overlay' });
  });

  test('rung 5: docked view at top level with nothing open is a no-op', () => {
    const nav = makeNav();
    expect(
      resolveEscapeLadder({
        textFieldFocused: false,
        hasVisibleHint: false,
        isOverlay: false,
        nav,
      }),
    ).toEqual({ kind: 'none' });
  });
});

describe('reducer auto-entry when no stop is active', () => {
  const TABS_AND_ROSTER_PATH: FocusPath = {
    scope: 'shell',
    wrapAtEnds: false,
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
        id: 'canvas:agents-roster',
        orientation: 'vertical',
        pageSize: 2,
        members: [
          { id: 'a1', target: { kind: 'body', bodyId: 'a1' }, hint: 'A1', scrollIndex: 0 },
          { id: 'a2', target: { kind: 'body', bodyId: 'a2' }, hint: 'A2', scrollIndex: 1 },
          { id: 'a3', target: { kind: 'body', bodyId: 'a3' }, hint: 'A3', scrollIndex: 2 },
        ],
      },
    ],
  };

  test('arrow, Home, End, Page, and Tab auto-enter keyboard focus from an inactive docked state', () => {
    const initial = createInitialFocusState({ isOverlay: false, initialTab: 'universe' });
    expect(initial.activeStopId).toBeNull();

    // Arrow right from activeTab 'universe' enters on nav-universe then moves right to nav-factories
    const arrowRes = reduceFocus(
      initial,
      { type: 'arrow', direction: 'right', defaultTab: 'universe' },
      TABS_AND_ROSTER_PATH,
    );
    expect(arrowRes.state.visible).toBe(true);
    expect(arrowRes.state.activeStopId).toBe('shell:tabs');
    expect(arrowRes.state.activeMemberId).toBe('nav-factories');

    // Home from activeTab 'events' enters shell:tabs and jumps to first member nav-universe
    const homeRes = reduceFocus(
      initial,
      { type: 'home', defaultTab: 'events' },
      TABS_AND_ROSTER_PATH,
    );
    expect(homeRes.state.visible).toBe(true);
    expect(homeRes.state.activeMemberId).toBe('nav-universe');

    // End from activeTab 'universe' enters shell:tabs and jumps to last member nav-events
    const endRes = reduceFocus(
      initial,
      { type: 'end', defaultTab: 'universe' },
      TABS_AND_ROSTER_PATH,
    );
    expect(endRes.state.visible).toBe(true);
    expect(endRes.state.activeMemberId).toBe('nav-events');

    // Page down enters shell:tabs and pages to nav-events
    const pageRes = reduceFocus(
      initial,
      { type: 'page', direction: 'down', defaultTab: 'universe' },
      TABS_AND_ROSTER_PATH,
    );
    expect(pageRes.state.visible).toBe(true);
    expect(pageRes.state.activeMemberId).toBe('nav-events');

    // Tab-next / Tab-prev with defaultTab enter on the active view tab
    const tabNextRes = reduceFocus(
      initial,
      { type: 'tab-next', defaultTab: 'agents' },
      TABS_AND_ROSTER_PATH,
    );
    expect(tabNextRes.state.visible).toBe(true);
    expect(tabNextRes.state.activeStopId).toBe('shell:tabs');
    expect(tabNextRes.state.activeMemberId).toBe('nav-agents');

    // When shell:tabs is absent, arrow enters the first stop and steps while emitting reveal
    const rosterOnlyPath: FocusPath = {
      scope: 'shell',
      wrapAtEnds: false,
      stops: TABS_AND_ROSTER_PATH.stops.slice(1),
    };
    const rosterArrow = reduceFocus(initial, { type: 'arrow', direction: 'down' }, rosterOnlyPath);
    expect(rosterArrow.state.activeStopId).toBe('canvas:agents-roster');
    expect(rosterArrow.state.activeMemberId).toBe('a2');
    expect(rosterArrow.effect).toEqual({
      kind: 'reveal',
      stopId: 'canvas:agents-roster',
      scrollIndex: 1,
    });

    // Activate never auto-enters when no stop is active
    const actRes = reduceFocus(initial, { type: 'activate', isHeld: false }, TABS_AND_ROSTER_PATH);
    expect(actRes.state.activeStopId).toBeNull();
    expect(actRes.effect).toEqual({ kind: 'none' });
  });
});
