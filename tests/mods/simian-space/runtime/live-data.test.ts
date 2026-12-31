import { beforeEach, describe, expect, test } from 'bun:test';
import { createInitialNavState } from '../../../../src/mods/simian-space/model/nav/state.ts';
import {
  herdrMock,
  importMod,
  installKitStandin,
  makeFakeContext,
  resetHerdrMock,
} from '../kit-standin.ts';

await installKitStandin();

const { LiveData } =
  await importMod<typeof import('../../../../src/mods/simian-space/runtime/live-data.ts')>(
    'runtime/live-data.ts',
  );

describe('LiveData coordinator', () => {
  beforeEach(() => {
    resetHerdrMock();
  });

  test('answers for an agent whose past a view names, from the session records switch', () => {
    const live = new LiveData({ isDemoMode: () => false, onSyncBoardUrl: () => {} });
    live.wantTrails(['t1']);
    expect(live.agentTrail('t1')).toEqual({ kind: 'waiting' });
    live.setUsageEnabled(false);
    expect(live.agentTrail('t1')).toEqual({ kind: 'off' });
    live.setUsageEnabled(true);
    expect(live.agentTrail('t1')).toEqual({ kind: 'waiting' });
  });

  test('coordinates start, current, tick, watch, leaveDemo, and close through one surface', () => {
    const syncedUrls: Array<{ url: string; submitted: boolean | undefined }> = [];
    let demoMode = false;
    const live = new LiveData({
      isDemoMode: () => demoMode,
      onSyncBoardUrl: (url, submitted) => syncedUrls.push({ url, submitted }),
    });

    const nav = createInitialNavState({
      demo: false,
      initialTab: null,
      initialSettingsSection: null,
      initialScale: null,
    });

    let notifyCount = 0;
    const cx = {
      ...makeFakeContext(),
      notify: () => {
        notifyCount += 1;
      },
    };

    live.start(nav, cx as never);

    const liveData = live.current(false);
    expect(liveData.snapshot.mode).toBe('live');

    demoMode = true;
    const demoData = live.current(true);
    expect(demoData.snapshot.mode).toBe('demo');

    // Hidden window tick advances nowMs without notifying.
    herdrMock.window = () => ({ visible: false });
    const observed: number[] = [];
    live.tick(nav, cx as never, (nowMs) => observed.push(nowMs));
    expect(notifyCount).toBe(0);
    expect(observed).toEqual([]);

    // Visible window tick observes live input and notifies when no board auto-refresh runs.
    herdrMock.window = () => ({ visible: true });
    live.tick({ ...nav, demoMode: false }, cx as never, (nowMs) => observed.push(nowMs));
    expect(notifyCount).toBe(1);
    expect(observed.length).toBe(1);

    // Watch tick runs cleanly in both demo and live modes.
    live.watch({ ...nav, demoMode: true }, cx as never);
    live.watch({ ...nav, demoMode: false }, cx as never);

    // Leaving Demo triggers source refresh path cleanly.
    demoMode = false;
    live.leaveDemo(cx as never);

    // Close tears down all owned sources cleanly.
    live.close(cx as never);
    expect(live.issueReading).toBeNull();
    expect(syncedUrls).toEqual([]);
  });
});
