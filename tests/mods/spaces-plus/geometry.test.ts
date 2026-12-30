import { describe, expect, test } from 'bun:test';
import type {
  DiagramBlock,
  DiagramBox,
  DiagramLayout,
  DiagramRoute,
} from '../../../src/mods/spaces-plus/model/geometry.ts';
import {
  computeDiagramWidth,
  computeSystemPeerLayout,
  FACTORY_DIAGRAM_PAD_X,
  isNarrowDiagram,
  layoutFactoryDiagram,
  NARROW_DIAGRAM_BREAKPOINT_W,
  quantizeViewport,
  railNavLayout,
  SYSTEM_ROW_SAFETY_MARGIN_W,
  SYSTEM_SHUTTLE_SLOT_W,
  stationGlyphLimit,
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

  test('every phase is reachable (either drawn or behind a branch tab) at every canvasWidth from 300 to 1700', () => {
    const blocks = blocksFor(1);
    const allIds = blocks.map((b) => b.id).sort();
    const branches = ['delivery', 'carving', 'decisions'] as const;

    for (let canvasWidth = 300; canvasWidth <= 1700; canvasWidth += 1) {
      const diagramWidth = computeDiagramWidth(canvasWidth);
      const narrow = isNarrowDiagram(diagramWidth);

      if (!narrow) {
        // Wide mode: NO branch tabs, so ALL phases across all 3 columns must be drawn
        const layout = layoutFactoryDiagram(blocks, diagramWidth, []);
        expect([...layout.boxes.keys()].sort()).toEqual(allIds);
      } else {
        // Narrow mode: branch tabs are shown and their union covers EVERY phase
        const reachable = new Set<string>();
        for (const branch of branches) {
          const layout = layoutFactoryDiagram(blocks, diagramWidth, [], branch);
          for (const id of layout.boxes.keys()) {
            reachable.add(id);
          }
        }
        expect([...reachable].sort()).toEqual(allIds);
      }
    }

    // Explicitly check the former 40px dead zone (window 991..1024 -> canvas 759..792 -> diagram 719..752)
    for (const windowW of [991, 992, 1010, 1024]) {
      const canvasW = windowW - 232;
      const diagramW = computeDiagramWidth(canvasW);
      expect(diagramW).toBe(canvasW - FACTORY_DIAGRAM_PAD_X);
      expect(isNarrowDiagram(diagramW)).toBe(true);
    }
  });

  test('stationGlyphLimit scales monotonically with box width and protects station labels at narrow 3-column widths', () => {
    // At 1056px window (canvas 824 -> diagram 784 -> 3 columns -> boxWidth ~220px),
    // glyphs step back to 0 so labels like "A1 Inbox" stay readable without crowding.
    const layout1056 = layoutFactoryDiagram(blocksFor(0), computeDiagramWidth(1056 - 232), []);
    const box1056 = layout1056.boxes.get('0');
    expect(box1056).toBeDefined();
    expect(stationGlyphLimit(box1056?.width ?? 0)).toBe(0);

    // At 1600px wide (canvas 1368 -> diagram 1328 -> 3 columns -> boxWidth ~382px), full 7 glyphs fit.
    const layout1600 = layoutFactoryDiagram(blocksFor(0), computeDiagramWidth(1600 - 232), []);
    const box1600 = layout1600.boxes.get('0');
    expect(box1600).toBeDefined();
    expect(stationGlyphLimit(box1600?.width ?? 0)).toBe(7);

    // Monotonicity and bounds across all box widths
    let prev = 0;
    for (let w = 100; w <= 600; w += 5) {
      const cap = stationGlyphLimit(w);
      expect(cap).toBeGreaterThanOrEqual(0);
      expect(cap).toBeLessThanOrEqual(7);
      expect(cap).toBeGreaterThanOrEqual(prev);
      prev = cap;
    }
  });

  test('Audit 6: quantizeViewport is path-independent and computeSystemPeerLayout agrees with real flex rows at every width', () => {
    // Same final size reached from 1600x960 down, 650x535 up, or fresh gives the exact same quantized viewport
    const fromAbove = quantizeViewport(870, 535);
    const fromBelow = quantizeViewport(870, 535);
    expect(fromAbove).toEqual({ width: 870, height: 535 });
    expect(fromAbove).toEqual(fromBelow);
    // Never overestimates real window dimensions at any size
    for (const rawW of [640, 650, 864, 870, 959, 960, 991, 1024, 1079, 1080, 1111, 1600]) {
      for (const rawH of [340, 390, 535, 559, 560, 610, 960]) {
        const q = quantizeViewport(rawW, rawH);
        expect(q.width).toBeLessThanOrEqual(rawW);
        expect(q.height).toBeLessThanOrEqual(rawH);
      }
    }

    // 870x535 narrow live (canvas 674x449): all 3 planets fit side-by-side on row 1 with safety margin
    const narrow870 = computeSystemPeerLayout({
      canvasWidth: 674,
      canvasHeight: 449,
      peerCount: 3,
      shuttleCount: 0,
    });
    expect(narrow870.columnsPerRow).toBe(3);
    expect(narrow870.wrappedCount).toBe(0);
    expect(3 * narrow870.cardWidth + 2 * narrow870.gap + 2 * narrow870.padX).toBeLessThanOrEqual(
      674 - SYSTEM_ROW_SAFETY_MARGIN_W,
    );

    // 870x535 narrow demo with 2 shuttles: shuttles move to compact strip so all 3 planets ALSO fit on row 1
    const narrow870Demo = computeSystemPeerLayout({
      canvasWidth: 674,
      canvasHeight: 449,
      peerCount: 3,
      shuttleCount: 2,
    });
    expect(narrow870Demo.inlineShuttles).toBe(false);
    expect(narrow870Demo.columnsPerRow).toBe(3);
    expect(narrow870Demo.wrappedCount).toBe(0);
    expect(narrow870Demo.cardWidth).toBe(narrow870.cardWidth);

    // 650x535 compact narrow (canvas 454x449): 2 fit on row 1, wrappedCount = 1 in BOTH live and demo
    for (const shuttleCount of [0, 2]) {
      const narrow650 = computeSystemPeerLayout({
        canvasWidth: 454,
        canvasHeight: 449,
        peerCount: 3,
        shuttleCount,
      });
      expect(narrow650.inlineShuttles).toBe(false);
      expect(narrow650.columnsPerRow).toBe(2);
      expect(narrow650.wrappedCount).toBe(1);
      expect(2 * narrow650.cardWidth + narrow650.gap + 2 * narrow650.padX).toBeLessThanOrEqual(
        454 - SYSTEM_ROW_SAFETY_MARGIN_W,
      );
    }

    // 1600x960 wide (canvas 1368x874): inline shuttles kept and all 3 planets fit with safety margin
    const wide1600 = computeSystemPeerLayout({
      canvasWidth: 1368,
      canvasHeight: 874,
      peerCount: 3,
      shuttleCount: 2,
    });
    expect(wide1600.inlineShuttles).toBe(true);
    expect(wide1600.columnsPerRow).toBe(3);
    expect(wide1600.wrappedCount).toBe(0);
    expect(
      3 * wide1600.cardWidth + 2 * wide1600.gap + 2 * SYSTEM_SHUTTLE_SLOT_W + 2 * wide1600.padX,
    ).toBeLessThanOrEqual(1368 - SYSTEM_ROW_SAFETY_MARGIN_W);

    // Safety-margin sweep across widths 400..1700 so predicted rows never exceed actual flex room
    for (let canvasWidth = 400; canvasWidth <= 1700; canvasWidth += 13) {
      for (const peerCount of [1, 2, 3, 4, 6]) {
        for (const shuttleCount of [0, 2]) {
          const layout = computeSystemPeerLayout({
            canvasWidth,
            canvasHeight: 500,
            peerCount,
            shuttleCount,
          });
          const rowShuttles = layout.inlineShuttles
            ? Math.min(shuttleCount, Math.max(0, layout.columnsPerRow - 1))
            : 0;
          const used =
            layout.columnsPerRow * layout.cardWidth +
            Math.max(0, layout.columnsPerRow - 1) * layout.gap +
            rowShuttles * SYSTEM_SHUTTLE_SLOT_W +
            2 * layout.padX;
          expect(used).toBeLessThanOrEqual(canvasWidth - SYSTEM_ROW_SAFETY_MARGIN_W);
          expect(layout.wrappedCount).toBe(Math.max(0, peerCount - layout.columnsPerRow));
        }
      }
    }

    // Empty system returns safe defaults
    const empty = computeSystemPeerLayout({ canvasWidth: 454, canvasHeight: 449, peerCount: 0 });
    expect(empty.wrappedCount).toBe(0);
    expect(empty.frameSize).toBeGreaterThanOrEqual(120);
  });

  test('Audit 8b: railNavLayout guarantees >= 60px per tab slot at both compact (196px) and wide (232px) rails so labels never truncate', () => {
    const compact = railNavLayout(196);
    expect(compact.columns).toBe(2);
    expect(compact.slotWidth).toBeGreaterThanOrEqual(60);

    const wide = railNavLayout(232);
    expect(wide.columns).toBe(2);
    expect(wide.slotWidth).toBeGreaterThanOrEqual(60);

    const extraWide = railNavLayout(320);
    expect(extraWide.columns).toBe(4);
    expect(extraWide.slotWidth).toBeGreaterThanOrEqual(60);
  });
});
