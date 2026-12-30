import { describe, expect, test } from 'bun:test';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  measureRender,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

interface ChainableNode extends RecordedNode {
  id(name: string): ChainableNode;
  child(c: unknown): ChainableNode;
}

const { div } = (await import('gpui-kit' as string)) as { div: () => ChainableNode };
const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { dialog } = await importMod<{
  dialog: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/dialog.ts');

describe('ui/dialog primitive', () => {
  test('renders veil, centered square plate, balanced title strip, close button, and body slot', () => {
    const t = uiTokens();
    let closed = 0;
    const { result } = measureRender(() =>
      dialog(t, {
        id: 'test-dialog',
        title: 'Sample Dialog',
        closeId: 'test-dialog-close',
        closeIcon: 'mods/simian-space/close.svg',
        closeLabel: 'Close sample',
        closeFocused: false,
        width: 360,
        maxBodyHeight: 240,
        bodyZone: div().id('sample-body').child('Body copy'),
        onClose: () => {
          closed += 1;
        },
      }),
    );

    expect(result.idName).toBe('test-dialog-backdrop');
    expect(result.isAbsolute).toBe(true);
    expect(lastCallArg(result, 'bg')).toBe(t.dialogVeil);

    const plate = findById(result, 'test-dialog') as RecordedNode;
    expect(plate).not.toBeNull();
    expect(lastCallArg(plate, 'w')).toBe(360);
    expect(lastCallArg(plate, 'bg')).toBe(t.dialogPlate);
    expect(lastCallArg(plate, 'role')).toBe('dialog');
    expect(collectText(plate)).toEqual(['Sample Dialog', 'Body copy']);

    const closeBtn = findById(plate, 'test-dialog-close') as RecordedNode;
    expect(closeBtn).not.toBeNull();
    expect(lastCallArg(closeBtn, 'w')).toBe(32);
    expect(lastCallArg(closeBtn, 'h')).toBe(32);
    expect(closeBtn.tooltipText).toBe('Close sample');
    expect(findById(closeBtn, 'keyboard-focus-mark')).toBeNull();

    // Clicking inside the plate does not dismiss; clicking backdrop or close button does
    let stopped = false;
    plate.onClick?.(
      {},
      {
        stop_propagation: () => {
          stopped = true;
        },
      },
    );
    expect(stopped).toBe(true);
    expect(closed).toBe(0);

    stopped = false;
    closeBtn.onClick?.(
      {},
      {
        stop_propagation: () => {
          stopped = true;
        },
      },
    );
    expect(stopped).toBe(true);
    expect(closed).toBe(1);

    stopped = false;
    result.onClick?.(
      {},
      {
        stop_propagation: () => {
          stopped = true;
        },
      },
    );
    expect(stopped).toBe(true);
    expect(closed).toBe(2);

    // Backdrop and plate contain scroll wheel and mouse down events
    expect(result.scrollWheel).not.toBeNull();
    expect(plate.scrollWheel).not.toBeNull();
    expect(result.mouseDown.has('left')).toBe(true);
    expect(plate.mouseDown.has('left')).toBe(true);
  });

  test('attaches keyboard focus mark to the close button when closeFocused is true', () => {
    const t = uiTokens();
    const unfocused = measureRender(() =>
      dialog(t, {
        id: 'd-focus',
        title: 'Title',
        closeId: 'd-close',
        closeIcon: 'mods/simian-space/close.svg',
        closeLabel: 'Close',
        closeFocused: false,
        width: 320,
        bodyZone: div().child('Content'),
        onClose: () => {},
      }),
    );
    const focused = measureRender(() =>
      dialog(t, {
        id: 'd-focus',
        title: 'Title',
        closeId: 'd-close',
        closeIcon: 'mods/simian-space/close.svg',
        closeLabel: 'Close',
        closeFocused: true,
        width: 320,
        bodyZone: div().child('Content'),
        onClose: () => {},
      }),
    );

    const closeBtn = findById(focused.result, 'd-close') as RecordedNode;
    expect(findById(closeBtn, 'keyboard-focus-mark')).not.toBeNull();
    expect(closeBtn.calls.some((c) => c.method === 'aria_active_descendant')).toBe(true);
    expect(focused.elements).toBeGreaterThan(unfocused.elements);
  });
});
