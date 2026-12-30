import { describe, expect, test } from 'bun:test';
import type {
  DiagramBlock,
  DiagramBox,
  DiagramLayout,
  DiagramRoute,
} from '../../../../src/mods/simian-space/model/geometry.ts';
import {
  ASSIST_MARGIN_X,
  ASSIST_MARGIN_Y,
  ASSIST_MAX_HEIGHT,
  ASSIST_MAX_WIDTH,
  ASSIST_MIN_HEIGHT,
  ASSIST_MIN_WIDTH,
  ASSIST_WINDOW_SHARE,
  areMoonsClearOfEachOther,
  computeAssistOverlaySize,
  computeDiagramWidth,
  computeHelperPillRect,
  computeSystemPeerLayout,
  FACTORY_DIAGRAM_PAD_X,
  HELPER_PILL_HEIGHT_PX,
  HELPER_PILL_RESERVED_WIDTH_PX,
  isMoonClearOfPill,
  isNarrowDiagram,
  layoutFactoryDiagram,
  layoutPlanetMoons,
  MOON_BASE_THETA,
  MOON_CLEARANCE_PX,
  MOON_DIAMETER_CARD,
  MOON_DIAMETER_ZOOM,
  MOON_LAYOUT_CACHE_MAX,
  MOON_MARK_OVERHANG_PX,
  NARROW_DIAGRAM_BREAKPOINT_W,
  planetMoonLayoutCacheSize,
  quantizeViewport,
  railNavLayout,
  SYSTEM_ROW_SAFETY_MARGIN_W,
  SYSTEM_SHUTTLE_SLOT_W,
  selectOrbitalMoons,
  stationGlyphLimit,
} from '../../../../src/mods/simian-space/model/geometry.ts';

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

  test('SF6 (G04, G11-G16): pins system grid cap, thresholds, height quantization, middle-column top offset, decision connector side, and frame height budget', () => {
    // G04: system grid caps columnsPerRow at 4 even on a 2000px wide canvas with 6 peers
    const wideSix = computeSystemPeerLayout({
      canvasWidth: 2000,
      canvasHeight: 900,
      peerCount: 6,
      shuttleCount: 0,
    });
    expect(wideSix.columnsPerRow).toBe(4);
    expect(wideSix.wrappedCount).toBe(2);

    // G12 & G13: exact 740px narrow padX/gap threshold, 900px inlineShuttles threshold, and 150px compactCard threshold
    const at739 = computeSystemPeerLayout({ canvasWidth: 739, canvasHeight: 600, peerCount: 3 });
    const at740 = computeSystemPeerLayout({ canvasWidth: 740, canvasHeight: 600, peerCount: 3 });
    expect(at739.padX).toBe(16);
    expect(at739.gap).toBe(10);
    expect(at740.padX).toBe(20);
    expect(at740.gap).toBe(14);

    const at899 = computeSystemPeerLayout({
      canvasWidth: 899,
      canvasHeight: 600,
      peerCount: 3,
      shuttleCount: 2,
    });
    const at900 = computeSystemPeerLayout({
      canvasWidth: 900,
      canvasHeight: 600,
      peerCount: 3,
      shuttleCount: 2,
    });
    expect(at899.inlineShuttles).toBe(false);
    expect(at900.inlineShuttles).toBe(true);

    // compactCard flips at the exact frameSize < 150 boundary (145, 149 -> true; 150 -> false)
    const frame145 = computeSystemPeerLayout({
      canvasWidth: 1600,
      canvasHeight: 425,
      peerCount: 2,
    });
    expect(frame145.frameSize).toBe(145);
    expect(frame145.compactCard).toBe(true);
    const frame149 = computeSystemPeerLayout({
      canvasWidth: 1600,
      canvasHeight: 429,
      peerCount: 2,
    });
    expect(frame149.frameSize).toBe(149);
    expect(frame149.compactCard).toBe(true);
    const frame150 = computeSystemPeerLayout({
      canvasWidth: 1600,
      canvasHeight: 430,
      peerCount: 2,
    });
    expect(frame150.frameSize).toBe(150);
    expect(frame150.compactCard).toBe(false);

    // G16: planet frame height budget constrains frameSize to canvasHeight - 280 on short wide windows
    const shortWide = computeSystemPeerLayout({
      canvasWidth: 1600,
      canvasHeight: 440,
      peerCount: 2,
    });
    expect(shortWide.frameSize).toBe(160);
    expect(shortWide.cardWidth).toBe(214);

    // G14: quantizeViewport keeps exact height below 560px and quantizes to 32px multiples at/above 560px
    expect(quantizeViewport(1000, 559)).toEqual({ width: 1000, height: 559 });
    expect(quantizeViewport(1000, 560)).toEqual({ width: 1000, height: 544 });
    expect(quantizeViewport(1000, 580)).toEqual({ width: 1000, height: 576 });
    expect(quantizeViewport(1000, 610)).toEqual({ width: 1000, height: 608 });
    expect(quantizeViewport(1110, 610)).toEqual({ width: 1088, height: 608 });

    // G15: middle column ('delivery', index 1) stays pinned at top === MARGIN (18) even when shorter than side columns,
    // while shorter side columns ('carving' index 0, 'decisions' index 2) offset downward
    const tallCarvingBlocks: DiagramBlock[] = [
      { id: 'c1', column: 'carving', height: 220 },
      { id: 'c2', column: 'carving', height: 220 },
      { id: 'd1', column: 'delivery', height: 100 },
      { id: 'h1', column: 'decisions', height: 100 },
    ];
    const aligned = layoutFactoryDiagram(tallCarvingBlocks, 1200, []);
    expect(aligned.boxes.get('d1')?.top).toBe(18);
    expect(aligned.boxes.get('h1')?.top).toBeGreaterThan(18);

    // G11: non-adjacent same-column connector in 'decisions' exits LEFT (x === left, lane === left - 12),
    // while non-adjacent same-column connector in 'carving' exits RIGHT (x === left + width, lane === left + width + 12)
    const sideBlocks: DiagramBlock[] = [
      { id: 'c0', column: 'carving', height: 80 },
      { id: 'c1', column: 'carving', height: 80 },
      { id: 'c2', column: 'carving', height: 80 },
      { id: 'h0', column: 'decisions', height: 80 },
      { id: 'h1', column: 'decisions', height: 80 },
      { id: 'h2', column: 'decisions', height: 80 },
    ];
    const sideLayout = layoutFactoryDiagram(sideBlocks, 1200, [
      { from: 'c0', to: 'c2' },
      { from: 'h0', to: 'h2' },
    ]);
    const c0Box = sideLayout.boxes.get('c0');
    const h0Box = sideLayout.boxes.get('h0');
    const carvingRoute = sideLayout.routes.find((r) => r.from === 'c0' && r.to === 'c2');
    const decisionRoute = sideLayout.routes.find((r) => r.from === 'h0' && r.to === 'h2');
    expect(c0Box).toBeDefined();
    expect(h0Box).toBeDefined();
    if (!(c0Box && h0Box)) return;
    expect(carvingRoute?.points[0]?.[0]).toBe(c0Box.left + c0Box.width);
    expect(carvingRoute?.points[1]?.[0]).toBe(c0Box.left + c0Box.width + 12);
    expect(decisionRoute?.points[0]?.[0]).toBe(h0Box.left);
    expect(decisionRoute?.points[1]?.[0]).toBe(h0Box.left - 12);
  });

  test('computeAssistOverlaySize sizes from the window when known and falls back to the pane when window size is unknown (Q1b)', () => {
    // Pin exported sizing constants to their exact literals
    expect([
      ASSIST_MAX_WIDTH,
      ASSIST_MAX_HEIGHT,
      ASSIST_MARGIN_X,
      ASSIST_MARGIN_Y,
      ASSIST_MIN_WIDTH,
      ASSIST_MIN_HEIGHT,
      ASSIST_WINDOW_SHARE,
    ]).toEqual([780, 520, 48, 48, 480, 300, 0.9]);

    // 1. Window size known: min(780, windowW - 48) x min(520, windowH - 48) in pixels,
    // regardless of pane width (no 0.9 blow-up and no 527->528 cliff)
    const paneWidths: Array<number | null> = [
      null,
      320,
      400,
      500,
      527,
      528,
      650,
      828,
      900,
      1200,
      1600,
    ];
    const windowCases: Array<{ winW: number; expectedW: number }> = [
      { winW: 650, expectedW: 602 },
      { winW: 960, expectedW: 780 },
      { winW: 1280, expectedW: 780 },
      { winW: 1600, expectedW: 780 },
      { winW: 1920, expectedW: 780 },
      { winW: 2560, expectedW: 780 },
    ];
    for (const paneW of paneWidths) {
      const pane = paneW === null ? null : { width: paneW, height: 800 };
      for (const { winW, expectedW } of windowCases) {
        if (paneW !== null && winW < paneW) continue;
        expect(computeAssistOverlaySize({ width: winW, height: 960 }, pane)).toEqual({
          width: expectedW,
          height: 520,
        });
      }
    }
    // Short window (650x340): pixels in both dimensions (602x292), no fraction
    expect(
      computeAssistOverlaySize({ width: 650, height: 340 }, { width: 400, height: 300 }),
    ).toEqual({ width: 602, height: 292 });
    // Compact window (650x535): 602x487 regardless of narrow pane
    expect(
      computeAssistOverlaySize({ width: 650, height: 535 }, { width: 320, height: 300 }),
    ).toEqual({ width: 602, height: 487 });
    // Narrow 400px pane in wide 1600x960 window: capped at 780x520
    expect(
      computeAssistOverlaySize({ width: 1600, height: 960 }, { width: 400, height: 900 }),
    ).toEqual({ width: 780, height: 520 });
    // Degenerate window <= margin + 1 px falls back to 0.9 so OverlaySpec never gets <= 1 px
    expect(computeAssistOverlaySize({ width: 49, height: 48 }, null)).toEqual({
      width: 0.9,
      height: 0.9,
    });
    expect(computeAssistOverlaySize({ width: 50, height: 50 }, null)).toEqual({
      width: 2,
      height: 2,
    });

    // 2. Window size unknown (null/undefined/invalid): exact pane-based fallback
    expect(computeAssistOverlaySize(null, { width: 650, height: 535 })).toEqual({
      width: 602,
      height: 487,
    });
    expect(computeAssistOverlaySize(null, { width: 650, height: 340 })).toEqual({
      width: 602,
      height: 0.9,
    });
    expect(computeAssistOverlaySize(null, { width: 400, height: 900 })).toEqual({
      width: 0.9,
      height: 520,
    });
    expect(computeAssistOverlaySize(null, { width: 1600, height: 960 })).toEqual({
      width: 780,
      height: 520,
    });
    // Invalid windowSize falls back to valid paneSize
    expect(
      computeAssistOverlaySize({ width: Number.NaN, height: 960 }, { width: 650, height: 535 }),
    ).toEqual({
      width: 602,
      height: 487,
    });
    expect(
      computeAssistOverlaySize({ width: 0, height: 960 }, { width: 650, height: 535 }),
    ).toEqual({
      width: 602,
      height: 487,
    });
    expect(
      computeAssistOverlaySize({ width: -100, height: 960 }, { width: 650, height: 535 }),
    ).toEqual({
      width: 602,
      height: 487,
    });

    // Literal pane fallback boundary pins (independent of exported constants)
    expect(computeAssistOverlaySize(null, { width: 828, height: 568 })).toEqual({
      width: 780,
      height: 520,
    });
    expect(computeAssistOverlaySize(null, { width: 827, height: 567 })).toEqual({
      width: 779,
      height: 519,
    });
    expect(computeAssistOverlaySize(null, { width: 528, height: 348 })).toEqual({
      width: 480,
      height: 300,
    });
    expect(computeAssistOverlaySize(null, { width: 527, height: 347 })).toEqual({
      width: 0.9,
      height: 0.9,
    });

    // Both window and pane missing or invalid -> 0.9 x 0.9 window share
    expect(computeAssistOverlaySize(null, null)).toEqual({ width: 0.9, height: 0.9 });
    expect(computeAssistOverlaySize(undefined, undefined)).toEqual({ width: 0.9, height: 0.9 });
    expect(computeAssistOverlaySize(null, { width: 0, height: 535 })).toEqual({
      width: 0.9,
      height: 0.9,
    });
    expect(computeAssistOverlaySize(null, { width: 650, height: 0 })).toEqual({
      width: 0.9,
      height: 0.9,
    });
    expect(computeAssistOverlaySize(null, { width: -10, height: 600 })).toEqual({
      width: 0.9,
      height: 0.9,
    });
    // Review 9 row 14: non-finite pane width or height sends BOTH dimensions to the 0.9 share
    expect(computeAssistOverlaySize(null, { width: Number.NaN, height: 600 })).toEqual({
      width: 0.9,
      height: 0.9,
    });
    expect(computeAssistOverlaySize(null, { width: 650, height: Number.NaN })).toEqual({
      width: 0.9,
      height: 0.9,
    });
    expect(
      computeAssistOverlaySize(null, { width: Number.POSITIVE_INFINITY, height: 600 }),
    ).toEqual({
      width: 0.9,
      height: 0.9,
    });
    expect(
      computeAssistOverlaySize(null, { width: 650, height: Number.POSITIVE_INFINITY }),
    ).toEqual({
      width: 0.9,
      height: 0.9,
    });
  });
});

describe('layoutPlanetMoons', () => {
  test('pins orbital moon and reserved helper-pill constants and proves old fixed angle overlaps at 650', () => {
    expect([
      MOON_BASE_THETA,
      MOON_DIAMETER_CARD,
      MOON_DIAMETER_ZOOM,
      MOON_MARK_OVERHANG_PX,
      MOON_CLEARANCE_PX,
      HELPER_PILL_HEIGHT_PX,
      HELPER_PILL_RESERVED_WIDTH_PX,
    ]).toEqual([-0.66, 26, 46, 4, 4, 21, 184]);

    // Proof that today's old fixed placement (-0.66 + 2pi/3) overlaps the helper pill at 650
    // on both system card (frameSize = 140) and zoomed planet (frameSize = 239):
    const oldBottomTheta = MOON_BASE_THETA + (2 * Math.PI) / 3;
    const oldCardR = (140 - MOON_DIAMETER_CARD) / 2;
    const oldCardMoon1 = {
      left: Math.round(oldCardR * (1 + Math.cos(oldBottomTheta))),
      top: Math.round(oldCardR * (1 + Math.sin(oldBottomTheta))),
    };
    expect(isMoonClearOfPill(oldCardMoon1, MOON_DIAMETER_CARD, computeHelperPillRect(140))).toBe(
      false,
    );

    const oldZoomR = (239 - MOON_DIAMETER_ZOOM) / 2;
    const oldZoomMoon1 = {
      left: Math.round(oldZoomR * (1 + Math.cos(oldBottomTheta))),
      top: Math.round(oldZoomR * (1 + Math.sin(oldBottomTheta))),
    };
    expect(isMoonClearOfPill(oldZoomMoon1, MOON_DIAMETER_ZOOM, computeHelperPillRect(239))).toBe(
      false,
    );
  });

  test('keeps 1-6 direct moons clear of the reserved pill and each other at 650 and 1600 (card & zoom)', () => {
    // Every 1..6 count at 650x535 (card 140 & 169, zoom 239) and 1600x960 (card 247 & 320, zoom 664)
    // places ALL n moons with >= 4px clearance from the reserved pill and between every pair of moons.
    const scenarios: Array<{ scale: 'card' | 'zoom'; frameSize: number }> = [
      { scale: 'card', frameSize: 140 },
      { scale: 'card', frameSize: 169 },
      { scale: 'card', frameSize: 247 },
      { scale: 'card', frameSize: 320 },
      { scale: 'zoom', frameSize: 239 },
      { scale: 'zoom', frameSize: 664 },
    ];
    for (const s of scenarios) {
      const pill = computeHelperPillRect(s.frameSize);
      for (let n = 1; n <= 6; n += 1) {
        const layout = layoutPlanetMoons({
          frameSize: s.frameSize,
          scale: s.scale,
          moonCount: n,
          hasHelperPill: true,
        });
        expect(layout.positions).toHaveLength(n);
        for (const p of layout.positions) {
          expect(isMoonClearOfPill(p, layout.diameter, pill)).toBe(true);
        }
        for (let i = 0; i < layout.positions.length; i += 1) {
          for (let j = i + 1; j < layout.positions.length; j += 1) {
            const a = layout.positions[i];
            const b = layout.positions[j];
            expect(a && b ? areMoonsClearOfEachOther(a, b, layout.diameter) : false).toBe(true);
          }
        }
      }
    }
  });

  test('preserves exact default ring angles for 1-10 moons on wide zoom (1600x960)', () => {
    // Wide zoom (1600x960, frame 664): 1..10 moons keep exact default angles unchanged
    for (let n = 1; n <= 10; n += 1) {
      const wide = layoutPlanetMoons({
        frameSize: 664,
        scale: 'zoom',
        moonCount: n,
        hasHelperPill: true,
      });
      expect(wide.mode).toBe('default');
      expect(wide.positions).toHaveLength(n);
      const r = (664 - MOON_DIAMETER_ZOOM) / 2;
      for (let i = 0; i < n; i += 1) {
        const theta = MOON_BASE_THETA + (i * 2 * Math.PI) / n;
        expect(wide.positions[i]?.left).toBe(Math.round(r * (1 + Math.cos(theta))));
        expect(wide.positions[i]?.top).toBe(Math.round(r * (1 + Math.sin(theta))));
      }
    }
  });

  test('uses Strategy B: smallest rotation first, then even open-arc distribution', () => {
    // Strategy B: smallest rotation when full circle can clear (zoom 239 n=3), then open arc (zoom 239 n=5)
    expect(
      layoutPlanetMoons({ frameSize: 239, scale: 'zoom', moonCount: 3, hasHelperPill: true }).mode,
    ).toBe('rotated');
    expect(
      layoutPlanetMoons({ frameSize: 239, scale: 'zoom', moonCount: 5, hasHelperPill: true }).mode,
    ).toBe('arc');
  });

  test('caps 7-10 moons and tight frames only when geometry requires while keeping pill clearance', () => {
    // 7-10 moons: show all that fit with >= 4px clearance; cap only when geometry requires
    const zoom650Ten = layoutPlanetMoons({
      frameSize: 239,
      scale: 'zoom',
      moonCount: 10,
      hasHelperPill: true,
    });
    expect(zoom650Ten.positions.length).toBe(8);
    expect(zoom650Ten.mode).toBe('arc');
    for (const p of zoom650Ten.positions) {
      expect(isMoonClearOfPill(p, zoom650Ten.diameter, computeHelperPillRect(239))).toBe(true);
    }

    const cardMinSix = layoutPlanetMoons({
      frameSize: 120,
      scale: 'card',
      moonCount: 6,
      hasHelperPill: true,
    });
    expect(cardMinSix.positions.length).toBe(5);
    expect(cardMinSix.mode).toBe('arc');
  });

  test('breaks rotation-step ties counter-clockwise (-absDelta) deterministically (G3)', () => {
    // Survivor G3: when both -absDelta and +absDelta clear at the same rotation step
    // (card frame 318, n=3 ties at 26.0deg), counter-clockwise (-absDelta) wins deterministically.
    const tieLayout = layoutPlanetMoons({
      frameSize: 318,
      scale: 'card',
      moonCount: 3,
      hasHelperPill: true,
    });
    expect(tieLayout.mode).toBe('rotated');
    expect(tieLayout.positions[0]?.left).toBe(210);
    expect(tieLayout.positions[0]?.top).toBe(15);
    expect((tieLayout.positions[0]?.theta ?? 0) < MOON_BASE_THETA).toBe(true);
  });
});

describe('selectOrbitalMoons', () => {
  const items = [
    { id: 'm1', blocked: false },
    { id: 'm2', blocked: false },
    { id: 'm3', blocked: true },
    { id: 'm4', blocked: false },
    { id: 'm5', blocked: true },
    { id: 'm6', blocked: false },
  ];

  test('preserves selected first, then blocked/waiting priority, in original order under cap', () => {
    expect(
      selectOrbitalMoons(
        items,
        3,
        (m) => m.blocked,
        (m) => m.id === 'm6',
      ).map((m) => m.id),
    ).toEqual(['m3', 'm5', 'm6']);
  });

  test('never exceeds the geometric cap even when priority items outnumber it', () => {
    expect(
      selectOrbitalMoons(
        items,
        2,
        () => true,
        (m) => m.id === 'm4',
      ).map((m) => m.id),
    ).toEqual(['m1', 'm4']);
  });
});

describe('layoutPlanetMoons cache', () => {
  test('returns identical deeply frozen layout for equivalent normalized keys', () => {
    const first = layoutPlanetMoons({ frameSize: 239.2, scale: 'zoom', moonCount: 5 });
    const second = layoutPlanetMoons({
      frameSize: 239.4,
      scale: 'zoom',
      moonCount: 5,
      hasHelperPill: true,
    });
    expect(second).toBe(first);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.positions)).toBe(true);
    expect(Object.isFrozen(first.positions[0])).toBe(true);
    expect(Object.isFrozen(first.pillRect)).toBe(true);
  });

  test('distinguishes scale, hasHelperPill, moonCount, and frameSize in the cache key', () => {
    const card250 = layoutPlanetMoons({ frameSize: 250, scale: 'card', moonCount: 3 });
    const zoom250 = layoutPlanetMoons({ frameSize: 250, scale: 'zoom', moonCount: 3 });
    expect(card250).not.toBe(zoom250);
    expect(card250.diameter).toBe(26);
    expect(zoom250.diameter).toBe(46);
    expect(card250.positions).not.toEqual(zoom250.positions);

    const zoom251 = layoutPlanetMoons({ frameSize: 251, scale: 'zoom', moonCount: 3 });
    const card251 = layoutPlanetMoons({ frameSize: 251, scale: 'card', moonCount: 3 });
    expect(zoom251).not.toBe(card251);
    expect(zoom251.diameter).toBe(46);
    expect(card251.diameter).toBe(26);
    expect(zoom251.positions).not.toEqual(card251.positions);

    const withPill140 = layoutPlanetMoons({
      frameSize: 140,
      scale: 'card',
      moonCount: 3,
      hasHelperPill: true,
    });
    const noPill140 = layoutPlanetMoons({
      frameSize: 140,
      scale: 'card',
      moonCount: 3,
      hasHelperPill: false,
    });
    expect(withPill140).not.toBe(noPill140);
    expect(withPill140.pillRect).not.toBeNull();
    expect(noPill140.pillRect).toBeNull();
    expect(withPill140.mode).toBe('rotated');
    expect(noPill140.mode).toBe('default');
    expect(withPill140.positions).not.toEqual(noPill140.positions);

    const noPill141 = layoutPlanetMoons({
      frameSize: 141,
      scale: 'card',
      moonCount: 3,
      hasHelperPill: false,
    });
    const withPill141 = layoutPlanetMoons({
      frameSize: 141,
      scale: 'card',
      moonCount: 3,
      hasHelperPill: true,
    });
    expect(noPill141).not.toBe(withPill141);
    expect(noPill141.pillRect).toBeNull();
    expect(withPill141.pillRect).not.toBeNull();
    expect(noPill141.mode).toBe('default');
    expect(withPill141.mode).toBe('rotated');
    expect(noPill141.positions).not.toEqual(withPill141.positions);

    const countTwo = layoutPlanetMoons({ frameSize: 260, scale: 'zoom', moonCount: 2 });
    const countThree = layoutPlanetMoons({ frameSize: 260, scale: 'zoom', moonCount: 3 });
    expect(countTwo).not.toBe(countThree);
    expect(countTwo.positions).toHaveLength(2);
    expect(countThree.positions).toHaveLength(3);

    const frame265 = layoutPlanetMoons({ frameSize: 265, scale: 'zoom', moonCount: 3 });
    expect(countThree).not.toBe(frame265);
    expect(countThree.positions).not.toEqual(frame265.positions);
  });

  test('evicts oldest entries to stay within MOON_LAYOUT_CACHE_MAX', () => {
    for (let f = 200; f < 200 + MOON_LAYOUT_CACHE_MAX + 50; f += 1) {
      layoutPlanetMoons({ frameSize: f, scale: 'zoom', moonCount: 4, hasHelperPill: true });
    }
    expect(planetMoonLayoutCacheSize()).toBe(MOON_LAYOUT_CACHE_MAX);
  });
});
