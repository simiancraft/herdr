/**
 * Pure flow-graph node, port anchor, cubic connection polyline, and port
 * compatibility helpers for `flow-graph`.
 *
 * Pure TypeScript with zero host or UI-layer imports.
 */

import type { ViewportBounds, ViewportPoint } from './viewport.ts';

export type FlowPortSide = 'input' | 'output';

export type FlowNodeStatus = 'idle' | 'running' | 'complete' | 'warning' | 'error';

export interface FlowPortSpec {
  readonly id: string;
  readonly label: string;
  readonly side: FlowPortSide;
  readonly dataType?: string | undefined;
}

export interface FlowNodeSpec {
  readonly id: string;
  readonly label: string;
  readonly subtitle?: string | undefined;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly inputs?: readonly FlowPortSpec[] | undefined;
  readonly outputs?: readonly FlowPortSpec[] | undefined;
  readonly status?: FlowNodeStatus | undefined;
}

export interface FlowEdgeSpec {
  readonly id: string;
  readonly fromNodeId: string;
  readonly fromPortId: string;
  readonly toNodeId: string;
  readonly toPortId: string;
  readonly label?: string | undefined;
  readonly active?: boolean | undefined;
}

export interface FlowPortAnchor {
  readonly nodeId: string;
  readonly portId: string;
  readonly side: FlowPortSide;
  readonly x: number;
  readonly y: number;
  readonly dataType?: string | undefined;
}

export interface FlowConnectionDraft {
  readonly fromNodeId: string;
  readonly fromPortId: string;
  readonly toNodeId: string;
  readonly toPortId: string;
}

export interface FlowConnectionValidation {
  readonly ok: boolean;
  readonly reason?: string | undefined;
}

export interface SampledFlowEdge {
  readonly points: ReadonlyArray<readonly [number, number]>;
  readonly midpoint: ViewportPoint;
}

const DEFAULT_HEADER_OFFSET = 28;
const DEFAULT_CURVE_SAMPLES = 20;
const MIN_CONTROL_TANGENT = 40;

/** Computes the world-space bounding rectangle enclosing `nodes`. */
export function computeFlowNodeBounds(nodes: readonly FlowNodeSpec[]): ViewportBounds {
  const first = nodes[0];
  if (first === undefined) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }
  let minX = first.x;
  let minY = first.y;
  let maxX = first.x + first.width;
  let maxY = first.y + first.height;

  for (let i = 1; i < nodes.length; i += 1) {
    const n = nodes[i];
    if (n === undefined) continue;
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.width);
    maxY = Math.max(maxY, n.y + n.height);
  }

  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

/**
 * Resolves the world-space `(x, y)` anchor of an input or output port on `node`.
 */
export function resolveFlowPortAnchor(
  node: FlowNodeSpec,
  portId: string,
  headerOffset = DEFAULT_HEADER_OFFSET,
): FlowPortAnchor | null {
  const inputs = node.inputs ?? [];
  const inIdx = inputs.findIndex((p) => p.id === portId);
  if (inIdx >= 0) {
    const port = inputs[inIdx];
    if (port === undefined) return null;
    return {
      nodeId: node.id,
      portId: port.id,
      side: 'input',
      x: node.x,
      y: distributePortY(node, inIdx, inputs.length, headerOffset),
      dataType: port.dataType,
    };
  }

  const outputs = node.outputs ?? [];
  const outIdx = outputs.findIndex((p) => p.id === portId);
  if (outIdx >= 0) {
    const port = outputs[outIdx];
    if (port === undefined) return null;
    return {
      nodeId: node.id,
      portId: port.id,
      side: 'output',
      x: node.x + node.width,
      y: distributePortY(node, outIdx, outputs.length, headerOffset),
      dataType: port.dataType,
    };
  }

  return null;
}

/**
 * Samples a horizontal cubic S-curve between `from` and `to` into polyline
 * points suitable for `PathBuilder.stroke` across Linux and Windows.
 */
export function sampleFlowEdgePolyline(
  from: ViewportPoint,
  to: ViewportPoint,
  sampleCount = DEFAULT_CURVE_SAMPLES,
): SampledFlowEdge {
  const steps = Math.max(2, Math.round(sampleCount));
  const dx = Math.abs(to.x - from.x);
  const tangent = Math.max(MIN_CONTROL_TANGENT, dx * 0.45);
  const c1x = from.x + tangent;
  const c1y = from.y;
  const c2x = to.x - tangent;
  const c2y = to.y;

  const points: Array<readonly [number, number]> = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const pt = evaluateCubic(from.x, from.y, c1x, c1y, c2x, c2y, to.x, to.y, t);
    points.push([pt.x, pt.y]);
  }

  const midpoint = evaluateCubic(from.x, from.y, c1x, c1y, c2x, c2y, to.x, to.y, 0.5);
  return { points, midpoint };
}

/** Returns a new node array with `nodeId` moved to `(nextX, nextY)`. */
export function moveFlowNode(
  nodes: readonly FlowNodeSpec[],
  nodeId: string,
  nextX: number,
  nextY: number,
  snapStep = 1,
): readonly FlowNodeSpec[] {
  const step = Math.max(snapStep, 1);
  const snappedX = step > 1 ? Math.round(nextX / step) * step : nextX;
  const snappedY = step > 1 ? Math.round(nextY / step) * step : nextY;
  return nodes.map((node) => (node.id === nodeId ? { ...node, x: snappedX, y: snappedY } : node));
}

/** Validates whether an output port can connect to an input port without duplicates or self-loops. */
export function canConnectFlowPorts(
  nodes: readonly FlowNodeSpec[],
  edges: readonly FlowEdgeSpec[],
  draft: FlowConnectionDraft,
): FlowConnectionValidation {
  if (draft.fromNodeId === draft.toNodeId) {
    return { ok: false, reason: 'Self-connections are not allowed.' };
  }
  const fromNode = nodes.find((n) => n.id === draft.fromNodeId);
  const toNode = nodes.find((n) => n.id === draft.toNodeId);
  if (fromNode === undefined || toNode === undefined) {
    return { ok: false, reason: 'Source or target node does not exist.' };
  }

  const fromPort = (fromNode.outputs ?? []).find((p) => p.id === draft.fromPortId);
  const toPort = (toNode.inputs ?? []).find((p) => p.id === draft.toPortId);
  if (fromPort === undefined || toPort === undefined) {
    return { ok: false, reason: 'Connections must run from an output port to an input port.' };
  }

  const duplicate = edges.some(
    (e) =>
      e.fromNodeId === draft.fromNodeId &&
      e.fromPortId === draft.fromPortId &&
      e.toNodeId === draft.toNodeId &&
      e.toPortId === draft.toPortId,
  );
  if (duplicate) {
    return { ok: false, reason: 'Connection already exists.' };
  }

  if (
    fromPort.dataType !== undefined &&
    toPort.dataType !== undefined &&
    fromPort.dataType !== 'any' &&
    toPort.dataType !== 'any' &&
    fromPort.dataType !== toPort.dataType
  ) {
    return {
      ok: false,
      reason: `Port type mismatch (${fromPort.dataType} -> ${toPort.dataType}).`,
    };
  }

  return { ok: true };
}

/** Appends a validated edge or returns the unchanged edge list if invalid. */
export function connectFlowPorts(
  nodes: readonly FlowNodeSpec[],
  edges: readonly FlowEdgeSpec[],
  draft: FlowConnectionDraft,
  edgeId?: string,
): { readonly edges: readonly FlowEdgeSpec[]; readonly validation: FlowConnectionValidation } {
  const validation = canConnectFlowPorts(nodes, edges, draft);
  if (!validation.ok) {
    return { edges, validation };
  }
  const id =
    edgeId ?? `${draft.fromNodeId}:${draft.fromPortId}->${draft.toNodeId}:${draft.toPortId}`;
  return {
    edges: [
      ...edges,
      {
        id,
        fromNodeId: draft.fromNodeId,
        fromPortId: draft.fromPortId,
        toNodeId: draft.toNodeId,
        toPortId: draft.toPortId,
      },
    ],
    validation,
  };
}

function distributePortY(
  node: FlowNodeSpec,
  index: number,
  count: number,
  headerOffset: number,
): number {
  const clampedHeader = Math.min(node.height * 0.5, Math.max(0, headerOffset));
  const bodyHeight = Math.max(1, node.height - clampedHeader);
  return node.y + clampedHeader + ((index + 1) / (count + 1)) * bodyHeight;
}

function evaluateCubic(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  t: number,
): ViewportPoint {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * x0 + 3 * uu * t * x1 + 3 * u * tt * x2 + ttt * x3,
    y: uuu * y0 + 3 * uu * t * y1 + 3 * u * tt * y2 + ttt * y3,
  };
}
