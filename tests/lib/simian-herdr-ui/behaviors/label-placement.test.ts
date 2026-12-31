import { describe, expect, test } from 'bun:test';
import {
  chooseReadingRows,
  type LineNameArea,
  type LineNamePlacement,
  type LineNameRequest,
  type NameObstacles,
  nameLeader,
  placeLabelsVertically,
  placeLineNames,
  placeReadingPanel,
  spansBesideNames,
} from '../../../../src/lib/simian-herdr-ui/behaviors/label-placement.ts';
import { randomNumbers } from '../random.ts';

const ROW = 16;
const AREA: LineNameArea = {
  overflow: 'column',
  right: 600,
  columnLeft: 614,
  columnWidth: 120,
  top: 0,
  bottom: 300,
  rowHeight: ROW,
};

function request(id: string, endX: number, endY: number, extra?: Partial<LineNameRequest>) {
  return {
    id,
    endX,
    endY,
    nameWidth: 60,
    valueWidth: 30,
    markRoom: 10,
    clipped: false,
    topBetween: () => endY,
    ...extra,
  };
}

function overlap(a: LineNamePlacement, b: LineNamePlacement): boolean {
  return (
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    Math.abs(a.centre - b.centre) < ROW - 1e-6
  );
}

function squaredMoves(targets: readonly number[], placed: readonly number[]): number {
  return targets.reduce((sum, target, index) => sum + (target - (placed[index] ?? 0)) ** 2, 0);
}

describe('behaviors/label-placement: apart by the least amount', () => {
  test('no placement on a fine grid moves the labels less', () => {
    const random = randomNumbers(3);
    const spacing = 2;
    const min = 0;
    const max = 9;
    const grid = Array.from({ length: (max - min) * 2 + 1 }, (_unused, i) => min + i / 2);
    for (let round = 0; round < 120; round += 1) {
      const targets = Array.from({ length: 1 + Math.floor(random() * 4) }, () => random() * 13 - 2);
      const placed = placeLabelsVertically(targets, spacing, min, max);
      const order = targets
        .map((_target, index) => index)
        .sort((a, b) => (targets[a] ?? 0) - (targets[b] ?? 0) || a - b);

      // Every way to put the labels on the grid in their order and far enough apart.
      let least = Number.POSITIVE_INFINITY;
      const tryAll = (rank: number, from: number, sum: number): void => {
        if (sum >= least) return;
        if (rank === order.length) {
          least = sum;
          return;
        }
        const target = targets[order[rank] ?? 0] ?? 0;
        for (const place of grid) {
          if (place >= from) tryAll(rank + 1, place + spacing, sum + (target - place) ** 2);
        }
      };
      tryAll(0, min, 0);

      expect(squaredMoves(targets, placed)).toBeLessThanOrEqual(least + 1e-9);
      const inOrder = order.map((index) => placed[index] ?? Number.NaN);
      inOrder.forEach((place, rank) => {
        expect(place).toBeGreaterThanOrEqual(min - 1e-9);
        expect(place).toBeLessThanOrEqual(max + 1e-9);
        if (rank > 0) {
          expect(place - (inOrder[rank - 1] ?? 0)).toBeGreaterThanOrEqual(spacing - 1e-9);
        }
      });
    }
  });

  test('labels that already stand apart do not move, and too many share the room evenly', () => {
    expect(placeLabelsVertically([50, 10, 30], 16, 0, 100)).toEqual([50, 10, 30]);
    expect(placeLabelsVertically([], 16, 0, 100)).toEqual([]);
    const crowded = placeLabelsVertically([5, 5, 5, 5], 16, 0, 20);
    expect(crowded.map((centre, index) => centre - (crowded[0] ?? 0) - index * 16)).toEqual([
      0, 0, 0, 0,
    ]);
  });
});

describe('behaviors/label-placement: names at line ends', () => {
  test('a name stands after its end where it fits, otherwise in the column', () => {
    const placed = placeLineNames([request('short', 200, 40), request('long', 560, 90)], AREA);
    expect(placed).toEqual([
      { id: 'short', side: 'after', left: 210, width: 90, centre: 40 },
      { id: 'long', side: 'column', left: 614, width: 120, centre: 90 },
    ]);
  });

  test('a name that would cover another end mark stands higher', () => {
    const names = placeLineNames(
      [request('first', 200, 40), request('second', 220, 44), request('third', 100, 200)],
      AREA,
    );
    // The end mark of `second` is where the name of `first` would stand.
    expect(names.map(({ id, side, left, centre }) => [id, side, left, centre])).toEqual([
      ['first', 'after', 210, 28],
      ['second', 'after', 230, 44],
      ['third', 'after', 110, 200],
    ]);
  });

  test('a name moves around its mark to keep clear of lines and boxes, else to the column', () => {
    const place = (obstacles: NameObstacles) =>
      placeLineNames([request('a', 300, 150)], AREA, obstacles).map(
        ({ side, left, centre }) => [side, left, centre] as const,
      )[0];
    const level = (y: number) =>
      [
        [0, y],
        [600, y],
      ] as const;
    expect(place({ boxes: [], lines: [level(150)] })).toEqual(['after', 310, 138]);
    expect(place({ boxes: [], lines: [level(145)] })).toEqual(['after', 310, 162]);
    const right = { left: 305, right: 500, top: 100, bottom: 200 };
    expect(place({ boxes: [right], lines: [] })).toEqual(['before', 200, 138]);
    const all = { left: 150, right: 500, top: 100, bottom: 200 };
    expect(place({ boxes: [all], lines: [] })).toEqual(['column', 614, 150]);
    // A line that only passes by its corner is not in the way.
    const corner = [
      [390, 100],
      [600, 160],
    ] as const;
    expect(place({ boxes: [], lines: [corner] })).toEqual(['after', 310, 150]);
  });

  test('a leader to the column crosses no name inside', () => {
    // `edge` has no room after its end, so its guide runs level from there to the column.
    const names = placeLineNames(
      [request('short', 400, 60), request('edge', 300, 60, { nameWidth: 280 })],
      AREA,
    );
    expect(names.map(({ id, side, centre }) => [id, side, centre])).toEqual([
      ['short', 'after', 48],
      ['edge', 'column', 60],
    ]);
    const random = randomNumbers(23);
    for (let round = 0; round < 200; round += 1) {
      const requests = Array.from({ length: 2 + Math.floor(random() * 8) }, (_unused, index) =>
        request(`line-${index}`, random() * 600, random() * 300),
      );
      const placed = placeLineNames(requests, AREA);
      const byId = new Map(requests.map((item) => [item.id, item]));
      for (const name of placed.filter(({ side }) => side === 'column')) {
        const from = byId.get(name.id);
        if (from === undefined) throw new Error('A name without its request.');
        const [[x0, y0], [x1, y1]] = nameLeader(from, name);
        for (const other of placed.filter(({ side }) => side !== 'column')) {
          for (let step = 0; step <= 200; step += 1) {
            const x = x0 + ((x1 - x0) * step) / 200;
            const y = y0 + ((y1 - y0) * step) / 200;
            const inside = x > other.left && x < other.left + other.width;
            expect(inside && Math.abs(y - other.centre) < ROW / 2 - 1e-6).toBe(false);
          }
        }
      }
    }
  });

  test('names never overlap, all are placed, and the column keeps the order of the ends', () => {
    const random = randomNumbers(19);
    for (let round = 0; round < 200; round += 1) {
      const overflow = round % 2 === 0 ? 'column' : 'inside';
      const requests = Array.from({ length: 2 + Math.floor(random() * 13) }, (_unused, index) => {
        const endX = random() < 0.4 ? 600 : random() * 600;
        return request(`line-${index}`, endX, random() * 300, {
          nameWidth: 20 + random() * 80,
          valueWidth: random() < 0.3 ? 0 : 10 + random() * 40,
          clipped: random() < 0.2,
        });
      });
      const placed = placeLineNames(requests, { ...AREA, overflow });
      expect(placed.map((name) => name.id).sort()).toEqual(requests.map(({ id }) => id).sort());
      placed.forEach((name, index) => {
        for (const other of placed.slice(index + 1)) expect(overlap(name, other)).toBe(false);
        expect(name.centre).toBeGreaterThanOrEqual(0);
        expect(name.centre).toBeLessThanOrEqual(300);
      });
      const ends = new Map(requests.map((item) => [item.id, item.endY]));
      const column = placed
        .filter((name) => name.side === 'column')
        .sort((a, b) => a.centre - b.centre)
        .map((name) => ends.get(name.id) ?? 0);
      expect(column).toEqual([...column].sort((a, b) => a - b));
    }
  });

  test('without a column a name stands around its mark, or above a line that is in the way', () => {
    const inside: LineNameArea = { ...AREA, overflow: 'inside' };
    const steep = request('steep', 550, 40, { topBetween: () => 80 });
    expect(placeLineNames([steep], inside)).toEqual([
      { id: 'steep', side: 'around', left: 480, width: 110, centre: 40 },
    ]);
    const flat = request('flat', 595, 200, { valueWidth: 0, clipped: true });
    const [above] = placeLineNames([flat], inside);
    expect(above?.side).toBe('before');
    expect(above?.left).toBe(540);
    expect(above?.centre).toBeLessThanOrEqual(200 - ROW / 2);
  });

  test('cuts a rule where a name stands on it', () => {
    const names: LineNamePlacement[] = [
      { id: 'b', side: 'after', left: 60, width: 20, centre: 52 },
      { id: 'a', side: 'after', left: 10, width: 20, centre: 48 },
      { id: 'far', side: 'after', left: 30, width: 20, centre: 90 },
    ];
    expect(spansBesideNames(0, 100, 50, names, ROW)).toEqual([
      [0, 10],
      [30, 60],
      [80, 100],
    ]);
    expect(spansBesideNames(0, 70, 50, names, ROW)).toEqual([
      [0, 10],
      [30, 60],
    ]);
    expect(spansBesideNames(0, 100, 200, names, ROW)).toEqual([[0, 100]]);
  });
});

describe('behaviors/label-placement: reading panel', () => {
  test('stands right of the guide, flips near the edge, and never leaves the bounds', () => {
    const base = {
      width: 120,
      height: 80,
      boundsWidth: 400,
      boundsHeight: 200,
      offset: 12,
      top: 0,
    };
    expect(placeReadingPanel({ ...base, guideX: 100 })).toEqual({
      side: 'right',
      left: 112,
      top: 0,
    });
    expect(placeReadingPanel({ ...base, guideX: 350 })).toEqual({
      side: 'left',
      left: 218,
      top: 0,
    });
    const random = randomNumbers(5);
    for (let round = 0; round < 200; round += 1) {
      const request_ = {
        ...base,
        guideX: random() * 400,
        width: 40 + random() * 300,
        height: 20 + random() * 170,
        top: random() * 200,
      };
      const { left, top } = placeReadingPanel(request_);
      expect(left >= 0 && left + request_.width <= 400 + 1e-9).toBe(true);
      expect(top >= 0 && top + request_.height <= 200 + 1e-9).toBe(true);
    }
  });

  test('lists the first ranks and keeps the important one when not all fit', () => {
    expect(chooseReadingRows(3, 5, null)).toEqual([0, 1, 2]);
    expect(chooseReadingRows(14, 4.9, 1)).toEqual([0, 1, 2, 3]);
    expect(chooseReadingRows(14, 4, 11)).toEqual([0, 1, 2, 11]);
    expect(chooseReadingRows(14, 0, 11)).toEqual([]);
  });
});
