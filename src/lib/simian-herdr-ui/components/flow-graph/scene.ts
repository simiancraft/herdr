/**
 * Kitchen-sink catalogue scenes for the `flow-graph` component.
 *
 * Precomputes all node and edge arrays at module scope so repeat renders avoid
 * allocating scene fixtures on each frame.
 */

import { v_flex } from 'gpui-base';
import { resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { FlowEdgeSpec, FlowNodeSpec } from '../../behaviors/connect.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderFlowGraph } from './flow-graph.ts';

const TELEMETRY_PIPELINE_NODES: readonly FlowNodeSpec[] = [
  {
    id: 'ingest',
    label: 'Frame Ingest',
    subtitle: '480 msg/s',
    x: 16,
    y: 72,
    width: 120,
    height: 84,
    status: 'running',
    outputs: [{ id: 'out-frames', label: 'frames', side: 'output', dataType: 'frames' }],
  },
  {
    id: 'decoder',
    label: 'Metric Parser',
    subtitle: 'p95 1.4 ms',
    x: 176,
    y: 28,
    width: 132,
    height: 92,
    status: 'complete',
    inputs: [{ id: 'in-frames', label: 'frames', side: 'input', dataType: 'frames' }],
    outputs: [
      { id: 'out-metrics', label: 'metrics', side: 'output', dataType: 'metrics' },
      { id: 'out-alerts', label: 'alerts', side: 'output', dataType: 'alerts' },
    ],
  },
  {
    id: 'rollup',
    label: 'Metric Rollup',
    subtitle: 'window 60s',
    x: 356,
    y: 20,
    width: 136,
    height: 84,
    status: 'running',
    inputs: [{ id: 'in-metrics', label: 'metrics', side: 'input', dataType: 'metrics' }],
  },
  {
    id: 'pager',
    label: 'Alert Dispatch',
    subtitle: 'idle queue',
    x: 356,
    y: 148,
    width: 136,
    height: 84,
    status: 'idle',
    inputs: [{ id: 'in-alerts', label: 'alerts', side: 'input', dataType: 'alerts' }],
  },
];

const TELEMETRY_PIPELINE_EDGES: readonly FlowEdgeSpec[] = [
  {
    id: 'e-ingest-decoder',
    fromNodeId: 'ingest',
    fromPortId: 'out-frames',
    toNodeId: 'decoder',
    toPortId: 'in-frames',
    active: true,
  },
  {
    id: 'e-decoder-rollup',
    fromNodeId: 'decoder',
    fromPortId: 'out-metrics',
    toNodeId: 'rollup',
    toPortId: 'in-metrics',
    active: true,
  },
];

const FAULTY_BRANCH_NODES: readonly FlowNodeSpec[] = [
  {
    id: 'source',
    label: 'Batch Loader',
    subtitle: 'verified',
    x: 16,
    y: 80,
    width: 120,
    height: 84,
    status: 'complete',
    outputs: [{ id: 'out-batch', label: 'batch', side: 'output', dataType: 'frames' }],
  },
  {
    id: 'router',
    label: 'Branch Router',
    subtitle: 'active split',
    x: 176,
    y: 80,
    width: 128,
    height: 92,
    status: 'running',
    inputs: [{ id: 'in-batch', label: 'batch', side: 'input', dataType: 'frames' }],
    outputs: [
      { id: 'out-primary', label: 'primary', side: 'output', dataType: 'metrics' },
      { id: 'out-audit', label: 'audit', side: 'output', dataType: 'alerts' },
    ],
  },
  {
    id: 'primary',
    label: 'Slow Sink',
    subtitle: 'queue lag 84%',
    x: 356,
    y: 22,
    width: 136,
    height: 84,
    status: 'warning',
    inputs: [{ id: 'in-primary', label: 'primary', side: 'input', dataType: 'metrics' }],
  },
  {
    id: 'audit',
    label: 'Audit Writer',
    subtitle: 'checksum fault',
    x: 356,
    y: 148,
    width: 136,
    height: 84,
    status: 'error',
    inputs: [{ id: 'in-audit', label: 'audit', side: 'input', dataType: 'alerts' }],
  },
];

const FAULTY_BRANCH_EDGES: readonly FlowEdgeSpec[] = [
  {
    id: 'e-source-router',
    fromNodeId: 'source',
    fromPortId: 'out-batch',
    toNodeId: 'router',
    toPortId: 'in-batch',
    active: true,
  },
  {
    id: 'e-router-primary',
    fromNodeId: 'router',
    fromPortId: 'out-primary',
    toNodeId: 'primary',
    toPortId: 'in-primary',
  },
  {
    id: 'e-router-audit',
    fromNodeId: 'router',
    fromPortId: 'out-audit',
    toNodeId: 'audit',
    toPortId: 'in-audit',
    active: true,
  },
];

const LOCKED_GRAPH_NODES: readonly FlowNodeSpec[] = [
  {
    id: 'locked-src',
    label: 'Signed Release',
    subtitle: 'immutable',
    x: 24,
    y: 44,
    width: 136,
    height: 78,
    status: 'complete',
    outputs: [{ id: 'out-pkg', label: 'bundle', side: 'output', dataType: 'frames' }],
  },
  {
    id: 'locked-dst',
    label: 'Production Mirror',
    subtitle: 'locked',
    x: 248,
    y: 44,
    width: 148,
    height: 78,
    status: 'complete',
    inputs: [{ id: 'in-pkg', label: 'bundle', side: 'input', dataType: 'frames' }],
  },
];

const LOCKED_GRAPH_EDGES: readonly FlowEdgeSpec[] = [
  {
    id: 'e-locked-deploy',
    fromNodeId: 'locked-src',
    fromPortId: 'out-pkg',
    toNodeId: 'locked-dst',
    toPortId: 'in-pkg',
    active: true,
  },
];

const EMPTY_GRAPH_NODES: readonly FlowNodeSpec[] = [];
const EMPTY_GRAPH_EDGES: readonly FlowEdgeSpec[] = [];
const COMPACT_STAGE_HEIGHT = 180;

export const FLOW_GRAPH_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'flow-graph',
  title: 'Flow Graph',
  category: 'canvas-and-charts',
  summary:
    'Directed node-and-port workflow graph with single-pass cubic vector edges, typed port wiring with validation feedback, keyboard node nudging, and viewport pan/zoom controls.',
  parts: ['root', 'toolbar', 'statusBanner', 'stage', 'empty', 'node', 'port'],
  scenes: [
    {
      id: 'flow-graph-telemetry-pipeline',
      title: 'Telemetry ingestion pipeline',
      description:
        'Four-node telemetry pipeline with typed frames, metrics, and alerts ports, active cubic S-curve edges, interactive output-to-input wiring, and keyboard node movement.',
      render: (ctx) =>
        renderFlowGraph(ctx, {
          id: 'scene-flow-graph-telemetry',
          ariaLabel: 'Telemetry ingestion pipeline',
          defaultNodes: TELEMETRY_PIPELINE_NODES,
          defaultEdges: TELEMETRY_PIPELINE_EDGES,
          defaultSelectedNodeId: 'decoder',
        }),
    },
    {
      id: 'flow-graph-faulty-branch',
      title: 'Faulty branch inspection',
      description:
        'Displays grayscale-distinct status badges across complete, running, warning, and error nodes with a highlighted active fault edge.',
      render: (ctx) =>
        renderFlowGraph(ctx, {
          id: 'scene-flow-graph-faulty',
          ariaLabel: 'Faulty branch inspection',
          nodes: FAULTY_BRANCH_NODES,
          edges: FAULTY_BRANCH_EDGES,
          defaultSelectedNodeId: 'audit',
          selectedEdgeId: 'e-router-audit',
        }),
    },
    {
      id: 'flow-graph-empty-and-readonly',
      title: 'Empty workflow graph and read-only locked graph',
      description:
        'Pairs an empty canvas state with a locked read-only graph whose nodes and ports cannot be moved or rewired while viewport inspection remains available.',
      render: (ctx) => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-flow-graph-empty-readonly-stack')
          .gap(tokens.space.s12)
          .children([
            renderFlowGraph(ctx, {
              id: 'scene-flow-graph-empty',
              ariaLabel: 'Empty workflow graph',
              nodes: EMPTY_GRAPH_NODES,
              edges: EMPTY_GRAPH_EDGES,
              height: COMPACT_STAGE_HEIGHT,
              emptyMessage: 'Add a source node to begin wiring a workflow.',
            }),
            renderFlowGraph(ctx, {
              id: 'scene-flow-graph-readonly',
              ariaLabel: 'Read-only locked graph',
              nodes: LOCKED_GRAPH_NODES,
              edges: LOCKED_GRAPH_EDGES,
              height: COMPACT_STAGE_HEIGHT,
              readOnly: true,
            }),
          ]);
      },
    },
  ],
};
