import { beforeEach, describe, expect, test } from 'bun:test';
import type { Context, NativeElement } from 'gpui-kit';
import { buildActivity } from '../../../../src/mods/simian-space/model/activity/build.ts';
import { type NestedViewClass, nestedView } from '../../../nested-view.ts';
import { importMod, installKitStandin, makeFakeContext, scrollMock } from '../kit-standin.ts';
import { crowdInput } from '../model/activity/crowd.ts';
import { HOUR, localMs } from '../model/activity/fixtures.ts';
import { taskTracker } from '../settle.ts';
import { wholeWindow } from './whole-window-standin.ts';

await installKitStandin();
const { ActivityController } = await importMod<
  typeof import('../../../../src/mods/simian-space/runtime/activity-controller.ts')
>('runtime/activity-controller.ts');
const { renderActivity } = await importMod<
  typeof import('../../../../src/mods/simian-space/views/events/activity/screen.ts')
>('views/events/activity/screen.ts');
const { uiTokens } =
  await importMod<typeof import('../../../../src/mods/simian-space/ui/tokens.ts')>('ui/tokens.ts');
const { indexSnapshot } = await importMod<
  typeof import('../../../../src/mods/simian-space/model/select/snapshot-index.ts')
>('model/select/snapshot-index.ts');
const { buildDemoSnapshot } =
  await importMod<typeof import('../../../../src/mods/simian-space/model/demo.ts')>(
    'model/demo.ts',
  );

const now = localMs(2026, 6, 16, 19);
const view = buildActivity({
  ...crowdInput(now, 12),
  nowMs: now,
  range: '24h',
  lastVisitMs: now - 9 * HOUR,
});
const index = indexSnapshot(buildDemoSnapshot(now));
const CLEAR = 'activity-clear:root';
const LANE = `activity-lanes:lane:${view.agentLanes[0]?.key}`;

beforeEach(() => {
  scrollMock.offsetY = 0;
});

/** A controller in a window that is drawn when the test says so. */
function harness() {
  const { track, settled } = taskTracker();
  /** The part whose native handle has the focus; the app drops it with the part. */
  let native: object | null = null;
  let notified = 0;
  let views = 0;
  const rootFocused: string[] = [];
  const cx = {
    ...makeFakeContext(),
    notify: () => {
      notified += 1;
    },
    sleep: () => Promise.resolve(),
    spawn: (run: (task: unknown) => Promise<void>) => {
      track(run(cx));
      return { cancel: () => {} };
    },
    focus_handle: () => {
      const handle = {
        focus: () => {
          native = handle;
        },
        is_focused: () => native === handle,
        release: () => true,
      };
      return handle;
    },
    new: (kept: NestedViewClass<NativeElement>, props: unknown) => {
      views += 1;
      nestedView(kept, props).render();
      return { release: () => true };
    },
  };
  const controller = new ActivityController();
  controller.init(wholeWindow(cx), (by) => {
    rootFocused.push(by);
  });
  controller.state.screen = 'activity';
  const { host } = controller.renderContext(false, 1100);
  if (host === undefined) throw new Error('the controller has a host');
  const draw = (height = 100_000) => {
    host.beginTabOrderPass();
    renderActivity({
      t: uiTokens(),
      kit: controller.renderContext(false, 1100),
      state: controller.state,
      view: controller.state.viewToDraw(view),
      readFailure: undefined,
      saveFailure: undefined,
      areRecordsOn: true,
      index,
      selection: { kind: 'none' },
      worlds: undefined,
      pictures: controller.pictures,
      nowMs: now,
      width: 1100,
      otherWidth: 728,
      height,
      scroll: controller.scroll,
      scrollTop: controller.scrollTop,
      onScrollActivity: controller.onScrollActivity,
      actions: {
        refresh: controller.refresh,
        openSettings: () => {},
        openAgent: () => {},
        openFactory: () => {},
        openUrl: () => {},
        pageAction: () => ({ available: true, tooltip: 'Open' }),
      },
    });
  };
  return {
    controller,
    host,
    draw,
    settled,
    cx: cx as unknown as Context,
    notified: () => notified,
    views: () => views,
    rootFocused: () => rootFocused,
    focus: (address: string) => {
      host.focusPart(address, cx as unknown as Context);
      host.consumePendingFocusSync(cx as unknown as Context);
    },
    dropNativeFocus: () => {
      native = null;
    },
  };
}

describe('runtime/activity-controller', () => {
  test('a choice is shown once its lanes are prepared, and then for the other width too', async () => {
    const h = harness();
    h.draw();
    await h.settled();
    h.controller.state.toggleEvidence({ kind: 'finished-turns' });
    h.controller.refresh();
    expect(h.controller.state.content(view, []).evidence).toBeNull();
    const before = h.notified();
    await h.settled();
    expect(h.notified()).toBeGreaterThan(before);
    expect(h.controller.state.content(view, []).evidence).toEqual({ kind: 'finished-turns' });
    // Six agents and two factories, at two widths, as they were and with the evidence.
    expect(h.views()).toBeGreaterThanOrEqual(2 * 8);
    const made = h.views();
    h.draw();
    await h.settled();
    expect(h.views()).toBe(made);
  });

  test('Escape takes the evidence away, and is not ours when there is none', async () => {
    const h = harness();
    h.draw();
    h.controller.state.toggleEvidence({ kind: 'merged' });
    expect(h.controller.handleEscape(h.cx)).toBe(true);
    expect(h.controller.state.evidence).toBeNull();
    await h.settled();
    expect(h.controller.handleEscape(h.cx)).toBe(false);
  });

  test('the page is drawn again only after it moved a good way', () => {
    const h = harness();
    h.draw();
    scrollMock.offsetY = 100;
    h.controller.syncScroll(h.cx);
    expect([h.controller.scrollTop, h.notified()]).toEqual([0, 0]);
    scrollMock.offsetY = 130;
    h.controller.syncScroll(h.cx);
    expect([h.controller.scrollTop, h.notified()]).toEqual([130, 1]);
  });

  for (const isDropped of [false, true]) {
    const how = isDropped ? 'after the app dropped its focus' : 'while it still has the focus';
    test(`a pressed lane that scrolls away hands the keys to Clear, ${how}`, () => {
      const h = harness();
      h.draw();
      expect(h.host.activeTabStopAddresses()).toContain(LANE);
      h.focus(LANE);
      h.controller.syncScroll(h.cx);
      h.controller.state.toggleEvidence({ kind: 'finished-turns' });
      h.controller.scrollTop = 1_000;
      h.draw();
      scrollMock.offsetY = 1_000;
      if (isDropped) h.dropNativeFocus();
      expect(h.host.activeTabStopAddresses()).not.toContain(LANE);
      h.controller.syncScroll(h.cx);
      expect(h.host.isPartFocused(CLEAR)).toBe(false);
      h.draw();
      h.controller.syncScroll(h.cx);
      expect(h.host.isPartFocused(CLEAR)).toBe(true);
      expect(h.rootFocused()).toEqual([]);
    });

    test(`without evidence a lane that scrolls away gives the keys to the window, ${how}`, () => {
      const h = harness();
      h.draw();
      h.focus(LANE);
      h.controller.syncScroll(h.cx);
      h.controller.scrollTop = 1_000;
      scrollMock.offsetY = 1_000;
      h.draw();
      if (isDropped) h.dropNativeFocus();
      h.controller.syncScroll(h.cx);
      expect(h.rootFocused()).toEqual([]);
      h.draw();
      h.controller.syncScroll(h.cx);
      expect(h.rootFocused()).toEqual(['press']);
      expect(h.controller.hasFocus()).toBe(false);
    });
  }

  test('a lane that Tab reached says so when it scrolls away', () => {
    const h = harness();
    h.draw();
    h.controller.focusBoundary('first', h.cx);
    for (let step = 0; step < 60 && !h.host.isPartFocused(LANE); step += 1)
      h.controller.moveFocus('next', h.cx);
    expect(h.host.isPartFocused(LANE)).toBe(true);
    h.controller.syncScroll(h.cx);
    h.controller.scrollTop = 1_000;
    scrollMock.offsetY = 1_000;
    for (let i = 0; i < 2; i += 1) {
      h.draw();
      h.controller.syncScroll(h.cx);
    }
    expect(h.rootFocused()).toEqual(['keyboard']);
  });

  test('a drawn part that the user leaves takes no keys back', () => {
    const h = harness();
    h.draw();
    h.focus(LANE);
    h.controller.syncScroll(h.cx);
    h.dropNativeFocus();
    h.controller.syncScroll(h.cx);
    h.controller.scrollTop = 1_000;
    scrollMock.offsetY = 1_000;
    for (let i = 0; i < 3; i += 1) {
      h.draw();
      h.controller.syncScroll(h.cx);
    }
    expect(h.rootFocused()).toEqual([]);
  });

  test('leaving Events shows the newest choice at once on coming back', () => {
    const h = harness();
    h.draw();
    h.controller.state.toggleEvidence({ kind: 'merged' });
    h.controller.state.hold(h.cx);
    h.controller.clearFocus();
    expect(h.controller.state.content(view, []).evidence).toEqual({ kind: 'merged' });
    h.controller.close();
    expect(h.controller.scroll).toBeNull();
  });
});
