import { describe, expect, test } from 'bun:test';
import type {
  DiagramBlock,
  DiagramBox,
  DiagramLayout,
  DiagramRoute,
} from '../../../src/mods/spaces-plus/model/geometry.ts';
import {
  layoutFactoryDiagram,
  NARROW_DIAGRAM_BREAKPOINT_W,
} from '../../../src/mods/spaces-plus/model/geometry.ts';

function blocksFor(seed: number): DiagramBlock[] {
  const columns: DiagramBlock['column'][] = [
    'delivery',
    'delivery',
    'carving',
    'delivery',
    'delivery',
    'delivery',
    'carving',
    'decisions',
    'decisions',
    'decisions',
    'delivery',
  ];
  return columns.map((column, i) => ({
    id: String(i),
    column,
    height: 34 + ((i * 17 + seed * 31) % 10) * 31,
  }));
}

function assertBoxInvariants(
  boxes: ReadonlyMap<string, DiagramBox>,
  width: number,
  height: number,
) {
  for (const b of boxes.values()) {
    if (b.left < 0 || b.top < 0 || b.left + b.width > width || b.top + b.height > height) {
      throw new Error(`Box ${b.id} out of bounds`);
    }
    for (const a of boxes.values()) {
      if (a !== b && a.left === b.left && a.top + a.height > b.top && b.top + b.height > a.top) {
        throw new Error(`Boxes ${a.id} and ${b.id} overlap`);
      }
    }
  }
}

function assertRouteInvariants(
  routes: readonly DiagramRoute[],
  boxes: ReadonlyMap<string, DiagramBox>,
  width: number,
  height: number,
) {
  for (const { points } of routes) {
    for (const [j, [x, y]] of points.entries()) {
      if (x < 0 || x > width || y < 0 || y > height) {
        throw new Error('Route point outside canvas');
      }
      const next = points[j + 1];
      if (!next) continue;
      const [u, v] = next;
      if (x !== u && y !== v) {
        throw new Error('Route contains diagonal segment');
      }
      for (const b of boxes.values()) {
        if (
          Math.min(x, u) < b.left + b.width &&
          Math.max(x, u) > b.left &&
          Math.min(y, v) < b.top + b.height &&
          Math.max(y, v) > b.top
        ) {
          throw new Error(`Route crosses block ${b.id}`);
        }
      }
    }
  }
}

describe('model/geometry layoutFactoryDiagram', () => {
  test('phase connectors stay in bounds and avoid every block across 2268 complete-graph scenarios', () => {
    let cases = 0;
    for (let seed = 0; seed < 27; seed += 1) {
      const blocks = blocksFor(seed);
      for (const width of [320, 500, 740, NARROW_DIAGRAM_BREAKPOINT_W, 900, 1220, 1660]) {
        const all = blocks.flatMap((src) =>
          blocks.filter((dst) => dst !== src).map((dst) => ({ from: src.id, to: dst.id })),
        );
        for (const focus of [undefined, ...blocks]) {
          const edges = focus ? all.filter((e) => e.from === focus.id) : all;
          const layout: DiagramLayout = layoutFactoryDiagram(blocks, width, edges);
          expect(layout.routes.length).toBe(
            edges.filter((e) => layout.boxes.has(e.from) && layout.boxes.has(e.to)).length,
          );
          assertBoxInvariants(layout.boxes, width, layout.height);
          assertRouteInvariants(layout.routes, layout.boxes, width, layout.height);
          cases += 1;
        }
      }
    }
    expect(cases).toBe(2268);
  });

  test('compact branch picker preserves vertical order and exposes each column', () => {
    const blocks = blocksFor(2);
    for (const branch of ['delivery', 'carving', 'decisions'] as const) {
      const layout = layoutFactoryDiagram(blocks, 540, [], branch);
      expect([...layout.boxes.keys()]).toEqual(
        blocks.filter((b) => b.column === branch).map((b) => b.id),
      );
    }
  });

  test('skips self-loops and edges referencing absent blocks, and handles empty block lists', () => {
    const blocks = blocksFor(0);
    const layout = layoutFactoryDiagram(blocks, 1200, [
      { from: '0', to: '0' },
      { from: '0', to: 'missing' },
      { from: 'missing', to: '1' },
      { from: '0', to: '1' },
    ]);
    expect(layout.routes).toHaveLength(1);
    expect(layout.routes[0]?.from).toBe('0');
    expect(layout.routes[0]?.to).toBe('1');

    const empty = layoutFactoryDiagram([], 1200, []);
    expect(empty.boxes.size).toBe(0);
    expect(empty.routes).toEqual([]);
    expect(empty.height).toBe(36);
  });
});
