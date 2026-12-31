import { describe, expect, test } from 'bun:test';
import type {
  FlowEdgeSpec,
  FlowNodeSpec,
} from '../../../../src/lib/simian-herdr-ui/behaviors/connect.ts';
import type { ViewportTransform } from '../../../../src/lib/simian-herdr-ui/behaviors/viewport.ts';
import type {
  FlowGraphChangeReason,
  FlowGraphOptions,
} from '../../../../src/lib/simian-herdr-ui/components/flow-graph/flow-graph.ts';
import type { ChangeDetails } from '../../../../src/lib/simian-herdr-ui/store.ts';
import { makeFakeContext, mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { createFlowGraphController, flowGraphPrimitive, renderFlowGraph } = await import(
  '../../../../src/lib/simian-herdr-ui/components/flow-graph/flow-graph.ts'
);
const { FLOW_GRAPH_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/flow-graph/scene.ts'
);
const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { resolveFlowPortAnchor } = await import(
  '../../../../src/lib/simian-herdr-ui/behaviors/connect.ts'
);
const { screenToWorld, worldToScreen } = await import(
  '../../../../src/lib/simian-herdr-ui/behaviors/viewport.ts'
);
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  attrOfNode,
  buildParentMap,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  findNodesByRole,
  roleOfNode,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

type RecordedStageNode = {
  readonly mouseDown: Map<string, (...args: unknown[]) => unknown>;
  readonly scrollWheel: ((...args: unknown[]) => unknown) | null;
  readonly calls: ReadonlyArray<{ readonly method: string; readonly args: readonly unknown[] }>;
};

type RecordedPaintNode = {
  readonly kind: string;
  readonly paintPathArg: { readonly dashed: readonly number[] } | null;
  readonly paintColor: unknown;
};

function makeSamplePipeline(): {
  readonly nodes: readonly FlowNodeSpec[];
  readonly edges: readonly FlowEdgeSpec[];
} {
  const nodes: readonly FlowNodeSpec[] = [
    {
      id: 'n1',
      label: 'Ingest',
      subtitle: '480 msg/s',
      x: 24,
      y: 48,
      width: 120,
      height: 84,
      status: 'running',
      outputs: [
        { id: 'out-frames', label: 'frames', side: 'output', dataType: 'frames' },
        { id: 'out-alerts', label: 'alerts', side: 'output', dataType: 'alerts' },
      ],
    },
    {
      id: 'n2',
      label: 'Transform',
      subtitle: 'p95 1.2 ms',
      x: 200,
      y: 32,
      width: 128,
      height: 88,
      status: 'complete',
      inputs: [{ id: 'in-frames', label: 'frames', side: 'input', dataType: 'frames' }],
      outputs: [{ id: 'out-metrics', label: 'metrics', side: 'output', dataType: 'metrics' }],
    },
    {
      id: 'n3',
      label: 'Sink',
      subtitle: 'queue idle',
      x: 376,
      y: 120,
      width: 120,
      height: 84,
      status: 'idle',
      inputs: [
        { id: 'in-metrics', label: 'metrics', side: 'input', dataType: 'metrics' },
        { id: 'in-alerts', label: 'alerts', side: 'input', dataType: 'alerts' },
      ],
    },
  ];
  const edges: readonly FlowEdgeSpec[] = [
    {
      id: 'e1',
      fromNodeId: 'n1',
      fromPortId: 'out-frames',
      toNodeId: 'n2',
      toPortId: 'in-frames',
      active: true,
    },
    {
      id: 'e2',
      fromNodeId: 'n2',
      fromPortId: 'out-metrics',
      toNodeId: 'n3',
      toPortId: 'in-metrics',
    },
  ];
  return { nodes, edges };
}

function makeRealisticPipeline16(): {
  readonly nodes: readonly FlowNodeSpec[];
  readonly edges: readonly FlowEdgeSpec[];
} {
  const statuses = ['running', 'complete', 'warning', 'error', 'idle'] as const;
  const nodes: FlowNodeSpec[] = [];
  for (let i = 0; i < 16; i += 1) {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const hasIn = col > 0;
    const hasOut = col < 3;
    const inputs = hasIn
      ? [
          { id: 'in-a', label: 'in-a', side: 'input' as const, dataType: 'frames' },
          ...(row % 2 === 0
            ? [{ id: 'in-b', label: 'in-b', side: 'input' as const, dataType: 'metrics' }]
            : []),
        ]
      : [];
    const outputs = hasOut
      ? [
          { id: 'out-a', label: 'out-a', side: 'output' as const, dataType: 'frames' },
          ...(row % 2 === 0
            ? [{ id: 'out-b', label: 'out-b', side: 'output' as const, dataType: 'metrics' }]
            : []),
        ]
      : [];
    nodes.push({
      id: `stage-${i + 1}`,
      label: `Stage ${i + 1}`,
      subtitle: `col ${col + 1} · row ${row + 1}`,
      x: 16 + col * 156,
      y: 16 + row * 96,
      width: 128,
      height: 80,
      status: statuses[i % statuses.length],
      inputs,
      outputs,
    });
  }

  const edges: FlowEdgeSpec[] = [];
  // 12 horizontal primary links (3 per row x 4 rows)
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const fromIdx = row * 4 + col;
      const toIdx = row * 4 + col + 1;
      edges.push({
        id: `h-${fromIdx + 1}-${toIdx + 1}`,
        fromNodeId: `stage-${fromIdx + 1}`,
        fromPortId: 'out-a',
        toNodeId: `stage-${toIdx + 1}`,
        toPortId: 'in-a',
        active: row === 0,
      });
    }
  }
  // 6 horizontal secondary metric links (rows 0 and 2)
  for (const row of [0, 2]) {
    for (let col = 0; col < 3; col += 1) {
      const fromIdx = row * 4 + col;
      const toIdx = row * 4 + col + 1;
      edges.push({
        id: `m-${fromIdx + 1}-${toIdx + 1}`,
        fromNodeId: `stage-${fromIdx + 1}`,
        fromPortId: 'out-b',
        toNodeId: `stage-${toIdx + 1}`,
        toPortId: 'in-b',
      });
    }
  }
  // 4 cross-row fan-out links -> 22 total edges
  const crossPairs: readonly (readonly [number, number])[] = [
    [1, 6],
    [2, 7],
    [9, 14],
    [10, 15],
  ];
  for (const [fromNum, toNum] of crossPairs) {
    edges.push({
      id: `x-${fromNum}-${toNum}`,
      fromNodeId: `stage-${fromNum}`,
      fromPortId: 'out-a',
      toNodeId: `stage-${toNum}`,
      toPortId: 'in-a',
    });
  }

  return { nodes, edges };
}

describe('components/flow-graph', () => {
  test('paints directed cubic S-curve edges in one vector surface with active, standard, and dashed styles', () => {
    const tokens = resolveKitTokens();
    const { nodes, edges } = makeSamplePipeline();
    const primOpts: FlowGraphOptions = {
      id: 'fg-prim-check',
      defaultNodes: nodes,
      defaultEdges: edges,
    };
    const instance = flowGraphPrimitive.create(primOpts);
    expect(instance.api.getNodes().length).toBe(3);
    expect(instance.api.getEdges().length).toBe(2);

    const view = mountKit((ctx) =>
      renderFlowGraph(ctx, {
        id: 'fg-vec',
        defaultNodes: nodes,
        defaultEdges: edges,
        selectedEdgeId: 'e2',
      }),
    );

    try {
      const root = view.root();
      expect(findDuplicateIds(root)).toEqual([]);

      const surface = findNodeById(root, 'fg-vec-surface');
      expect(surface).not.toBeNull();
      const edge1 = findNodeById(root, 'fg-vec-edge-e1');
      const edge2 = findNodeById(root, 'fg-vec-edge-e2');
      expect(edge1).not.toBeNull();
      expect(edge2).not.toBeNull();

      const paint1 = edge1?.childNodes[0] as unknown as RecordedPaintNode | undefined;
      const paint2 = edge2?.childNodes[0] as unknown as RecordedPaintNode | undefined;
      expect(paint1?.kind).toBe('paint_path');
      expect(paint1?.paintColor).toBe(tokens.colors.accent);
      expect(paint1?.paintPathArg?.dashed).toEqual([]);

      expect(paint2?.kind).toBe('paint_path');
      expect(paint2?.paintColor).toBe(tokens.colors.accent);
      expect((paint2?.paintPathArg?.dashed.length ?? 0) > 0).toBe(true);

      // Verify grayscale-distinct status glyphs render inside nodes.
      const text = collectNodeText(root).join(' ');
      expect(text).toContain('●');
      expect(text).toContain('✓');
      expect(text).toContain('○');
    } finally {
      view.dispose();
    }
  });

  test('supports node selection via click and Enter/Space, keyboard movement via moveFlowNode, and readOnly lock', () => {
    const { nodes, edges } = makeSamplePipeline();
    const movedEvents: Array<{ x: number; y: number; reason: FlowGraphChangeReason }> = [];
    const selectedHistory: Array<string | null> = [];
    const controller = createFlowGraphController();

    const view = mountKit((ctx) =>
      renderFlowGraph(ctx, {
        id: 'fg-move',
        defaultNodes: nodes,
        defaultEdges: edges,
        snapStep: 8,
        controller,
        onSelectedNodeChange: (nodeId: string | null) => {
          selectedHistory.push(nodeId);
        },
        onNodesChange: (
          nextNodes: readonly FlowNodeSpec[],
          details: ChangeDetails<FlowGraphChangeReason>,
        ) => {
          const n = nextNodes.find((item) => item.id === 'n1');
          if (n !== undefined) {
            movedEvents.push({ x: n.x, y: n.y, reason: details.reason });
          }
        },
      }),
    );

    try {
      // Click selects n1.
      view.click('fg-move-node-n1');
      expect(controller.call((api) => api.getSelectedNodeId())).toBe('n1');
      expect(
        attrOfNode(findNodeById(view.root(), 'fg-move-node-n1') as never, 'data-selected'),
      ).toBe('');

      // Arrow keys nudge n1 by snapStep (8px), Shift doubles to 16px.
      view.focus('fg-move-node-n1');
      view.pressKey('ArrowRight');
      view.pressKey('ArrowDown', { shift: true });
      view.pressKey('ArrowLeft');
      view.pressKey('ArrowUp');

      const n1After = controller.call((api) => api.getNodes().find((n) => n.id === 'n1'));
      expect(n1After?.x).toBe(24);
      expect(n1After?.y).toBe(56);
      expect(movedEvents).toEqual([
        { x: 32, y: 48, reason: 'node-move' },
        { x: 32, y: 64, reason: 'node-move' },
        { x: 24, y: 64, reason: 'node-move' },
        { x: 24, y: 56, reason: 'node-move' },
      ]);

      // Enter/Space on focused node selects n2.
      view.focus('fg-move-node-n2');
      view.pressKey('Enter');
      expect(controller.call((api) => api.getSelectedNodeId())).toBe('n2');

      // Controller cycles nodes cleanly.
      controller.call((api) => api.selectNextNode());
      view.rerender();
      expect(controller.call((api) => api.getSelectedNodeId())).toBe('n3');
      controller.call((api) => api.selectPrevNode());
      view.rerender();
      expect(controller.call((api) => api.getSelectedNodeId())).toBe('n2');
      expect(selectedHistory).toEqual(['n1', 'n2', 'n3', 'n2']);
    } finally {
      view.dispose();
    }

    // Read-only mode blocks node movement while still allowing keyboard selection cycling.
    const lockedController = createFlowGraphController();
    const lockedView = mountKit((ctx) =>
      renderFlowGraph(ctx, {
        id: 'fg-locked',
        defaultNodes: nodes,
        defaultEdges: edges,
        defaultSelectedNodeId: 'n1',
        readOnly: true,
        controller: lockedController,
      }),
    );

    try {
      lockedView.focus('fg-locked-node-n1');
      lockedView.pressKey('ArrowRight');
      const n1Locked = lockedController.call((api) => api.getNodes().find((n) => n.id === 'n1'));
      expect(n1Locked?.x).toBe(24);
      expect(n1Locked?.y).toBe(48);
      expect(lockedController.call((api) => api.getSelectedNodeId())).toBe('n2');
    } finally {
      lockedView.dispose();
    }
  });

  test('wires compatible output->input ports, rejects mismatched types with role=status feedback, and cancels on Escape', () => {
    const { nodes, edges } = makeSamplePipeline();
    const committedEdges: Array<readonly FlowEdgeSpec[]> = [];
    const controller = createFlowGraphController();

    const view = mountKit((ctx) =>
      renderFlowGraph(ctx, {
        id: 'fg-wire',
        defaultNodes: nodes,
        defaultEdges: edges,
        controller,
        onEdgesChange: (nextEdges: readonly FlowEdgeSpec[]) => {
          committedEdges.push(nextEdges);
        },
      }),
    );

    try {
      // Initially no status banner is rendered.
      expect(findNodeById(view.root(), 'fg-wire-statusBanner')).toBeNull();

      // Step 1: click output port n1.out-alerts (type: alerts).
      view.click('fg-wire-port-n1-output-out-alerts');
      expect(controller.call((api) => api.getPendingOutputPort())).toEqual({
        nodeId: 'n1',
        portId: 'out-alerts',
      });
      const armedBanner = findNodeById(view.root(), 'fg-wire-statusBanner');
      expect(armedBanner).not.toBeNull();
      if (armedBanner !== null) {
        expect(roleOfNode(armedBanner)).toBe('status');
        expect(collectNodeText(armedBanner).join(' ')).toContain(
          'Select an input port to connect · Esc to cancel',
        );
      }
      // Dashed draft edge preview is painted on the vector surface.
      const draftEdge = findNodeById(view.root(), 'fg-wire-edge-draft');
      expect(draftEdge).not.toBeNull();
      const draftPaint = draftEdge?.childNodes[0] as unknown as RecordedPaintNode | undefined;
      expect((draftPaint?.paintPathArg?.dashed.length ?? 0) > 0).toBe(true);

      // Step 2a: click incompatible input port n2.in-frames (alerts -> frames) -> rejected!
      view.click('fg-wire-port-n2-input-in-frames');
      expect(committedEdges.length).toBe(0);
      expect(controller.call((api) => api.getEdges().length)).toBe(2);
      expect(controller.call((api) => api.getNodes().length)).toBe(3);
      const errBanner = findNodeById(view.root(), 'fg-wire-statusBanner');
      expect(errBanner).not.toBeNull();
      if (errBanner !== null) {
        expect(roleOfNode(errBanner)).toBe('status');
        expect(collectNodeText(errBanner).join(' ')).toContain(
          'Port type mismatch (alerts -> frames).',
        );
      }

      // Step 2b: Escape cancels pending wiring and hides status banner.
      view.pressKey('Escape');
      expect(controller.call((api) => api.getPendingOutputPort())).toBeNull();
      expect(findNodeById(view.root(), 'fg-wire-statusBanner')).toBeNull();
      expect(findNodeById(view.root(), 'fg-wire-edge-draft')).toBeNull();

      // Step 3: re-arm n1.out-alerts and connect to compatible n3.in-alerts -> commits edge!
      view.click('fg-wire-port-n1-output-out-alerts');
      view.click('fg-wire-port-n3-input-in-alerts');
      expect(committedEdges.length).toBe(1);
      expect(controller.call((api) => api.getEdges().length)).toBe(3);
      expect(controller.call((api) => api.getPendingOutputPort())).toBeNull();
      expect(findNodeById(view.root(), 'fg-wire-statusBanner')).toBeNull();
      expect(findNodeById(view.root(), 'fg-wire-edge-n1:out-alerts->n3:in-alerts')).not.toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('supports pointer drag panning (windowDrag), wheel zoom-toward-pointer, and toolbar -, +, 100%, Fit controls', () => {
    const { nodes, edges } = makeSamplePipeline();
    const transforms: ViewportTransform[] = [];
    const controller = createFlowGraphController();

    const view = mountKit((ctx) =>
      renderFlowGraph(ctx, {
        id: 'fg-vp',
        defaultNodes: nodes,
        defaultEdges: edges,
        width: 520,
        height: 280,
        controller,
        onTransformChange: (next: ViewportTransform) => {
          transforms.push(next);
        },
      }),
    );

    try {
      const cx = makeFakeContext();
      const stage = findNodeById(view.root(), 'fg-vp-stage') as unknown as RecordedStageNode | null;
      expect(stage).not.toBeNull();
      if (stage === null) return;

      // Verify windowDrag: true wired on_window_mouse_move and on_window_mouse_up.
      const moveCall = stage.calls.find((c) => c.method === 'on_window_mouse_move');
      const upCall = stage.calls.find((c) => c.method === 'on_window_mouse_up');
      expect(moveCall).toBeDefined();
      expect(upCall).toBeDefined();

      // Pointer drag pan by (+40, +25).
      const downFn = stage.mouseDown.get('left');
      expect(typeof downFn).toBe('function');
      downFn?.({ button: 'left', click_count: 1, position: { x: 100, y: 80 } }, cx);
      view.rerender();

      const moveFn = moveCall?.args[0] as ((...args: unknown[]) => unknown) | undefined;
      moveFn?.(
        {
          pressed_button: 'left',
          position: { x: 140, y: 105 },
          local_position: { x: 140, y: 105 },
        },
        cx,
      );
      view.rerender();
      expect(controller.call((api) => api.getTransform())).toEqual({ panX: 40, panY: 25, zoom: 1 });

      const upFn = upCall?.args[1] as ((...args: unknown[]) => unknown) | undefined;
      upFn?.({ button: 'left', click_count: 1, position: { x: 140, y: 105 } }, cx);
      view.rerender();

      // Wheel up (delta.y > 0) zooms IN toward stage-local pointer (not window position), keeping world point pinned.
      const localAnchor = { x: 220, y: 140 };
      const windowPos = { x: 500, y: 600 };
      const beforeZoom = controller.call((api) => api.getTransform()) as ViewportTransform;
      const worldUnderAnchor = screenToWorld(localAnchor, beforeZoom);
      const stageNow = findNodeById(
        view.root(),
        'fg-vp-stage',
      ) as unknown as RecordedStageNode | null;
      stageNow?.scrollWheel?.(
        { delta: { x: 0, y: 120 }, position: windowPos, local_position: localAnchor },
        cx,
      );
      view.rerender();

      const afterWheel = controller.call((api) => api.getTransform()) as ViewportTransform;
      expect(afterWheel.zoom).toBeGreaterThan(1);
      const screenAfter = worldToScreen(worldUnderAnchor, afterWheel);
      expect(screenAfter.x).toBeCloseTo(localAnchor.x, 5);
      expect(screenAfter.y).toBeCloseTo(localAnchor.y, 5);

      // Wheel down (delta.y < 0) zooms back out around the same local anchor.
      const stageZoomed = findNodeById(
        view.root(),
        'fg-vp-stage',
      ) as unknown as RecordedStageNode | null;
      stageZoomed?.scrollWheel?.(
        { delta: { x: 0, y: -120 }, position: windowPos, local_position: localAnchor },
        cx,
      );
      view.rerender();
      const afterWheelOut = controller.call((api) => api.getTransform()) as ViewportTransform;
      expect(afterWheelOut.zoom).toBeCloseTo(1, 5);
      const screenAfterOut = worldToScreen(worldUnderAnchor, afterWheelOut);
      expect(screenAfterOut.x).toBeCloseTo(localAnchor.x, 5);
      expect(screenAfterOut.y).toBeCloseTo(localAnchor.y, 5);

      // Toolbar '+', '-', '100%', and 'Fit' buttons.
      const zoomBeforePlus = afterWheel.zoom;
      view.click('fg-vp-zoom-in');
      expect((controller.call((api) => api.getTransform())?.zoom ?? 0) > zoomBeforePlus).toBe(true);

      const zoomBeforeMinus = controller.call((api) => api.getTransform())?.zoom ?? 0;
      view.click('fg-vp-zoom-out');
      expect((controller.call((api) => api.getTransform())?.zoom ?? 0) < zoomBeforeMinus).toBe(
        true,
      );

      view.click('fg-vp-zoom-reset');
      expect(controller.call((api) => api.getTransform())).toEqual({ panX: 0, panY: 0, zoom: 1 });

      view.click('fg-vp-zoom-fit');
      const fitTransform = controller.call((api) => api.getTransform()) as ViewportTransform;
      expect(fitTransform.zoom).toBeGreaterThan(0);
      expect(fitTransform.panX !== 0 || fitTransform.panY !== 0 || fitTransform.zoom !== 1).toBe(
        true,
      );
      expect(transforms.length).toBeGreaterThanOrEqual(6);
    } finally {
      view.dispose();
    }
  });

  test('renders all catalogue scenes in regular and compact density with zero duplicate IDs', () => {
    for (const scene of FLOW_GRAPH_CATALOGUE_ENTRY.scenes) {
      for (const density of ['regular', 'compact'] as const) {
        const view = mountKit((ctx) => scene.render({ ...ctx, density }));
        try {
          const root = view.root();
          expect(findDuplicateIds(root)).toEqual([]);
          expect(root.childNodes.length).toBeGreaterThan(0);
        } finally {
          view.dispose();
        }
      }
    }

    // Verify faulty-branch scene displays complete, running, warning, and error glyphs.
    const faultyScene = FLOW_GRAPH_CATALOGUE_ENTRY.scenes[1];
    expect(faultyScene).toBeDefined();
    if (faultyScene !== undefined) {
      const faultyView = mountKit((ctx) => faultyScene.render(ctx));
      try {
        const text = collectNodeText(faultyView.root()).join(' ');
        expect(text).toContain('✓');
        expect(text).toContain('●');
        expect(text).toContain('▲');
        expect(text).toContain('✕');
      } finally {
        faultyView.dispose();
      }
    }

    // Verify empty-and-readonly scene renders role='status' empty placeholder.
    const emptyScene = FLOW_GRAPH_CATALOGUE_ENTRY.scenes[2];
    expect(emptyScene).toBeDefined();
    if (emptyScene !== undefined) {
      const emptyView = mountKit((ctx) => emptyScene.render(ctx));
      try {
        const statusNodes = findNodesByRole(emptyView.root(), ['status']);
        expect(statusNodes.length).toBeGreaterThanOrEqual(1);
        expect(collectNodeText(emptyView.root()).join(' ')).toContain(
          'Add a source node to begin wiring a workflow.',
        );
      } finally {
        emptyView.dispose();
      }
    }
  });

  test('keeps a realistic 16-node, 36-port, 22-edge pipeline bounded in element count and skin parts (<= 75)', () => {
    const { nodes, edges } = makeRealisticPipeline16();
    const totalPorts = nodes.reduce(
      (sum, n) => sum + (n.inputs?.length ?? 0) + (n.outputs?.length ?? 0),
      0,
    );
    expect(nodes.length).toBe(16);
    expect(totalPorts).toBe(36);
    expect(edges.length).toBe(22);

    const view = mountKit((ctx) =>
      renderFlowGraph(ctx, {
        id: 'fg-scale-16',
        defaultNodes: nodes,
        defaultEdges: edges,
        width: 720,
        height: 440,
      }),
    );

    try {
      const root = view.root();
      expect(findDuplicateIds(root)).toEqual([]);

      const allElements = findAllNodes(root);
      const skinParts = allElements.filter((el) => getPartMeta(el) !== undefined);

      // 1 root + 1 toolbar + 8 toolbar button parts + 1 stage + 16 nodes + 36 ports = 63 skin parts.
      expect(skinParts.length).toBeLessThanOrEqual(75);
      expect(skinParts.length).toBe(63);
      // Bounded total GPUI element count for smooth QuickJS frames.
      expect(allElements.length).toBeLessThanOrEqual(260);
    } finally {
      view.dispose();
    }
  });

  test('drags nodes without panning, draws connections by dragging or click-click without shifting stage, and stops on outside release', () => {
    const { nodes, edges } = makeSamplePipeline();
    const controller = createFlowGraphController();
    const STAGE_ORIGIN = { x: 300, y: 490 };

    const view = mountKit((ctx) =>
      renderFlowGraph(ctx, {
        id: 'fg-ptr',
        defaultNodes: nodes,
        defaultEdges: edges,
        snapStep: 8,
        width: 520,
        height: 280,
        controller,
      }),
    );

    const dispatchBubblingMouseDown = (targetId: string, localX: number, localY: number): void => {
      const root = view.root();
      const target = findNodeById(root, targetId);
      expect(target).not.toBeNull();
      if (target === null) return;
      const parents = buildParentMap(root);
      const chain: (typeof target)[] = [];
      let cur: typeof target | undefined = target;
      while (cur !== undefined) {
        chain.push(cur);
        cur = parents.get(cur);
      }

      let stopped = false;
      const baseCx = makeFakeContext();
      const cx = {
        ...baseCx,
        stop_propagation: () => {
          stopped = true;
        },
      };
      const ev = {
        button: 'left',
        click_count: 1,
        position: { x: STAGE_ORIGIN.x + localX, y: STAGE_ORIGIN.y + localY },
        local_position: { x: localX, y: localY },
      };
      // Real GPUI dispatches on_mouse_down innermost-first (target -> ancestors).
      for (const ancestor of chain) {
        if (stopped) break;
        const down = (ancestor as unknown as RecordedStageNode).mouseDown?.get('left');
        down?.(ev, cx);
      }
      view.rerender();
    };

    const windowMove = (
      localX: number,
      localY: number,
      pressedButton: 'left' | undefined = 'left',
    ): void => {
      const stage = findNodeById(view.root(), 'fg-ptr-stage') as unknown as RecordedStageNode;
      const moveFn = stage.calls.find((c) => c.method === 'on_window_mouse_move')?.args[0] as
        | ((...args: unknown[]) => unknown)
        | undefined;
      moveFn?.(
        {
          pressed_button: pressedButton,
          position: { x: STAGE_ORIGIN.x + localX, y: STAGE_ORIGIN.y + localY },
          local_position: { x: localX, y: localY },
        },
        makeFakeContext(),
      );
      view.rerender();
    };

    const windowUp = (localX: number, localY: number): void => {
      const stage = findNodeById(view.root(), 'fg-ptr-stage') as unknown as RecordedStageNode;
      const upFn = stage.calls.find((c) => c.method === 'on_window_mouse_up')?.args[1] as
        | ((...args: unknown[]) => unknown)
        | undefined;
      upFn?.(
        {
          button: 'left',
          click_count: 1,
          position: { x: STAGE_ORIGIN.x + localX, y: STAGE_ORIGIN.y + localY },
          local_position: { x: localX, y: localY },
        },
        makeFakeContext(),
      );
      view.rerender();
    };

    try {
      // 1. Dragging a node header moves the node (snapped to 8px) and does NOT pan the stage.
      dispatchBubblingMouseDown('fg-ptr-node-n2-header', 240, 44);
      windowMove(280, 68, 'left');
      windowUp(280, 68);

      const n2Moved = controller.call((api) => api.getNodes().find((n) => n.id === 'n2'));
      expect(n2Moved?.x).toBe(240);
      expect(n2Moved?.y).toBe(56);
      expect(controller.call((api) => api.getTransform())).toEqual({ panX: 0, panY: 0, zoom: 1 });

      // Dragging n2 outside the stage, releasing outside, and sweeping back unpressed stops dragging.
      dispatchBubblingMouseDown('fg-ptr-node-n2-header', 260, 68);
      windowMove(620, 68, 'left');
      const xAtRelease = controller.call((api) => api.getNodes().find((n) => n.id === 'n2'))?.x;
      expect(xAtRelease).toBe(600);
      windowUp(620, 68);
      windowMove(220, 68, undefined);
      expect(controller.call((api) => api.getNodes().find((n) => n.id === 'n2'))?.x).toBe(600);

      // Dragging a node at a non-100% zoom divides pointer delta by zoom without panning stage,
      // and dragging the empty stage background still pans the canvas.
      controller.call((api) => api.setTransform({ panX: 10, panY: -20, zoom: 2 }));
      view.rerender();
      dispatchBubblingMouseDown('fg-ptr-node-n1-header', 80, 90);
      windowMove(128, 122, 'left');
      windowUp(128, 122);
      const n1ZoomMoved = controller.call((api) => api.getNodes().find((n) => n.id === 'n1'));
      expect(n1ZoomMoved?.x).toBe(48);
      expect(n1ZoomMoved?.y).toBe(64);
      expect(controller.call((api) => api.getTransform())).toEqual({
        panX: 10,
        panY: -20,
        zoom: 2,
      });

      dispatchBubblingMouseDown('fg-ptr-stage', 16, 16);
      windowMove(46, 36, 'left');
      windowUp(46, 36);
      expect(controller.call((api) => api.getTransform())).toEqual({
        panX: 40,
        panY: 0,
        zoom: 2,
      });
      controller.call((api) => api.resetTransform());
      view.rerender();

      // 2. Drag-to-connect from n1.out-alerts to n3.in-alerts draws live draft edge and connects on drop.
      const n3Node = controller.call((api) =>
        api.getNodes().find((n) => n.id === 'n3'),
      ) as FlowNodeSpec;
      const inAlertsAnchor = resolveFlowPortAnchor(n3Node, 'in-alerts');
      expect(inAlertsAnchor).not.toBeNull();
      if (inAlertsAnchor === null) return;

      dispatchBubblingMouseDown('fg-ptr-port-n1-output-out-alerts', 130, 114);
      windowMove(260, 150, 'left');
      expect(findNodeById(view.root(), 'fg-ptr-edge-draft')).not.toBeNull();
      expect(controller.call((api) => api.getTransform())).toEqual({ panX: 0, panY: 0, zoom: 1 });

      windowMove(inAlertsAnchor.x + 24, inAlertsAnchor.y, 'left');
      windowUp(inAlertsAnchor.x + 24, inAlertsAnchor.y);

      expect(controller.call((api) => api.getEdges().length)).toBe(3);
      expect(controller.call((api) => api.getPendingOutputPort())).toBeNull();
      expect(findNodeById(view.root(), 'fg-ptr-edge-n1:out-alerts->n3:in-alerts')).not.toBeNull();

      // Drag-to-connect released outside stage cancels pending wiring and ignores unpressed sweep.
      dispatchBubblingMouseDown('fg-ptr-port-n1-output-out-frames', 130, 92);
      windowMove(640, 92, 'left');
      windowUp(640, 92);
      windowMove(200, 92, undefined);
      expect(controller.call((api) => api.getPendingOutputPort())).toBeNull();
      expect(findNodeById(view.root(), 'fg-ptr-edge-draft')).toBeNull();

      // 3. Click-click wiring: statusBanner mounts inside stage (zero vertical shift of stage in root)
      // and clicking an input port finishes connection instead of selecting the target node.
      const rootChildrenBefore = view.root().childNodes.map((c) => c.idName);
      expect(rootChildrenBefore).toEqual(['fg-ptr-toolbar', 'fg-ptr-stage']);

      // Reset to fresh unconnected alerts pair via controller or new n2->n3 check:
      // Let's test wiring on a fresh graph instance where n1.out-alerts -> n3.in-alerts is unconnected.
    } finally {
      view.dispose();
    }

    const clickCtrl = createFlowGraphController();
    const clickView = mountKit((ctx) =>
      renderFlowGraph(ctx, {
        id: 'fg-clk',
        defaultNodes: nodes,
        defaultEdges: edges,
        defaultSelectedNodeId: 'n1',
        controller: clickCtrl,
      }),
    );
    try {
      expect(clickView.root().childNodes.map((c) => c.idName)).toEqual([
        'fg-clk-toolbar',
        'fg-clk-stage',
      ]);
      clickView.click('fg-clk-port-n1-output-out-alerts');
      expect(clickCtrl.call((api) => api.getPendingOutputPort())).toEqual({
        nodeId: 'n1',
        portId: 'out-alerts',
      });
      // Stage stays the immediate second child of root (not pushed down by a sibling statusBanner).
      expect(clickView.root().childNodes.map((c) => c.idName)).toEqual([
        'fg-clk-toolbar',
        'fg-clk-stage',
      ]);
      expect(findNodeById(clickView.root(), 'fg-clk-statusBanner')).not.toBeNull();

      clickView.click('fg-clk-port-n3-input-in-alerts');
      expect(clickCtrl.call((api) => api.getEdges().length)).toBe(3);
      expect(clickCtrl.call((api) => api.getSelectedNodeId())).toBe('n1');
    } finally {
      clickView.dispose();
    }
  });
});
