import { describe, expect, test } from 'bun:test';
import {
  canConnectFlowPorts,
  computeFlowNodeBounds,
  connectFlowPorts,
  type FlowEdgeSpec,
  type FlowNodeSpec,
  type FlowNodeStatus,
  type FlowPortSide,
  type FlowPortSpec,
  moveFlowNode,
  resolveFlowPortAnchor,
  sampleFlowEdgePolyline,
} from '../../../../src/lib/simian-herdr-ui/behaviors/connect.ts';

const OUTPUT_SIDE: FlowPortSide = 'output';
const RUNNING_STATUS: FlowNodeStatus = 'running';
const PRIMARY_PORT: FlowPortSpec = {
  id: 'frames',
  label: 'Frames',
  side: OUTPUT_SIDE,
  dataType: 'stream',
};

const SAMPLE_NODES: readonly FlowNodeSpec[] = [
  {
    id: 'ingest',
    label: 'Telemetry Ingest',
    x: 40,
    y: 60,
    width: 160,
    height: 96,
    status: RUNNING_STATUS,
    outputs: [
      PRIMARY_PORT,
      { id: 'metrics', label: 'Metrics', side: 'output', dataType: 'number' },
    ],
  },
  {
    id: 'decode',
    label: 'Frame Decoder',
    x: 300,
    y: 100,
    width: 160,
    height: 96,
    inputs: [{ id: 'in', label: 'Stream In', side: 'input', dataType: 'stream' }],
    outputs: [{ id: 'out', label: 'Decoded', side: 'output', dataType: 'packet' }],
  },
];

describe('behaviors/connect (pure model, no host)', () => {
  test('computes node bounding boxes, port anchors, node movement, and cubic edge polylines', () => {
    const bounds = computeFlowNodeBounds(SAMPLE_NODES);
    expect(bounds).toEqual({ x: 40, y: 60, width: 420, height: 136 });

    const firstNode = SAMPLE_NODES[0];
    const secondNode = SAMPLE_NODES[1];
    expect(firstNode).toBeDefined();
    expect(secondNode).toBeDefined();
    if (firstNode === undefined || secondNode === undefined) return;

    const outAnchor = resolveFlowPortAnchor(firstNode, 'frames');
    const inAnchor = resolveFlowPortAnchor(secondNode, 'in');
    expect(outAnchor?.x).toBe(200);
    expect(outAnchor?.side).toBe('output');
    expect(inAnchor?.x).toBe(300);
    expect(inAnchor?.side).toBe('input');

    if (outAnchor !== null && inAnchor !== null) {
      const curve = sampleFlowEdgePolyline(outAnchor, inAnchor, 16);
      expect(curve.points.length).toBe(17);
      expect(curve.points[0]).toEqual([outAnchor.x, outAnchor.y]);
      expect(curve.points[16]).toEqual([inAnchor.x, inAnchor.y]);
      expect(curve.midpoint.x).toBeCloseTo(250, 4);
    }

    const moved = moveFlowNode(SAMPLE_NODES, 'decode', 323, 118, 10);
    expect(moved[1]?.x).toBe(320);
    expect(moved[1]?.y).toBe(120);
  });

  test('validates connections against self-loops, duplicates, direction, and port data types', () => {
    const initialEdges: readonly FlowEdgeSpec[] = [];

    expect(
      canConnectFlowPorts(SAMPLE_NODES, initialEdges, {
        fromNodeId: 'ingest',
        fromPortId: 'frames',
        toNodeId: 'ingest',
        toPortId: 'frames',
      }).ok,
    ).toBe(false);

    const typeMismatch = canConnectFlowPorts(SAMPLE_NODES, initialEdges, {
      fromNodeId: 'ingest',
      fromPortId: 'metrics',
      toNodeId: 'decode',
      toPortId: 'in',
    });
    expect(typeMismatch.ok).toBe(false);
    expect(typeMismatch.reason).toContain('mismatch');

    const connected = connectFlowPorts(SAMPLE_NODES, initialEdges, {
      fromNodeId: 'ingest',
      fromPortId: 'frames',
      toNodeId: 'decode',
      toPortId: 'in',
    });
    expect(connected.validation.ok).toBe(true);
    expect(connected.edges.length).toBe(1);

    const duplicate = connectFlowPorts(SAMPLE_NODES, connected.edges, {
      fromNodeId: 'ingest',
      fromPortId: 'frames',
      toNodeId: 'decode',
      toPortId: 'in',
    });
    expect(duplicate.validation.ok).toBe(false);
    expect(duplicate.edges.length).toBe(1);
  });
});
