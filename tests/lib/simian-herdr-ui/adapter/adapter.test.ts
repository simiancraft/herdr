import { describe, expect, test } from 'bun:test';
import type { Context } from 'gpui-kit';
import { KIT_ROLES } from '../../../../src/lib/simian-herdr-ui/roles.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { createKitHost, formatPartAddress } = await import(
  '../../../../src/lib/simian-herdr-ui/adapter/host.ts'
);
const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { KIT_ROLE_TO_GPUI_ROLE } = await import(
  '../../../../src/lib/simian-herdr-ui/adapter/render-part.ts'
);
const { renderButton } = await import(
  '../../../../src/lib/simian-herdr-ui/components/button/button.ts'
);

describe('adapter/host, meta, and renderPart', () => {
  test('KIT_ROLE_TO_GPUI_ROLE maps every declared KitRole exhaustively', () => {
    for (const role of KIT_ROLES) {
      expect(role in KIT_ROLE_TO_GPUI_ROLE).toBe(true);
    }
  });

  test('KitHost retains instances across renders, tracks FocusHandles, schedules via cx.sleep, and cleans up on dispose()', async () => {
    const host = createKitHost();
    let scheduledRan = false;
    let sleepCalledWith: number | null = null;
    let releasedCount = 0;

    const fakeCx = {
      ...makeFakeContext(),
      focus_handle: () => ({
        focus: () => {},
        is_focused: () => true,
        release: () => {
          releasedCount += 1;
          return true;
        },
      }),
      spawn: (fn: (asyncCx: unknown) => Promise<void>) => {
        const asyncCx = {
          notify: () => {},
          sleep: (ms?: number) => {
            sleepCalledWith = ms ?? 0;
            return Promise.resolve();
          },
        };
        fn(asyncCx).catch(() => {});
        return { cancel: () => {}, is_done: () => true };
      },
    } as unknown as Context;

    const addr = formatPartAddress('btn-a', 'root', '');
    host.focusPart(addr, fakeCx);
    expect(host.isPartFocused(addr)).toBe(true);
    expect(host.focusedPartAddress()).toBe(addr);
    expect(host.isTextFieldFocused()).toBe(false);
    host.ensureInputState(addr);
    expect(host.isTextFieldFocused()).toBe(true);

    host.schedule(fakeCx, 150, () => {
      scheduledRan = true;
    });
    await Promise.resolve();
    expect(sleepCalledWith as number | null).toBe(150);
    expect(scheduledRan).toBe(true);

    host.blurPart(addr);
    expect(host.focusedPartAddress()).toBeNull();

    host.dispose();
    expect(releasedCount).toBe(1);
    expect(host.instanceCount()).toBe(0);
  });

  test('renderPart attaches RenderedPartMeta and notifies on async pending action completion', async () => {
    let finishTask: (() => void) | null = null;
    const view = mountKit((ctx) =>
      renderButton(ctx, {
        id: 'async-btn',
        label: 'Run Job',
        onPress: () =>
          new Promise<void>((resolve) => {
            finishTask = resolve;
          }),
      }),
    );

    try {
      const initialMeta = getPartMeta(view.root());
      expect(initialMeta?.component).toBe('button');
      expect(initialMeta?.dataSlot).toBe('button');
      expect(initialMeta?.attrs['aria-busy']).toBeUndefined();

      view.click('async-btn');
      expect(getPartMeta(view.root())?.attrs['aria-busy']).toBe('true');

      (finishTask as (() => void) | null)?.();
      await Promise.resolve();
      await Promise.resolve();
      expect(getPartMeta(view.root())?.attrs['aria-busy']).toBeUndefined();
    } finally {
      view.dispose();
    }
  });
});
