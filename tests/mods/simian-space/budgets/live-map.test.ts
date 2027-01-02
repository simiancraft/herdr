/**
 * Ceilings for the map as Live draws it in a narrow window, with the whole mod around it: the
 * bars, the small map, and a question are part of the count.
 */

import { afterAll, beforeAll, expect, setSystemTime, test } from 'bun:test';
import { indexSnapshot } from '../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { ScanMode } from '../../../../src/mods/simian-space/model/types.ts';
import { findNodes } from '../../../drawn-tree.ts';
import { type NestedViewClass, nestedView } from '../../../nested-view.ts';
import {
  collectText,
  createNode,
  findById,
  herdrMock,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  measureRender,
  type RecordedNode,
} from '../kit-standin.ts';
import { LIVE_NOW_MS, liveContextFleet } from './harness.ts';

await installKitStandin();
const { default: SimianSpace } = await importMod<{
  default: new () => {
    init(props: object, cx: unknown): void;
    render(): RecordedNode;
    close(cx: unknown): void;
    currentData(): typeof liveContextFleet;
    explorer: {
      cameras: {
        atlas: {
          x: number;
          y: number;
          zoom: number;
          set(x: number, y: number, zoom: number): void;
        };
      };
    };
  };
}>('main.ts');

/**
 * Measured on 2027-01-01, with 48 agents on 4 machines. `worst` is the zoom that drew most between
 * 0.14 and 0.26, at nine places each, give or take 13. Before the map could be asked a question it
 * drew 3773 and 3917. The ceilings are a tenth above those, so a question fits into the room there
 * was before.
 */
const ROWS = [
  { at: 'Fit', zoom: null, pan: 0, scan: 'activity', measured: 3722, ceiling: 4151 },
  { at: 'Fit', zoom: null, pan: 0, scan: 'context', measured: 3852, ceiling: 4151 },
  { at: 'Fit', zoom: null, pan: 0, scan: 'attention', measured: 3875, ceiling: 4151 },
  { at: 'worst', zoom: 0.204, pan: 0, scan: 'activity', measured: 3861, ceiling: 4309 },
  { at: 'worst', zoom: 0.204, pan: 0, scan: 'context', measured: 4054, ceiling: 4309 },
  { at: 'worst', zoom: 0.204, pan: 0, scan: 'attention', measured: 3950, ceiling: 4309 },
] as const;

beforeAll(() => {
  setSystemTime(LIVE_NOW_MS);
});
afterAll(() => {
  setSystemTime();
});

/** 48 agents, all at work and turning, or waiting: no planet rests, and many names want a place. */
function crowd(): typeof liveContextFleet {
  const snapshot = {
    ...liveContextFleet.snapshot,
    bodies: liveContextFleet.snapshot.bodies.map((body, i) => ({
      ...body,
      status: i % 7 === 3 ? ('blocked' as const) : ('working' as const),
      rates: {
        readPerMin: ((i * 7919) % 200) * 1000,
        readCachedPerMin: 0,
        writtenPerMin: 1000,
        rateCovered: true,
      },
    })),
  };
  return { snapshot, index: indexSnapshot(snapshot) };
}

/** The Live map after a few renders, when all that rests has its own view. */
function opened(
  size: { readonly width: number; readonly height: number },
  scan: ScanMode,
  fleet = liveContextFleet,
) {
  herdrMock.props = () => ({ demo: false });
  const timers: ((cx: unknown) => void)[] = [];
  const cx = {
    ...makeFakeContext(),
    new(View: NestedViewClass, props: unknown) {
      nestedView(View, props).render();
      return Object.assign(createNode('entity'), { release: () => true });
    },
    timer: {
      every(_: number, fn: (context: unknown) => void) {
        timers.push(fn);
        return { cancel: () => {} };
      },
      after(_: number, fn: (context: unknown) => void) {
        timers.push(fn);
        return { cancel: () => {} };
      },
    },
  };
  const view = new SimianSpace();
  view.currentData = () => fleet;
  view.init({}, cx);
  view.render().onSizeChange?.(size, cx);
  const tick = () => {
    for (const fn of timers) fn(cx);
  };
  const settle = () => {
    for (let round = 0; round < 4; round++) {
      view.render();
      tick();
    }
  };
  settle();
  // One chip stands for all scans here, and a press asks the next question that has an answer.
  for (let step = 0; step < 4; step++) {
    if (findById(view.render(), `scan-${scan}`) !== null) break;
    const [chip] = findNodes(view.render(), (node) => !!node.idName?.startsWith('scan-'));
    if (!chip?.onClick) throw new Error('Expected the chip of the scans');
    chip.onClick({ click_count: 1 }, cx);
    settle();
  }
  return { view, tick, settle, close: () => view.close(cx) };
}

function drawn(zoom: number | null, pan: number, scan: ScanMode) {
  const { view, settle, close } = opened({ width: 870, height: 535 }, scan);
  const camera = view.explorer.cameras.atlas;
  if (zoom !== null) {
    // The middle of the picture stays where it is, as with a turn of the wheel there.
    const times = zoom / camera.zoom;
    const middle = { x: 435 + pan, y: 267 };
    camera.set(
      middle.x - (middle.x - camera.x) * times,
      middle.y - (middle.y - camera.y) * times,
      zoom,
    );
    settle();
  }
  const measured = measureRender(() => view.render());
  close();
  return measured;
}

test.each([...ROWS])(
  'Live map at 870 x 535, $at, under $scan: matches the ledger and stays within its ceiling',
  ({ zoom, pan, scan, measured, ceiling }) => {
    const { result, hostCalls } = drawn(zoom, pan, scan);
    // The control: only under a question do names carry numbers.
    const numbers = findNodes(result, (node) => !!node.idName?.startsWith('atlas-label-world/'))
      .flatMap(collectText)
      .filter((text) => (scan === 'attention' ? /^~?\d+[smhd]$/ : /^\d+%$/).test(text));
    // Four of this fleet wait or have failed.
    expect(numbers.length).toBe({ activity: 0, context: 5, attention: 4 }[scan]);
    expect(hostCalls).toBe(measured);
    expect(hostCalls).toBeLessThanOrEqual(ceiling);
  },
);

/**
 * A minute of a crowd, one picture a second. `moves` counts how often the name of an answer takes
 * another place beside its planet. Measured on 2027-01-01: 25 and 89; 84 and 97 when no name keeps
 * its row. Under Attention 16 and 33; 28 and 43 without the rule. In a lower window, beside the card of a chosen place, some numbers find no room.
 */
test.each([
  { scan: 'consumption', width: 360, height: 900, moves: 35 },
  { scan: 'consumption', width: 870, height: 535, moves: 93 },
  { scan: 'attention', width: 360, height: 900, moves: 20 },
  { scan: 'attention', width: 870, height: 535, moves: 39 },
] as const)(
  'in a crowd under $scan at $width x $height all five numbers stand there all the time, and seldom jump',
  ({ scan, width, height, moves }) => {
    const { view, tick, close } = opened({ width, height }, scan, crowd());
    const at = (node: RecordedNode | null | undefined) =>
      node
        ? { x: Number(lastCallArg(node, 'left')), y: Number(lastCallArg(node, 'top')) }
        : { x: Number.NaN, y: Number.NaN };
    const beside = new Map<string, { x: number; y: number }>();
    let moved = 0;
    const ways = new Set<string>();
    for (let second = 0; second < 60; second++) {
      setSystemTime(LIVE_NOW_MS + second * 1000);
      tick();
      const root = view.render();
      const names = findNodes(
        root,
        (node) =>
          !!node.idName?.startsWith('atlas-label-world/') &&
          collectText(node).some((text) => /^≥?[\d.]+[kM]?$|^~?\d+[smhd]$/.test(text)),
      );
      expect(names.length, `numbers after ${second} s`).toBe(5);
      const lines = findNodes(root, (node) => !!node.idName?.startsWith('atlas-line-to-world/'));
      expect(lines.length).toBeLessThanOrEqual(5);
      for (const name of names) {
        const id = name.idName ?? '';
        const planet = at(findById(root, id.replace('atlas-label-', 'atlas-point-')));
        const label = at(name);
        const place = { x: label.x - planet.x, y: label.y - planet.y };
        const before = beside.get(id);
        if (before && Math.hypot(place.x - before.x, place.y - before.y) > 18) moved++;
        beside.set(id, place);
        ways.add(`${id} ${planet.x}`);
      }
    }
    close();
    setSystemTime(LIVE_NOW_MS);
    // The control: the planets did turn.
    expect(ways.size).toBeGreaterThan(100);
    expect(moved).toBeLessThanOrEqual(moves);
  },
);
