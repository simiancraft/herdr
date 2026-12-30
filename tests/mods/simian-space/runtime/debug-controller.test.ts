import { afterEach, describe, expect, test } from 'bun:test';
import {
  collectText,
  herdrMock,
  importMod,
  installKitStandin,
  makeFakeContext,
  type RecordedNode,
  resetHerdrMock,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { DebugController } = await importMod<{
  DebugController: new () => {
    ensureReady: (cx: unknown) => void;
    syncVisibility: (isDebugTab: boolean, reducedMotion: boolean, cx: unknown) => void;
    close: () => void;
    triggerRegen: (cx: unknown) => void;
    handleAction: (action: Record<string, unknown>, cx: unknown) => void;
    renderCanvas: (t: Record<string, string>, reducedMotion: boolean) => RecordedNode;
  };
}>('runtime/debug-controller.ts');

afterEach(() => {
  resetHerdrMock();
});

describe('DebugController', () => {
  test('updates state on handleAction, toggles fps_monitor zone via showFps, and respects checking mode', () => {
    const controller = new DebugController();
    let notified = 0;
    const cx = {
      ...makeFakeContext(),
      notify: () => {
        notified += 1;
      },
    };
    const t = uiTokens();

    // Under checking mode, ensureReady does not spawn background regeneration
    herdrMock.checking = () => true;
    controller.ensureReady(cx);
    const initialTree = controller.renderCanvas(t, false);
    const initialText = collectText(initialTree).join(' ');
    expect(initialText).toContain('Body Renderer Debug');

    // Non-regen action updates live state and notifies
    controller.handleAction({ type: 'set-section', section: 'stress' }, cx);
    expect(notified).toBe(1);
    const stressTree = controller.renderCanvas(t, false);
    // Switching to stress section enables showFps -> mounts fps_monitor()
    const hasFps = (node: RecordedNode): boolean =>
      node.kind === 'fps_monitor' || node.childNodes.some(hasFps);
    expect(hasFps(stressTree)).toBe(true);

    // Toggling FPS off removes fps_monitor()
    controller.handleAction({ type: 'toggle-fps' }, cx);
    const noFpsTree = controller.renderCanvas(t, true);
    expect(hasFps(noFpsTree)).toBe(false);
  });

  test('starts Onion playback timer only while turning on Onion section and cancels cleanly when stopped, hidden, or closed', () => {
    const controller = new DebugController();
    const started: number[] = [];
    let activeTimers = 0;
    let cancelledTimers = 0;
    const cx = {
      ...makeFakeContext(),
      spawn: () => {},
      timer: {
        every: (ms: number) => {
          started.push(ms);
          activeTimers += 1;
          return {
            cancel: () => {
              activeTimers -= 1;
              cancelledTimers += 1;
            },
          };
        },
      },
    };

    herdrMock.checking = () => false;

    // Entering Onion starts the 4 Hz timer (250 ms).
    controller.handleAction({ type: 'set-section', section: 'onion' }, cx);
    expect(started).toEqual([250]);
    expect(activeTimers).toBe(1);

    // Changing tick rate to 8 Hz replaces timer with 125 ms.
    controller.handleAction({ type: 'set-onion-rate', tickRateHz: 8 }, cx);
    expect(started).toEqual([250, 125]);
    expect(activeTimers).toBe(1);

    // Setting motion to 'stopped' cancels timer completely (idle costs nothing).
    controller.handleAction({ type: 'set-onion-motion', mode: 'stopped' }, cx);
    expect(activeTimers).toBe(0);

    // Switching back to 'moons-only' restarts timer; leaving Debug cancels it.
    controller.handleAction({ type: 'set-onion-motion', mode: 'moons-only' }, cx);
    expect(activeTimers).toBe(1);
    controller.syncVisibility(false, false, cx);
    expect(activeTimers).toBe(0);

    // Returning with reducedMotion keeps timer off; returning normally starts it; close cancels it.
    controller.syncVisibility(true, true, cx);
    expect(activeTimers).toBe(0);
    controller.syncVisibility(true, false, cx);
    expect(activeTimers).toBe(1);
    controller.close();
    expect(activeTimers).toBe(0);
    expect(cancelledTimers).toBe(started.length);
  });
});
