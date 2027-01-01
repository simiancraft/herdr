import { describe, expect, test } from 'bun:test';
import { makeFakeContext, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { div } = await import('gpui-kit');
const { createKitHost, formatPartAddress } = await import(
  '../../../../src/lib/simian-herdr-ui/adapter/host.ts'
);
const { renderAnchoredPopup, restoreTriggerFocus } = await import(
  '../../../../src/lib/simian-herdr-ui/adapter/popup-host.ts'
);
const { findNodeById, pressOutside, readLastCallArg } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

describe('adapter/popup-host', () => {
  test('mounts trigger inside Popup, omits content when closed, mounts content and outside-press listener when open, and restores focus', () => {
    const closedPopup = renderAnchoredPopup({
      id: 'pop-closed',
      trigger: div().id('pop-trigger').child('Open'),
      open: false,
      surface: div().id('pop-surface').child('Body'),
    });
    expect(findNodeById(closedPopup as never, 'pop-trigger')).not.toBeNull();
    expect(findNodeById(closedPopup as never, 'pop-surface')).toBeNull();

    let dismissed = 0;
    const openPopup = renderAnchoredPopup({
      id: 'pop-open',
      trigger: div().id('pop-trigger-2').child('Open'),
      open: true,
      anchor: 'bottom_right',
      surface: div().id('pop-surface-2').child('Body'),
      onOutsidePress: () => {
        dismissed += 1;
        return true;
      },
    });
    expect(readLastCallArg(openPopup as never, 'anchor')).toBe('bottom_right');
    const surfaceNode = findNodeById(openPopup as never, 'pop-surface-2');
    expect(surfaceNode).not.toBeNull();
    const outHandler =
      surfaceNode !== null ? readLastCallArg(surfaceNode, 'on_mouse_down_out') : null;
    expect(typeof outHandler).toBe('function');
    pressOutside(openPopup as never, makeFakeContext());
    expect(dismissed).toBe(1);

    const host = createKitHost();
    const addr = formatPartAddress('pop-open', 'trigger', '');
    restoreTriggerFocus(host, addr, makeFakeContext() as never);
    expect(host.focusedPartAddress()).toBe(addr);
    host.dispose();
  });

  test('a press on the trigger or on the surface is not outside, also right after one that was heard by only one of them', () => {
    let dismissed = 0;
    const popup = renderAnchoredPopup({
      id: 'pop-places',
      trigger: div().id('places-trigger'),
      open: true,
      surface: div().id('places-surface'),
      onOutsidePress: () => {
        dismissed += 1;
        return true;
      },
    });
    const hearsAt = (id: string, x: number): void => {
      const node = findNodeById(popup as never, id);
      const hear = node === null ? null : readLastCallArg(node, 'on_mouse_down_out');
      (hear as (ev: unknown, cx: unknown) => void)(
        { button: 'left', position: { x, y: 0 } },
        makeFakeContext(),
      );
    };
    hearsAt('places-surface', 10); // on the trigger
    hearsAt('places-surface', 10); // again, without a move
    hearsAt('places-trigger', 200); // on the surface
    hearsAt('places-surface', 11); // on the trigger
    expect(dismissed).toBe(0);
    hearsAt('places-trigger', 400); // beside both
    hearsAt('places-surface', 400);
    expect(dismissed).toBe(1);
  });
});
