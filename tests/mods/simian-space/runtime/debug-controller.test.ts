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
});
