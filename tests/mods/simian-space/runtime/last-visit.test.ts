import { describe, expect, test } from 'bun:test';
import type { VisitRecord } from '../../../../src/mods/simian-space/model/activity/last-visit.ts';
import { importMod, installKitStandin, makeFakeContext } from '../kit-standin.ts';
import { taskTracker } from '../settle.ts';

await installKitStandin();
const { LastVisit } =
  await importMod<typeof import('../../../../src/mods/simian-space/runtime/last-visit.ts')>(
    'runtime/last-visit.ts',
  );
type Spawner = Parameters<InstanceType<typeof LastVisit>['observe']>[2];

const now = Date.parse('2026-06-16T09:00:00Z');
const MINUTE = 60_000;

function harness(stored: VisitRecord | null, checking = false) {
  const { track, settled } = taskTracker();
  const saved: VisitRecord[] = [];
  const base = makeFakeContext();
  const cx = {
    ...base,
    spawn: (run: (task: unknown) => Promise<void>) => {
      track(run(cx));
      return { cancel: () => {} };
    },
  };
  const visit = new LastVisit({
    load: async () => saved.at(-1) ?? stored,
    save: async (record) => saved.push(record),
    checking: () => checking,
  });
  return {
    visit,
    saved,
    settled,
    look: (visible: boolean, atMs: number) =>
      visit.observe(visible, atMs, cx as unknown as Spawner),
    close: () => visit.close(cx as unknown as Spawner),
  };
}

describe('runtime/last-visit', () => {
  test('nothing is known until the stored visit was read', async () => {
    const h = harness({ seenAtMs: now - 600 * MINUTE, beforeMs: null });
    h.look(true, now);
    expect(h.visit.known).toBe(false);
    await h.settled();
    expect(h.visit.known).toBe(true);
    expect(h.visit.beforeMs).toBe(now - 600 * MINUTE);
  });

  test('a first visit is known and has none before it', async () => {
    const h = harness(null);
    h.look(true, now);
    await h.settled();
    expect(h.visit.known).toBe(true);
    expect(h.visit.beforeMs).toBeNull();
  });

  test('a visible window writes at most once a minute, and once when it is hidden', async () => {
    const h = harness(null);
    h.look(true, now);
    await h.settled();
    expect(h.saved.length).toBe(1);
    for (let at = now; at < now + 5 * MINUTE; at += 500) h.look(true, at);
    await h.settled();
    expect(h.saved.length).toBe(1 + 4);
    h.look(false, now + 5 * MINUTE);
    h.look(false, now + 6 * MINUTE);
    await h.settled();
    expect(h.saved.length).toBe(1 + 4 + 1);
    expect(h.saved.at(-1)?.seenAtMs).toBeGreaterThan(now + 5 * MINUTE - 6_000);
  });

  test('coming back after a while shows since when the user was away', async () => {
    const h = harness(null);
    h.look(true, now);
    await h.settled();
    h.look(false, now);
    h.look(true, now + 30 * MINUTE);
    await h.settled();
    expect(h.visit.beforeMs).toBe(now);
  });

  test('closing writes what a visible window saw; a check writes nothing', async () => {
    const h = harness(null);
    h.look(true, now);
    await h.settled();
    h.look(true, now + 20_000);
    h.close();
    h.close();
    await h.settled();
    expect(h.saved.map((record) => record.seenAtMs)).toEqual([now, now + 20_000]);
    const checked = harness(null, true);
    checked.look(true, now);
    checked.close();
    await checked.settled();
    expect(checked.saved).toEqual([]);
    expect(checked.visit.known).toBe(false);
  });
});
