import { describe, expect, test } from 'bun:test';
import { performance } from 'node:perf_hooks';
import type { SimianSpaceSnapshot } from '../../../../src/mods/simian-space/model/types.ts';
import { findById, installKitStandin, makeFakeContext } from '../kit-standin.ts';
import { subject } from '../model/factory/life-fixtures.ts';

await installKitStandin();

const { FactoryLife } = await import('../../../../src/mods/simian-space/runtime/factory-life.ts');
const { buildDemoSnapshot } = await import('../../../../src/mods/simian-space/model/demo.ts');
const { uiTokens } = await import('../../../../src/mods/simian-space/ui/tokens.ts');
const { SIMIAN_SPACE_SKIN } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const { collectNodeText } = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');
const { simianSpaceTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');

/** About 30,000 items: 1,500 pull requests and issues a day would not be a factory. */
const big = (id: string) => subject(id, 750, 20);

/** An age in the row, such as `40d`. */
const AGE = /\d+d"/;

function setup(records: ReturnType<typeof subject>[]) {
  const demo = buildDemoSnapshot(Date.now());
  const snapshot = {
    ...demo,
    mode: 'live' as const,
    factories: records.map((record, i) => ({
      ...demo.factories[i],
      id: record.id,
      name: record.name,
    })) as typeof demo.factories,
  };
  let reads = 0;
  const opened: string[] = [];
  const life = new FactoryLife({
    record: (id) => {
      reads += 1;
      return records.find((record) => record.id === id)?.state ?? { kind: 'not-started' };
    },
    repositories: (id) => records.find((record) => record.id === id)?.repositories ?? [],
    retry: () => {},
  });
  const render = (shown: SimianSpaceSnapshot = snapshot) =>
    life.render({
      t: uiTokens(),
      kit: { tokens: simianSpaceTokens(), skin: SIMIAN_SPACE_SKIN, reducedMotion: true },
      snapshot: shown,
      openedId: shown.factories[0]?.id ?? '',
      looks: new Map(),
      pictures: undefined,
      rowWidth: 1100,
      blockWidth: 1060,
      nowMs: Date.now(),
      openFactory: (id) => opened.push(id),
      openUrl: (url) => opened.push(url),
    });
  const count = () => {
    for (let turn = 0; turn < 100 && life.prepare(); turn += 1);
    for (
      let turn = 0;
      turn < 100 && !findById(render().blockZone as never, 'factory-life-score');
      turn += 1
    ) {
      life.prepare();
    }
  };
  return { life, render, count, opened, reads: () => reads };
}

describe('runtime/factory-life', () => {
  test('a render reads no record; counting happens beside it', () => {
    const view = setup([subject('a', 40, 1), subject('b', 20, 2)]);
    const before = view.render();
    expect(findById(before.blockZone as never, 'factory-life-waiting')).not.toBeNull();
    expect(view.reads()).toBe(0);
    view.count();
    expect(findById(view.render().blockZone as never, 'factory-life-score')).not.toBeNull();
    // Nothing changed: nothing new to draw.
    expect(view.life.prepare()).toBe(false);
  });

  test('two records of 30,000 items render within 16 ms', () => {
    const view = setup([big('a'), big('b')]);
    view.render();
    view.count();
    const times: number[] = [];
    for (let i = 0; i < 7; i += 1) {
      const t0 = performance.now();
      view.render();
      times.push(performance.now() - t0);
    }
    times.sort((x, y) => x - y);
    expect(times[3]).toBeLessThan(16);
  });

  test('folding leaves the row alone', () => {
    const view = setup([subject('a', 40, 1)]);
    const fold = findById(view.render().rowZone as never, 'factory-life-fold');
    fold?.onClick?.({ click_count: 1 }, makeFakeContext());
    expect(view.render().blockZone).toBeNull();
  });

  test('while folded, the row still learns the ages', () => {
    const view = setup([subject('a', 40, 1), subject('b', 20, 2)]);
    findById(view.render().rowZone as never, 'factory-life-fold')?.onClick?.(
      { click_count: 1 },
      makeFakeContext(),
    );
    for (let turn = 0; turn < 100 && view.life.prepare(); turn += 1);
    const { rowZone, blockZone } = view.render();
    expect(blockZone).toBeNull();
    expect(JSON.stringify(collectNodeText(rowZone as never))).toMatch(AGE);
  });

  test('what was counted for some factories is not shown for others', () => {
    const records = [subject('a', 40, 1), subject('b', 20, 2)];
    const view = setup(records);
    view.render();
    view.count();
    const demo = buildDemoSnapshot(Date.now());
    const two = { ...demo, factories: demo.factories.slice(0, 2) as typeof demo.factories };
    const zones = view.render(two);
    const text = JSON.stringify(collectNodeText(zones.rowZone as never));
    expect(text).toContain(two.factories[0]?.name ?? '-');
    expect(text).not.toMatch(AGE);
    expect(findById(zones.blockZone as never, 'factory-life-waiting')).not.toBeNull();
  });
});
