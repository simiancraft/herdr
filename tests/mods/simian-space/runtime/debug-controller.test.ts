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
    expect(initialText).toContain('Planet Renderer Debug');
    expect(initialText).toContain('1. SVG planet');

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

  test('runs Live sphere timer only while turning on Live sphere section and cancels cleanly when stopped, hidden, or closed', () => {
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

    // Entering Live sphere starts the default 30 fps timer (33 ms).
    controller.handleAction({ type: 'set-section', section: 'live-sphere' }, cx);
    expect(started).toEqual([33]);
    expect(activeTimers).toBe(1);

    // Changing FPS to 60 replaces timer with 17 ms (clamped >= 16 ms).
    controller.handleAction({ type: 'set-live-fps', fps: 60 }, cx);
    expect(started).toEqual([33, 17]);
    expect(activeTimers).toBe(1);

    // Pausing cancels timer completely (idle costs nothing).
    controller.handleAction({ type: 'toggle-live-play' }, cx);
    expect(activeTimers).toBe(0);

    // Resuming restarts timer; leaving Debug cancels it.
    controller.handleAction({ type: 'toggle-live-play' }, cx);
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
