import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../src/mods/simian-space/model/demo.ts';
import type { NavAction, NavState } from '../../../../src/mods/simian-space/model/nav/state.ts';
import { createInitialNavState } from '../../../../src/mods/simian-space/model/nav/state.ts';
import { indexSnapshot } from '../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import {
  focusMock,
  importMod,
  installKitStandin,
  makeFakeContext,
  makeFakeInputState,
  resetHerdrMock,
} from '../kit-standin.ts';

await installKitStandin();

const { FocusController } = await importMod<{
  FocusController: new (
    deps: Record<string, unknown>,
  ) => {
    init: (cx: unknown, options: { isOverlay: boolean; initialTab: string }) => void;
    close: () => void;
    getRootHandle: () => unknown;
    focusRoot: () => void;
    takeKeysFromPress: () => void;
    recoverKeys: (by: 'press' | 'keyboard') => void;
    onInputFocus: (kind: 'lane-search' | 'board-url') => void;
    onInputBlur: (kind: 'lane-search' | 'board-url') => void;
    onPointerDown: () => boolean;
    focusedMemberId: () => string | null;
    buildPath: () => unknown;
    syncOwnership: (cx: unknown) => boolean;
    syncForRender: (focusPath: unknown, defaultTab: string) => void;
    handleTabAction: (direction: 'next' | 'prev', cx: unknown) => void;
    handleEscapeAction: (cx: unknown) => void;
    handleKeyDown: (event: { key: string; is_held?: boolean }, cx: unknown) => void;
    handleKeyUp: (event: { key: string }) => void;
  };
}>('runtime/focus-controller.ts');

const NOW = 1_760_000_000_000;

beforeEach(() => {
  resetHerdrMock();
});

afterEach(() => {
  resetHerdrMock();
});

describe('FocusController', () => {
  function makeController(
    overrides: {
      overlay?: string | null;
      notice?: string | null;
      onEnterChosen?: () => boolean;
    } = {},
  ) {
    const demoSnap = buildDemoSnapshot(NOW);
    const demoIdx = indexSnapshot(demoSnap);
    let nav: NavState = createInitialNavState({
      demo: true,
      initialTab: 'universe',
      initialScale: null,
    });
    let notice: string | null = overrides.notice ?? null;
    const dispatched: NavAction[] = [];
    let resetClicks = 0;
    const laneSearch = makeFakeInputState();
    const boardUrl = makeFakeInputState();

    const controller = new FocusController({
      getNav: () => nav,
      setNav: (next: NavState) => {
        nav = next;
      },
      getOverlayId: () => overrides.overlay ?? null,
      getViewport: () => ({ width: 1600, height: 960 }),
      getActionNotice: () => notice,
      clearActionNotice: () => {
        notice = null;
      },
      currentData: () => ({ snapshot: demoSnap, index: demoIdx }),
      getInputs: () => ({ laneSearch, boardUrl }),
      getAgentsScrollHandle: () => null,
      dispatch: (action: NavAction) => {
        dispatched.push(action);
        if (action.type === 'toggle-reduced-motion') {
          nav = { ...nav, reducedMotion: !nav.reducedMotion };
        }
      },
      onResetClickSuppression: () => {
        resetClicks += 1;
      },
      onEnterChosen: overrides.onEnterChosen,
    });

    return {
      controller,
      dispatched,
      laneSearch,
      getResetClicks: () => resetClicks,
      getNotice: () => notice,
    };
  }

  test('init installs scoped key bindings once and focuses root when mounted as overlay', () => {
    const { controller } = makeController({ overlay: 'ov-1' });
    const cx = makeFakeContext();
    focusMock.focused = false;
    controller.init(cx, { isOverlay: true, initialTab: 'universe' });
    expect(focusMock.focused).toBe(true);
    controller.close();
  });

  test('tracks root focus gain/loss, hides mark on pointer down, and gates held activation keys until key-up', () => {
    const { controller, dispatched, getResetClicks } = makeController();
    let notified = 0;
    const cx = {
      ...makeFakeContext(),
      notify: () => {
        notified += 1;
      },
    };

    focusMock.focused = false;
    controller.init(cx, { isOverlay: false, initialTab: 'universe' });
    expect(controller.getRootHandle()).not.toBeNull();
    expect(controller.focusedMemberId()).toBeNull();

    // Native Tab gain detected by syncOwnership enters keyboard mode
    focusMock.focused = true;
    expect(controller.syncOwnership(cx)).toBe(true);
    expect(controller.focusedMemberId()).toBe('nav-universe');
    expect(notified).toBeGreaterThan(0);

    // Tabbing cycles forward; holding Space triggers activation once until key-up
    controller.handleTabAction('next', cx);
    expect(getResetClicks()).toBe(1);
    controller.handleKeyDown({ key: 'm', is_held: false }, cx);
    expect(dispatched.filter((a) => a.type === 'toggle-reduced-motion')).toHaveLength(1);

    // Move to motion toggle or activate current stop with repeated Space key-downs (is_held: false)
    const countBefore = dispatched.length;
    controller.handleKeyDown({ key: 'space', is_held: false }, cx);
    controller.handleKeyDown({ key: 'space', is_held: false }, cx);
    controller.handleKeyDown({ key: 'space', is_held: false }, cx);
    const afterHeld = dispatched.length - countBefore;
    expect(afterHeld).toBeLessThanOrEqual(1);

    // Releasing Space re-arms activation
    controller.handleKeyUp({ key: 'space' });
    controller.handleKeyDown({ key: 'space', is_held: false }, cx);
    expect(dispatched.length - countBefore).toBe(afterHeld * 2);

    // Pointer down hides the visible mark
    expect(controller.onPointerDown()).toBe(true);
    expect(controller.focusedMemberId()).toBeNull();

    // Focus loss keeps mark hidden and resets cleanly
    focusMock.focused = false;
    controller.syncOwnership(cx);
    expect(controller.focusedMemberId()).toBeNull();

    controller.close();
    expect(controller.getRootHandle()).toBeNull();
  });

  test('Enter opens what is chosen on the map once per press, only from the map itself', () => {
    let entered = 0;
    let chosen = true;
    const { controller, dispatched } = makeController({
      onEnterChosen: () => {
        if (chosen) entered += 1;
        return chosen;
      },
    });
    const cx = makeFakeContext();
    focusMock.focused = true;
    controller.init(cx, { isOverlay: false, initialTab: 'universe' });
    const press = (key: string) => {
      controller.handleKeyDown({ key, is_held: false }, cx);
      controller.handleKeyDown({ key, is_held: true }, cx);
      controller.handleKeyUp({ key });
    };
    controller.onPointerDown();
    press('enter');
    press('enter');
    expect(entered).toBe(2);
    expect(dispatched).toEqual([]);
    // Space, a visible mark, a text field, and a terminal keep the key.
    press('space');
    controller.handleTabAction('next', cx);
    press('enter');
    controller.onPointerDown();
    controller.onInputFocus('lane-search');
    press('enter');
    controller.onInputBlur('lane-search');
    focusMock.focused = false;
    press('enter');
    expect(entered).toBe(2);
    focusMock.focused = true;
    chosen = false;
    controller.onPointerDown();
    press('enter');
    expect(entered).toBe(2);
    controller.close();
  });

  test('Escape blurs focused text input and refocuses root handle', () => {
    const { controller, laneSearch } = makeController();
    const cx = makeFakeContext();
    focusMock.focused = true;
    controller.init(cx, { isOverlay: false, initialTab: 'universe' });

    controller.onInputFocus('lane-search');
    focusMock.focused = false;
    controller.handleEscapeAction(cx);
    expect(laneSearch.blurCalls).toBe(1);
    expect(focusMock.focused).toBe(true);

    controller.onInputBlur('lane-search');
    controller.close();
  });

  test('syncForRender reconciles root focus gain, pointer suppression, and focus loss', () => {
    const { controller } = makeController();
    const cx = makeFakeContext();
    focusMock.focused = false;
    controller.init(cx, { isOverlay: false, initialTab: 'universe' });

    // Keyboard root focus gain shows focus mark during render sync
    focusMock.focused = true;
    controller.syncForRender(controller.buildPath(), 'universe');
    expect(controller.focusedMemberId()).toBe('nav-universe');

    // Focus loss hides focus mark during render sync
    focusMock.focused = false;
    controller.syncForRender(controller.buildPath(), 'universe');
    expect(controller.focusedMemberId()).toBeNull();

    // Pointer-initiated focus gain keeps focus mark hidden
    controller.onPointerDown();
    focusMock.focused = true;
    controller.syncForRender(controller.buildPath(), 'universe');
    expect(controller.focusedMemberId()).toBeNull();

    // A pressed part took the keyboard, and the screen takes it back without a mark
    focusMock.focused = false;
    controller.syncForRender(controller.buildPath(), 'universe');
    controller.takeKeysFromPress();
    expect(focusMock.focused).toBe(true);
    controller.syncForRender(controller.buildPath(), 'universe');
    expect(controller.focusedMemberId()).toBeNull();

    controller.close();
  });

  for (const [by, mark] of [
    ['press', null],
    ['keyboard', 'nav-universe'],
  ] as const)
    test(`a part that went away gives the keys back as they came, by ${by}`, () => {
      const { controller } = makeController();
      controller.init(makeFakeContext(), { isOverlay: false, initialTab: 'universe' });
      focusMock.focused = false;
      controller.syncForRender(controller.buildPath(), 'universe');
      controller.recoverKeys(by);
      expect(focusMock.focused).toBe(true);
      controller.syncForRender(controller.buildPath(), 'universe');
      expect(controller.focusedMemberId()).toBe(mark);
      controller.close();
    });
});
