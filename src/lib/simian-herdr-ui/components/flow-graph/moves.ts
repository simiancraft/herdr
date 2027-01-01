/** What the pointer, the wheel, and the keys do to a flow graph. */

import {
  type FlowNodeSpec,
  type FlowPortSpec,
  resolveFlowPortAnchor,
} from '../../behaviors/connect.ts';
import {
  applyWheelZoom,
  panViewport,
  type ViewportPoint,
  type ViewportTransform,
  worldToScreen,
} from '../../behaviors/viewport.ts';
import type { KitKeyEvent, KitPointerEvent, KitWheelEvent } from '../../define-primitive.ts';
import {
  type FlowGraphApi,
  type FlowGraphStoreState,
  type FlowPortSlotProps,
  MIN_NODE_SCREEN_HEIGHT,
  MIN_NODE_SCREEN_WIDTH,
  type StageDragCtx,
} from './graph-state.ts';

const WHEEL_ZOOM_IN = 1.15;
const WIRE_DRAG_THRESHOLD_PX = 4;
const NODE_SELECT_DRAG_THRESHOLD_PX = 2;

export function handleStagePointer(
  phase: 'down' | 'move' | 'up',
  ev: KitPointerEvent,
  c: StageDragCtx,
): void {
  const snap = c.store.get();
  if (phase === 'down') {
    if (snap.disabled) return;
    const stageOrigin: ViewportPoint = {
      x: ev.localX !== undefined ? ev.x - ev.localX : 0,
      y: ev.localY !== undefined ? ev.y - ev.localY : 0,
    };
    c.store.set({
      stageOrigin,
      activeDrag: {
        kind: 'pan',
        startX: ev.x,
        startY: ev.y,
        origin: c.api.getTransform(),
      },
    });
    return;
  }

  const drag = snap.activeDrag;
  if (drag === null) return;

  if (phase === 'up') {
    c.store.set({ activeDrag: null });
    if (drag.kind === 'wire') {
      const localX = ev.localX ?? ev.x - drag.stageOriginX;
      const localY = ev.localY ?? ev.y - drag.stageOriginY;
      const insideStage =
        localX >= 0 && localY >= 0 && localX <= snap.width && localY <= snap.height;
      if (insideStage) {
        const hit = hitTestFlowGraphInputPort(
          c.api.getNodes(),
          c.api.getTransform(),
          localX,
          localY,
        );
        if (hit !== null && hit.nodeId !== drag.fromNodeId) {
          c.api.completeConnection(hit.nodeId, hit.portId, {
            reason: 'port-connect',
            source: 'pointer',
          });
          return;
        }
      }
      if (drag.moved) {
        c.api.cancelConnection();
      }
    }
    return;
  }

  if (snap.disabled || ev.button !== 'left') {
    if (drag.kind === 'wire' && drag.moved) {
      c.api.cancelConnection();
    }
    c.store.set({ activeDrag: null });
    return;
  }

  if (drag.kind === 'pan') {
    const next = panViewport(drag.origin, ev.x - drag.startX, ev.y - drag.startY);
    c.api.setTransform(next, { reason: 'pan', source: 'pointer' });
    return;
  }

  if (drag.kind === 'node') {
    const dx = ev.x - drag.startX;
    const dy = ev.y - drag.startY;
    if (Math.hypot(dx, dy) >= NODE_SELECT_DRAG_THRESHOLD_PX) {
      c.api.selectNode(drag.nodeId, { reason: 'node-select', source: 'pointer' });
    }
    const safeZoom = drag.zoom > 0 ? drag.zoom : 1;
    c.api.moveNode(
      drag.nodeId,
      drag.originNodeX + dx / safeZoom,
      drag.originNodeY + dy / safeZoom,
      {
        reason: 'node-move',
        source: 'pointer',
      },
    );
    return;
  }

  const localX = ev.localX ?? ev.x - drag.stageOriginX;
  const localY = ev.localY ?? ev.y - drag.stageOriginY;
  const moved =
    drag.moved || Math.hypot(ev.x - drag.startX, ev.y - drag.startY) >= WIRE_DRAG_THRESHOLD_PX;
  c.store.set({
    activeDrag: {
      ...drag,
      pointerLocalX: localX,
      pointerLocalY: localY,
      moved,
    },
  });
}

export function handleNodePointerDown(ev: KitPointerEvent, nodeId: string, c: StageDragCtx): void {
  const snap = c.store.get();
  if (snap.disabled) return;
  if (snap.readOnly) {
    c.store.set({ activeDrag: null });
    return;
  }
  ev.stopPropagation();
  const curNode = c.api.getNodes().find((n) => n.id === nodeId);
  if (curNode === undefined) return;
  const transform = c.api.getTransform();
  if (snap.pendingOutputPort !== null && snap.pendingOutputPort.nodeId !== nodeId) {
    const nodeScreen = worldToScreen({ x: curNode.x, y: curNode.y }, transform);
    const stageLocalX =
      ev.localX !== undefined ? nodeScreen.x + ev.localX : ev.x - snap.stageOrigin.x;
    const stageLocalY =
      ev.localY !== undefined ? nodeScreen.y + ev.localY : ev.y - snap.stageOrigin.y;
    const pinHit = hitTestFlowGraphInputPort([curNode], transform, stageLocalX, stageLocalY);
    if (pinHit !== null) {
      c.store.set({ activeDrag: null });
      c.api.completeConnection(pinHit.nodeId, pinHit.portId, {
        reason: 'port-connect',
        source: 'pointer',
      });
      return;
    }
  }
  c.store.set({
    activeDrag: {
      kind: 'node',
      nodeId,
      startX: ev.x,
      startY: ev.y,
      originNodeX: curNode.x,
      originNodeY: curNode.y,
      zoom: transform.zoom,
    },
  });
}

export function handlePortPointerDown(
  ev: KitPointerEvent,
  props: FlowPortSlotProps,
  c: StageDragCtx,
): void {
  ev.stopPropagation();
  const snap = c.store.get();
  if (snap.disabled || snap.readOnly) {
    c.store.set({ activeDrag: null });
    return;
  }
  if (props.side === 'output') {
    const sourceNode = c.api.getNodes().find((n) => n.id === props.nodeId);
    const anchor =
      sourceNode !== undefined ? resolveFlowPortAnchor(sourceNode, props.portId) : null;
    const anchorScreen =
      anchor !== null ? worldToScreen(anchor, c.api.getTransform()) : snap.stageOrigin;
    const stageOriginX = anchor !== null ? ev.x - anchorScreen.x : snap.stageOrigin.x;
    const stageOriginY = anchor !== null ? ev.y - anchorScreen.y : snap.stageOrigin.y;
    const pointerLocalX = anchor !== null ? anchorScreen.x : ev.x - stageOriginX;
    const pointerLocalY = anchor !== null ? anchorScreen.y : ev.y - stageOriginY;
    c.api.startConnection(props.nodeId, props.portId);
    c.store.set({
      stageOrigin: { x: stageOriginX, y: stageOriginY },
      activeDrag: {
        kind: 'wire',
        fromNodeId: props.nodeId,
        fromPortId: props.portId,
        startX: ev.x,
        startY: ev.y,
        stageOriginX,
        stageOriginY,
        pointerLocalX,
        pointerLocalY,
        moved: false,
      },
    });
    return;
  }
  c.store.set({ activeDrag: null });
  if (snap.pendingOutputPort !== null) {
    c.api.completeConnection(props.nodeId, props.portId, {
      reason: 'port-connect',
      source: 'pointer',
    });
  }
}

export function handleStageWheel(
  ev: KitWheelEvent,
  state: FlowGraphStoreState,
  api: FlowGraphApi,
): void {
  if (state.disabled) return;
  const next = applyWheelZoom(
    api.getTransform(),
    ev,
    { width: state.width, height: state.height },
    WHEEL_ZOOM_IN,
  );
  if (next === null) return;
  ev.stopPropagation();
  api.setTransform(next, { reason: 'zoom', source: 'pointer' });
}

export function handleStageKeyDown(
  ev: KitKeyEvent,
  state: FlowGraphStoreState,
  api: FlowGraphApi,
): void {
  if (ev.key === 'Escape') {
    if (api.cancelConnection()) {
      ev.stopPropagation();
    }
    return;
  }
  if (state.disabled) return;
  const selectedId = api.getSelectedNodeId();
  if (selectedId === null) return;
  if (applyArrowKeyAction(ev, selectedId, state, api)) {
    ev.stopPropagation();
  }
}

export function handleNodeKeyDown(
  ev: KitKeyEvent,
  focusedNodeId: string,
  state: FlowGraphStoreState,
  api: FlowGraphApi,
): void {
  if (ev.key === 'Escape') {
    if (api.cancelConnection()) {
      ev.stopPropagation();
    }
    return;
  }
  if (state.disabled) return;
  if (ev.key === 'Home') {
    const first = api.getNodes()[0];
    if (first !== undefined) {
      api.selectNode(first.id, { reason: 'node-select', source: 'keyboard' });
      ev.stopPropagation();
    }
    return;
  }
  if (ev.key === 'End') {
    const nodes = api.getNodes();
    const last = nodes[nodes.length - 1];
    if (last !== undefined) {
      api.selectNode(last.id, { reason: 'node-select', source: 'keyboard' });
      ev.stopPropagation();
    }
    return;
  }
  const targetId = api.getSelectedNodeId() ?? focusedNodeId;
  if (applyArrowKeyAction(ev, targetId, state, api)) {
    ev.stopPropagation();
  }
}

function hitTestFlowGraphInputPort(
  nodes: readonly FlowNodeSpec[],
  transform: ViewportTransform,
  localX: number,
  localY: number,
): { readonly nodeId: string; readonly portId: string } | null {
  const zoom = transform.zoom > 0 ? transform.zoom : 1;
  for (let i = nodes.length - 1; i >= 0; i -= 1) {
    const node = nodes[i];
    if (node === undefined) continue;
    const inputs = node.inputs ?? [];
    if (inputs.length === 0) continue;

    const screenPos = worldToScreen({ x: node.x, y: node.y }, transform);
    const screenW = Math.max(MIN_NODE_SCREEN_WIDTH, Math.round(node.width * zoom));
    const screenH = Math.max(MIN_NODE_SCREEN_HEIGHT, Math.round(node.height * zoom));
    const maxInputX = screenPos.x + Math.max(64 * Math.min(1, zoom), screenW * 0.65);
    if (localX < screenPos.x - 10 || localX > maxInputX) continue;

    const hasSubtitle = node.subtitle !== undefined && node.subtitle.length > 0;
    const minInputY = screenPos.y + Math.min(screenH * 0.45, (hasSubtitle ? 32 : 20) * zoom);
    const maxInputY = screenPos.y + screenH + 8;
    if (localY < minInputY || localY > maxInputY) continue;

    if (inputs.length === 1) {
      const only = inputs[0];
      return only !== undefined ? { nodeId: node.id, portId: only.id } : null;
    }

    const portsTop = screenPos.y + (hasSubtitle ? 40 : 24) * zoom;
    const rowPitch = 22 * zoom;
    let bestPort: FlowPortSpec | undefined;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let j = 0; j < inputs.length; j += 1) {
      const candidate = inputs[j];
      if (candidate === undefined) continue;
      const rowCenterY = portsTop + j * rowPitch + 10 * zoom;
      const dist = Math.abs(localY - rowCenterY);
      if (dist < bestDist) {
        bestDist = dist;
        bestPort = candidate;
      }
    }
    if (bestPort !== undefined) {
      return { nodeId: node.id, portId: bestPort.id };
    }
  }
  return null;
}

function applyArrowKeyAction(
  ev: KitKeyEvent,
  targetNodeId: string,
  state: FlowGraphStoreState,
  api: FlowGraphApi,
): boolean {
  const isArrow =
    ev.key === 'ArrowLeft' ||
    ev.key === 'ArrowRight' ||
    ev.key === 'ArrowUp' ||
    ev.key === 'ArrowDown';
  if (!isArrow) return false;

  if (state.readOnly || ev.modifiers.alt) {
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
      api.selectNextNode({ reason: 'node-select', source: 'keyboard' });
    } else {
      api.selectPrevNode({ reason: 'node-select', source: 'keyboard' });
    }
    return true;
  }

  const step = Math.max(1, state.snapStep) * (ev.modifiers.shift ? 2 : 1);
  let dx = 0;
  let dy = 0;
  if (ev.key === 'ArrowLeft') dx = -step;
  else if (ev.key === 'ArrowRight') dx = step;
  else if (ev.key === 'ArrowUp') dy = -step;
  else if (ev.key === 'ArrowDown') dy = step;

  api.nudgeNode(targetNodeId, dx, dy, { reason: 'node-move', source: 'keyboard' });
  return true;
}
