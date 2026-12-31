/**
 * Headless `flow-graph` directed node-and-port graph primitive and GPUI adapter.
 *
 * Paints all directed cubic S-curve edges in one `renderVectorSurface` call,
 * keeps skin parts strictly minimal (`root`, `toolbar`, `statusBanner`, `stage`,
 * `empty`, `node`, and `port`), and supports keyboard node selection/movement,
 * two-step typed port wiring with validation feedback, pointer drag panning,
 * wheel zoom-toward-pointer, and toolbar viewport controls.
 */

import { h_flex, v_flex } from 'gpui-base';
import { type Color, div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { renderVectorSurface, type VectorShapeSpec } from '../../adapter/vector-canvas.ts';
import {
  computeFlowNodeBounds,
  connectFlowPorts,
  type FlowConnectionValidation,
  type FlowEdgeSpec,
  type FlowNodeSpec,
  type FlowNodeStatus,
  type FlowPortSide,
  type FlowPortSpec,
  moveFlowNode,
  resolveFlowPortAnchor,
  sampleFlowEdgePolyline,
} from '../../behaviors/connect.ts';
import {
  DEFAULT_VIEWPORT_TRANSFORM,
  fitBoundsToViewport,
  panViewport,
  stepViewportZoom,
  type ViewportPoint,
  type ViewportTransform,
  worldToScreen,
  zoomViewportAtPoint,
} from '../../behaviors/viewport.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
  type KitPointerEvent,
  type KitWheelEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitTone, SkinStateKey } from '../../skins/contract.ts';
import { HEADING_FONT, type KitTokens, READOUT_FONT } from '../../skins/tokens.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ControllerHandle,
  createChange,
  createChangeDetails,
  createController,
  type Store,
} from '../../store.ts';
import { renderButton } from '../button/button.ts';

export type FlowGraphChangeReason =
  'node-select' | 'node-move' | 'port-connect' | 'pan' | 'zoom' | 'fit' | 'reset' | 'imperative';

interface PendingFlowOutputPort {
  readonly nodeId: string;
  readonly portId: string;
}

interface FlowGraphPanDrag {
  readonly startX: number;
  readonly startY: number;
  readonly origin: ViewportTransform;
}

interface FlowGraphApi {
  readonly getNodes: () => readonly FlowNodeSpec[];
  readonly getEdges: () => readonly FlowEdgeSpec[];
  readonly getSelectedNodeId: () => string | null;
  readonly getSelectedEdgeId: () => string | null;
  readonly getTransform: () => ViewportTransform;
  readonly getPendingOutputPort: () => PendingFlowOutputPort | null;
  readonly getStatusMessage: () => string | null;
  readonly selectNode: (
    nodeId: string | null,
    details?: ChangeDispatchOptions<FlowGraphChangeReason>,
  ) => boolean;
  readonly selectNextNode: (details?: ChangeDispatchOptions<FlowGraphChangeReason>) => boolean;
  readonly selectPrevNode: (details?: ChangeDispatchOptions<FlowGraphChangeReason>) => boolean;
  readonly moveNode: (
    nodeId: string,
    nextX: number,
    nextY: number,
    details?: ChangeDispatchOptions<FlowGraphChangeReason>,
  ) => boolean;
  readonly nudgeNode: (
    nodeId: string,
    deltaX: number,
    deltaY: number,
    details?: ChangeDispatchOptions<FlowGraphChangeReason>,
  ) => boolean;
  readonly startConnection: (nodeId: string, portId: string) => boolean;
  readonly completeConnection: (
    toNodeId: string,
    toPortId: string,
    details?: ChangeDispatchOptions<FlowGraphChangeReason>,
  ) => FlowConnectionValidation;
  readonly cancelConnection: () => boolean;
  readonly setTransform: (
    transform: ViewportTransform,
    details?: ChangeDispatchOptions<FlowGraphChangeReason>,
  ) => boolean;
  readonly panBy: (
    deltaX: number,
    deltaY: number,
    details?: ChangeDispatchOptions<FlowGraphChangeReason>,
  ) => boolean;
  readonly zoomIn: (
    anchor?: ViewportPoint,
    details?: ChangeDispatchOptions<FlowGraphChangeReason>,
  ) => boolean;
  readonly zoomOut: (
    anchor?: ViewportPoint,
    details?: ChangeDispatchOptions<FlowGraphChangeReason>,
  ) => boolean;
  readonly zoomAt: (
    nextZoom: number,
    anchor: ViewportPoint,
    details?: ChangeDispatchOptions<FlowGraphChangeReason>,
  ) => boolean;
  readonly resetTransform: (details?: ChangeDispatchOptions<FlowGraphChangeReason>) => boolean;
  readonly fitToView: (details?: ChangeDispatchOptions<FlowGraphChangeReason>) => boolean;
}

type FlowGraphController = ControllerHandle<FlowGraphApi>;

export interface FlowGraphOptions extends PrimitiveBaseOptions {
  readonly nodes?: readonly FlowNodeSpec[] | undefined;
  readonly defaultNodes?: readonly FlowNodeSpec[] | undefined;
  readonly edges?: readonly FlowEdgeSpec[] | undefined;
  readonly defaultEdges?: readonly FlowEdgeSpec[] | undefined;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly transform?: ViewportTransform | undefined;
  readonly defaultTransform?: ViewportTransform | undefined;
  readonly selectedNodeId?: string | null | undefined;
  readonly defaultSelectedNodeId?: string | null | undefined;
  readonly selectedEdgeId?: string | null | undefined;
  readonly snapStep?: number | undefined;
  readonly readOnly?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly onNodesChange?:
    | ((nodes: readonly FlowNodeSpec[], details: ChangeDetails<FlowGraphChangeReason>) => void)
    | undefined;
  readonly onEdgesChange?:
    | ((edges: readonly FlowEdgeSpec[], details: ChangeDetails<FlowGraphChangeReason>) => void)
    | undefined;
  readonly onSelectedNodeChange?:
    | ((nodeId: string | null, details: ChangeDetails<FlowGraphChangeReason>) => void)
    | undefined;
  readonly onTransformChange?:
    | ((transform: ViewportTransform, details: ChangeDetails<FlowGraphChangeReason>) => void)
    | undefined;
  readonly controller?: FlowGraphController | undefined;
}

interface FlowGraphRenderOptions extends Omit<FlowGraphOptions, 'id'> {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly emptyMessage?: string | undefined;
  readonly instance?: ReturnType<typeof flowGraphPrimitive.create> | undefined;
}

interface FlowGraphStoreState {
  readonly nodes: readonly FlowNodeSpec[];
  readonly edges: readonly FlowEdgeSpec[];
  readonly width: number;
  readonly height: number;
  readonly transform: ViewportTransform;
  readonly selectedNodeId: string | null;
  readonly selectedEdgeId: string | null;
  readonly snapStep: number;
  readonly readOnly: boolean;
  readonly disabled: boolean;
  readonly ariaLabel: string;
  readonly pendingOutputPort: PendingFlowOutputPort | null;
  readonly statusMessage: string | null;
  readonly statusTone: 'info' | 'danger' | null;
  readonly panDrag: FlowGraphPanDrag | null;
}

interface FlowNodeSlotProps extends BaseSlotProps {
  readonly id: string;
  readonly label: string;
  readonly status: FlowNodeStatus;
  readonly x: number;
  readonly y: number;
}

interface FlowPortSlotProps extends BaseSlotProps {
  readonly id: string;
  readonly nodeId: string;
  readonly portId: string;
  readonly label: string;
  readonly side: FlowPortSide;
  readonly dataType?: string | undefined;
}

type StageDragCtx = {
  readonly state: FlowGraphStoreState;
  readonly api: FlowGraphApi;
  readonly store: Store<FlowGraphStoreState>;
};

const DEFAULT_WIDTH = 520;
const DEFAULT_HEIGHT = 280;
const DEFAULT_SNAP_STEP = 8;
const EDGE_CURVE_SAMPLES = 16;
const ZOOM_STEP_IN = 1.25;
const ZOOM_STEP_OUT = 1 / ZOOM_STEP_IN;
const WHEEL_ZOOM_IN = 1.15;
const WHEEL_ZOOM_OUT = 1 / WHEEL_ZOOM_IN;
const MIN_NODE_SCREEN_WIDTH = 96;
const MIN_NODE_SCREEN_HEIGHT = 48;
const DRAFT_EDGE_STUB_DX = 44;
const PENDING_PORT_PROMPT = 'Select an input port to connect · Esc to cancel';
const EMPTY_NODES: readonly FlowNodeSpec[] = [];
const EMPTY_EDGES: readonly FlowEdgeSpec[] = [];

const STATUS_GLYPH: Readonly<Record<FlowNodeStatus, string>> = {
  running: '●',
  complete: '✓',
  warning: '▲',
  error: '✕',
  idle: '○',
};

const STATUS_TONE: Readonly<Record<FlowNodeStatus, KitTone>> = {
  running: 'accent',
  complete: 'success',
  warning: 'warning',
  error: 'danger',
  idle: 'neutral',
};

export const flowGraphPrimitive = definePrimitive({
  name: 'flow-graph',
  controlled: ['nodes', 'edges', 'selectedNodeId', 'transform'],
  options: {
    nodes: 'list',
    defaultNodes: 'list',
    edges: 'list',
    defaultEdges: 'list',
    width: 'number',
    height: 'number',
    transform: 'value',
    defaultTransform: 'value',
    selectedNodeId: 'string',
    defaultSelectedNodeId: 'string',
    selectedEdgeId: 'string',
    snapStep: 'number',
    readOnly: 'boolean',
    disabled: 'boolean',
    ariaLabel: 'string',
    onNodesChange: 'callback',
    onEdgesChange: 'callback',
    onSelectedNodeChange: 'callback',
    onTransformChange: 'callback',
    controller: 'value',
  },
  state: (opts: FlowGraphOptions): FlowGraphStoreState => resolveInitialState(opts),
  sync: (opts: FlowGraphOptions, prev: FlowGraphStoreState): FlowGraphStoreState =>
    syncGraphState(opts, prev),
  api: (ctx): FlowGraphApi => {
    const change = createChange(ctx);
    let pendingSelectedNode: string | null | undefined;

    ctx.store.subscribe((_next, changedKeys) => {
      if (changedKeys.has('selectedNodeId')) {
        pendingSelectedNode = undefined;
      }
    });

    const latestSelectedNodeId = (): string | null =>
      pendingSelectedNode !== undefined ? pendingSelectedNode : ctx.store.get().selectedNodeId;

    const selectNode = (
      nodeId: string | null,
      details?: ChangeDispatchOptions<FlowGraphChangeReason>,
    ): boolean => {
      const s = ctx.store.get();
      if (s.disabled) return false;
      const curNodes = change.latest('nodes');
      if (nodeId !== null && !curNodes.some((n) => n.id === nodeId)) {
        return false;
      }
      const current = latestSelectedNodeId();
      if (current === nodeId) return false;
      const envelope = createChangeDetails<FlowGraphChangeReason>(
        details?.reason ?? 'node-select',
        details?.source ?? 'pointer',
      );
      ctx.options().onSelectedNodeChange?.(nodeId, envelope);
      if (envelope.canceled) return false;
      if (!ctx.isControlled('selectedNodeId')) {
        ctx.store.set({ selectedNodeId: nodeId });
      } else {
        pendingSelectedNode = nodeId;
      }
      return true;
    };

    const cycleNode = (
      delta: 1 | -1,
      details?: ChangeDispatchOptions<FlowGraphChangeReason>,
    ): boolean => {
      const s = ctx.store.get();
      if (s.disabled) return false;
      const curNodes = change.latest('nodes');
      if (curNodes.length === 0) return false;
      const current = latestSelectedNodeId();
      const idx = current !== null ? curNodes.findIndex((n) => n.id === current) : -1;
      const nextIdx =
        idx === -1
          ? delta === 1
            ? 0
            : curNodes.length - 1
          : (idx + delta + curNodes.length) % curNodes.length;
      const target = curNodes[nextIdx];
      return target !== undefined ? selectNode(target.id, details) : false;
    };

    const moveNode = (
      nodeId: string,
      nextX: number,
      nextY: number,
      details?: ChangeDispatchOptions<FlowGraphChangeReason>,
    ): boolean => {
      const s = ctx.store.get();
      if (s.disabled || s.readOnly) return false;
      if (!(Number.isFinite(nextX) && Number.isFinite(nextY))) return false;
      const curNodes = change.latest('nodes');
      const existing = curNodes.find((n) => n.id === nodeId);
      if (existing === undefined) return false;
      const nextNodes = moveFlowNode(curNodes, nodeId, nextX, nextY, s.snapStep);
      const updated = nextNodes.find((n) => n.id === nodeId);
      if (updated !== undefined && updated.x === existing.x && updated.y === existing.y) {
        return false;
      }
      return change('nodes', nextNodes, {
        reason: details?.reason ?? 'node-move',
        source: details?.source ?? 'keyboard',
      });
    };

    const nudgeNode = (
      nodeId: string,
      deltaX: number,
      deltaY: number,
      details?: ChangeDispatchOptions<FlowGraphChangeReason>,
    ): boolean => {
      const curNodes = change.latest('nodes');
      const existing = curNodes.find((n) => n.id === nodeId);
      if (existing === undefined) return false;
      return moveNode(nodeId, existing.x + deltaX, existing.y + deltaY, details);
    };

    const startConnection = (nodeId: string, portId: string): boolean => {
      const s = ctx.store.get();
      if (s.disabled || s.readOnly) return false;
      const curNodes = change.latest('nodes');
      const sourceNode = curNodes.find((n) => n.id === nodeId);
      const hasOutput = (sourceNode?.outputs ?? []).some((p) => p.id === portId);
      if (!hasOutput) return false;
      ctx.store.set({
        pendingOutputPort: { nodeId, portId },
        statusMessage: PENDING_PORT_PROMPT,
        statusTone: 'info',
      });
      return true;
    };

    const completeConnection = (
      toNodeId: string,
      toPortId: string,
      details?: ChangeDispatchOptions<FlowGraphChangeReason>,
    ): FlowConnectionValidation => {
      const s = ctx.store.get();
      if (s.disabled || s.readOnly) {
        return { ok: false, reason: 'Flow graph is locked.' };
      }
      const pending = s.pendingOutputPort;
      if (pending === null) {
        return { ok: false, reason: 'Select an output port first.' };
      }
      const curNodes = change.latest('nodes');
      const curEdges = change.latest('edges');
      const result = connectFlowPorts(curNodes, curEdges, {
        fromNodeId: pending.nodeId,
        fromPortId: pending.portId,
        toNodeId,
        toPortId,
      });
      if (!result.validation.ok) {
        ctx.store.set({
          statusMessage: result.validation.reason ?? 'Ports cannot be connected.',
          statusTone: 'danger',
        });
        return result.validation;
      }
      const committed = change('edges', result.edges, {
        reason: details?.reason ?? 'port-connect',
        source: details?.source ?? 'pointer',
      });
      if (committed) {
        ctx.store.set({
          pendingOutputPort: null,
          statusMessage: null,
          statusTone: null,
        });
      }
      return result.validation;
    };

    const cancelConnection = (): boolean => {
      const s = ctx.store.get();
      if (s.pendingOutputPort === null && s.statusMessage === null) {
        return false;
      }
      ctx.store.set({
        pendingOutputPort: null,
        statusMessage: null,
        statusTone: null,
      });
      return true;
    };

    const setTransform = (
      next: ViewportTransform,
      details?: ChangeDispatchOptions<FlowGraphChangeReason>,
    ): boolean => {
      const s = ctx.store.get();
      if (s.disabled) return false;
      const cur = change.latest('transform');
      if (cur.panX === next.panX && cur.panY === next.panY && cur.zoom === next.zoom) {
        return false;
      }
      return change('transform', next, {
        reason: details?.reason ?? 'imperative',
        source: details?.source,
      });
    };

    const stageCenter = (): ViewportPoint => {
      const s = ctx.store.get();
      return { x: s.width / 2, y: s.height / 2 };
    };

    return {
      getNodes: () => change.latest('nodes'),
      getEdges: () => change.latest('edges'),
      getSelectedNodeId: latestSelectedNodeId,
      getSelectedEdgeId: () => ctx.store.get().selectedEdgeId,
      getTransform: () => change.latest('transform'),
      getPendingOutputPort: () => ctx.store.get().pendingOutputPort,
      getStatusMessage: () => ctx.store.get().statusMessage,
      selectNode,
      selectNextNode: (d) => cycleNode(1, d),
      selectPrevNode: (d) => cycleNode(-1, d),
      moveNode,
      nudgeNode,
      startConnection,
      completeConnection,
      cancelConnection,
      setTransform,
      panBy: (deltaX, deltaY, d) =>
        setTransform(panViewport(change.latest('transform'), deltaX, deltaY), {
          reason: 'pan',
          source: 'pointer',
          ...d,
        }),
      zoomIn: (anchor, d) =>
        setTransform(
          stepViewportZoom(change.latest('transform'), ZOOM_STEP_IN, anchor ?? stageCenter()),
          {
            reason: 'zoom',
            source: 'pointer',
            ...d,
          },
        ),
      zoomOut: (anchor, d) =>
        setTransform(
          stepViewportZoom(change.latest('transform'), ZOOM_STEP_OUT, anchor ?? stageCenter()),
          {
            reason: 'zoom',
            source: 'pointer',
            ...d,
          },
        ),
      zoomAt: (nextZoom, anchor, d) =>
        setTransform(zoomViewportAtPoint(change.latest('transform'), nextZoom, anchor), {
          reason: 'zoom',
          source: 'pointer',
          ...d,
        }),
      resetTransform: (d) =>
        setTransform(DEFAULT_VIEWPORT_TRANSFORM, {
          reason: 'reset',
          source: 'pointer',
          ...d,
        }),
      fitToView: (d) => {
        const s = ctx.store.get();
        const curNodes = change.latest('nodes');
        const next =
          curNodes.length === 0
            ? DEFAULT_VIEWPORT_TRANSFORM
            : fitBoundsToViewport(computeFlowNodeBounds(curNodes), {
                width: s.width,
                height: s.height,
              });
        return setTransform(next, {
          reason: 'fit',
          source: 'pointer',
          ...d,
        });
      },
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, { readonly disabled: boolean; readonly readOnly: boolean }>({
      role: 'region',
      state: (s) => ({ disabled: s.disabled, readOnly: s.readOnly }),
      attrs: (s) => ({
        'aria-label': s.ariaLabel,
        'data-node-count': String(s.nodes.length),
        'data-edge-count': String(s.edges.length),
        'data-zoom': String(Math.round(s.transform.zoom * 100)),
        ...(s.readOnly ? { 'data-readonly': '' } : {}),
        ...(s.disabled ? { 'data-disabled': '' } : {}),
      }),
      keys: ['Escape'],
      on: {
        keyDown: (ev, c) => {
          if (ev.key === 'Escape' && c.api.cancelConnection()) {
            ev.stopPropagation();
          }
        },
      },
    }),
    toolbar: slot<BaseSlotProps, { readonly disabled: boolean }>({
      role: 'toolbar',
      keys: { none: 'Viewport action buttons are direct Tab stops handled individually.' },
      state: (s) => ({ disabled: s.disabled }),
      attrs: (s) => ({
        'aria-label': `${s.ariaLabel} controls`,
        'aria-orientation': 'horizontal',
      }),
    }),
    statusBanner: slot<BaseSlotProps, { readonly invalid: boolean; readonly active: boolean }>({
      role: 'status',
      present: (s) =>
        s.pendingOutputPort !== null || (s.statusMessage !== null && s.statusMessage.length > 0),
      state: (s) => ({
        invalid: s.statusTone === 'danger',
        active: s.pendingOutputPort !== null,
      }),
      attrs: (s) => ({
        'aria-live': 'polite',
        'aria-label': s.statusMessage ?? PENDING_PORT_PROMPT,
        'data-status-tone': s.statusTone ?? 'info',
      }),
    }),
    stage: slot<
      BaseSlotProps,
      { readonly active: boolean; readonly disabled: boolean; readonly readOnly: boolean }
    >({
      role: 'group',
      state: (s) => ({
        active: s.panDrag !== null,
        disabled: s.disabled,
        readOnly: s.readOnly,
      }),
      attrs: (s) => ({
        'aria-label': `${s.ariaLabel} canvas`,
        'data-zoom': String(Math.round(s.transform.zoom * 100)),
        'data-pan-x': String(Math.round(s.transform.panX)),
        'data-pan-y': String(Math.round(s.transform.panY)),
        ...(s.panDrag !== null ? { 'data-panning': '' } : {}),
        ...(s.readOnly ? { 'data-readonly': '' } : {}),
        ...(s.disabled ? { 'data-disabled': '' } : {}),
      }),
      keys: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Escape'],
      on: {
        pointerDown: (ev, c) => handleStagePan('down', ev, c),
        pointerMove: (ev, c) => handleStagePan('move', ev, c),
        pointerUp: (ev, c) => handleStagePan('up', ev, c),
        wheel: (ev, c) => handleStageWheel(ev, c.state, c.api),
        keyDown: (ev, c) => handleStageKeyDown(ev, c.state, c.api),
      },
    }),
    empty: slot<BaseSlotProps>({
      role: 'status',
      present: (s) => s.nodes.length === 0,
      attrs: () => ({
        'aria-live': 'polite',
        'aria-label': 'Empty flow graph',
      }),
    }),
    node: slot<
      FlowNodeSlotProps,
      { readonly selected: boolean; readonly disabled: boolean; readonly readOnly: boolean }
    >({
      role: 'group',
      focus: 'tab-stop',
      props: {
        id: 'string',
        label: 'string',
        status: 'string',
        x: 'number',
        y: 'number',
      },
      press: ({ props, api }, ev) => {
        api.selectNode(props.id, {
          reason: 'node-select',
          source: ev?.source ?? 'pointer',
        });
      },
      keys: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Escape'],
      on: {
        pointerDown: (ev) => {
          ev.stopPropagation();
        },
        keyDown: (ev, c) => handleNodeKeyDown(ev, c.props.id, c.state, c.api),
      },
      state: (s, { props }) => ({
        selected: s.selectedNodeId === props.id,
        disabled: s.disabled,
        readOnly: s.readOnly,
      }),
      attrs: (s, { props }) => {
        const selected = s.selectedNodeId === props.id;
        return {
          'aria-label': `${props.label}, ${props.status}${selected ? ', selected' : ''}`,
          'data-node-id': props.id,
          'data-status': props.status,
          'data-x': String(props.x),
          'data-y': String(props.y),
          ...(selected ? { 'data-selected': '' } : {}),
          ...(s.disabled ? { 'data-disabled': '' } : {}),
        };
      },
    }),
    port: slot<
      FlowPortSlotProps,
      {
        readonly pressed: boolean;
        readonly active: boolean;
        readonly disabled: boolean;
        readonly readOnly: boolean;
      }
    >({
      role: 'button',
      focus: 'tab-stop',
      props: {
        id: 'string',
        nodeId: 'string',
        portId: 'string',
        label: 'string',
        side: 'string',
        dataType: 'string',
      },
      press: ({ props, state, api }, ev) => {
        if (state.disabled || state.readOnly) return;
        if (props.side === 'output') {
          api.startConnection(props.nodeId, props.portId);
          return;
        }
        if (state.pendingOutputPort !== null) {
          api.completeConnection(props.nodeId, props.portId, {
            reason: 'port-connect',
            source: ev?.source ?? 'pointer',
          });
        }
      },
      keys: ['Escape'],
      on: {
        pointerDown: (ev) => {
          ev.stopPropagation();
        },
        keyDown: (ev, c) => {
          if (ev.key === 'Escape' && c.api.cancelConnection()) {
            ev.stopPropagation();
          }
        },
      },
      state: (s, { props }) => {
        const isPendingSource =
          props.side === 'output' &&
          s.pendingOutputPort !== null &&
          s.pendingOutputPort.nodeId === props.nodeId &&
          s.pendingOutputPort.portId === props.portId;
        return {
          pressed: isPendingSource,
          active: isPendingSource,
          disabled: s.disabled,
          readOnly: s.readOnly,
        };
      },
      attrs: (s, { props }) => {
        const isPendingSource =
          props.side === 'output' &&
          s.pendingOutputPort !== null &&
          s.pendingOutputPort.nodeId === props.nodeId &&
          s.pendingOutputPort.portId === props.portId;
        const sideLabel = props.side === 'output' ? 'Output' : 'Input';
        const typeSuffix = props.dataType !== undefined ? ` (${props.dataType})` : '';
        return {
          'aria-label': `${sideLabel} port ${props.label}${typeSuffix}`,
          'aria-pressed': isPendingSource ? 'true' : 'false',
          'data-node-id': props.nodeId,
          'data-port-id': props.portId,
          'data-port-side': props.side,
          ...(props.dataType !== undefined ? { 'data-port-type': props.dataType } : {}),
        };
      },
    }),
  }),
  agent: {
    actions: [
      'selectNode',
      'selectNextNode',
      'selectPrevNode',
      'moveNode',
      'nudgeNode',
      'startConnection',
      'completeConnection',
      'cancelConnection',
      'panBy',
      'zoomIn',
      'zoomOut',
      'resetTransform',
      'fitToView',
    ],
  },
});

/** Creates an external imperative controller handle for `flow-graph`. */
export function createFlowGraphController(): FlowGraphController {
  return createController<FlowGraphApi>();
}

/** Renders a `flow-graph` directed node-and-port canvas into GPUI elements. */
export function renderFlowGraph(
  context: KitRenderContext | undefined,
  options: FlowGraphRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { density, emptyMessage, instance: explicitInstance, ...primitiveOptions } = options;
  const instance = mountPrimitive(flowGraphPrimitive, primitiveOptions, env, explicitInstance);
  const state = instance.getState();
  const tokens = env.tokens;
  const effDensity: KitDensity = density ?? env.density ?? 'regular';
  const shared = { instance, context, density: effDensity };

  const toolbarReadout = div()
    .id(`${options.id}-toolbar-readout`)
    .font_family(READOUT_FONT)
    .text_size(tokens.fontSize.xs)
    .text_color(tokens.colors.soft)
    .child(formatToolbarSummary(state));

  const toolbarControls = h_flex()
    .id(`${options.id}-toolbar-actions`)
    .items_center()
    .gap(tokens.space.s4)
    .children([
      renderButton(context, {
        id: `${options.id}-zoom-out`,
        label: '-',
        ariaLabel: 'Zoom out',
        variant: 'outline',
        size: 'xs',
        density: effDensity,
        disabled: state.disabled,
        onPress: () => {
          instance.api.zoomOut(undefined, { reason: 'zoom', source: 'pointer' });
        },
      }),
      renderButton(context, {
        id: `${options.id}-zoom-in`,
        label: '+',
        ariaLabel: 'Zoom in',
        variant: 'outline',
        size: 'xs',
        density: effDensity,
        disabled: state.disabled,
        onPress: () => {
          instance.api.zoomIn(undefined, { reason: 'zoom', source: 'pointer' });
        },
      }),
      renderButton(context, {
        id: `${options.id}-zoom-reset`,
        label: '100%',
        ariaLabel: 'Reset zoom to 100%',
        variant: 'outline',
        size: 'xs',
        density: effDensity,
        disabled: state.disabled,
        onPress: () => {
          instance.api.resetTransform({ reason: 'reset', source: 'pointer' });
        },
      }),
      renderButton(context, {
        id: `${options.id}-zoom-fit`,
        label: 'Fit',
        ariaLabel: 'Fit graph to viewport',
        variant: 'outline',
        size: 'xs',
        density: effDensity,
        disabled: state.disabled,
        onPress: () => {
          instance.api.fitToView({ reason: 'fit', source: 'pointer' });
        },
      }),
    ]);

  const toolbarEl = renderPart({
    ...shared,
    part: instance.part('toolbar'),
    container: 'row',
    children: [toolbarReadout, toolbarControls],
  });

  const statusText =
    state.statusMessage ?? (state.pendingOutputPort !== null ? PENDING_PORT_PROMPT : '');
  const statusBannerEl = renderPart({
    ...shared,
    part: instance.part('statusBanner'),
    container: 'row',
    children: statusText.length > 0 ? [statusText] : [],
  });

  const nodeMap = new Map<string, FlowNodeSpec>();
  for (let i = 0; i < state.nodes.length; i += 1) {
    const n = state.nodes[i];
    if (n !== undefined) {
      nodeMap.set(n.id, n);
    }
  }

  const edgeShapes = buildEdgeVectorShapes(options.id, state, nodeMap, tokens);
  const nodeOverlays = buildNodeElements(options.id, state, instance, context, effDensity, tokens);

  const stageChildren: NativeElement[] = [];
  if (state.nodes.length === 0) {
    const emptyEl = renderPart({
      ...shared,
      part: instance.part('empty'),
      container: 'column',
      children: [emptyMessage ?? 'No workflow nodes configured.'],
    });
    if (emptyEl !== null) {
      stageChildren.push(emptyEl);
    }
  } else {
    stageChildren.push(
      renderVectorSurface({
        id: `${options.id}-surface`,
        width: state.width,
        height: state.height,
        shapes: edgeShapes,
        overlayNodes: nodeOverlays,
      }),
    );
  }

  const stageEl = renderPart({
    ...shared,
    part: instance.part('stage'),
    windowDrag: true,
    styleOverride: {
      width: state.width,
      height: state.height,
    },
    children: stageChildren,
  });

  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'column',
      styleOverride: {
        width: state.width,
      },
      children: [toolbarEl, statusBannerEl, stageEl],
    }) ?? div().id(options.id)
  );
}

function resolveInitialState(opts: FlowGraphOptions): FlowGraphStoreState {
  const nodes = opts.nodes ?? opts.defaultNodes ?? EMPTY_NODES;
  const edges = opts.edges ?? opts.defaultEdges ?? EMPTY_EDGES;
  const transform = opts.transform ?? opts.defaultTransform ?? DEFAULT_VIEWPORT_TRANSFORM;
  const selectedNodeId =
    opts.selectedNodeId !== undefined ? opts.selectedNodeId : (opts.defaultSelectedNodeId ?? null);
  return {
    nodes,
    edges,
    width: resolvePositive(opts.width, DEFAULT_WIDTH),
    height: resolvePositive(opts.height, DEFAULT_HEIGHT),
    transform,
    selectedNodeId,
    selectedEdgeId: opts.selectedEdgeId ?? null,
    snapStep: resolvePositive(opts.snapStep, DEFAULT_SNAP_STEP),
    readOnly: opts.readOnly === true,
    disabled: opts.disabled === true,
    ariaLabel: opts.ariaLabel ?? 'Flow graph',
    pendingOutputPort: null,
    statusMessage: null,
    statusTone: null,
    panDrag: null,
  };
}

function syncGraphState(opts: FlowGraphOptions, prev: FlowGraphStoreState): FlowGraphStoreState {
  const disabled = opts.disabled === true;
  const readOnly = opts.readOnly === true;
  const locked = disabled || readOnly;
  return {
    nodes: opts.nodes !== undefined ? opts.nodes : prev.nodes,
    edges: opts.edges !== undefined ? opts.edges : prev.edges,
    width: resolvePositive(opts.width, prev.width),
    height: resolvePositive(opts.height, prev.height),
    transform: opts.transform !== undefined ? opts.transform : prev.transform,
    selectedNodeId: opts.selectedNodeId !== undefined ? opts.selectedNodeId : prev.selectedNodeId,
    selectedEdgeId: opts.selectedEdgeId !== undefined ? opts.selectedEdgeId : prev.selectedEdgeId,
    snapStep: resolvePositive(opts.snapStep, prev.snapStep),
    readOnly,
    disabled,
    ariaLabel: opts.ariaLabel ?? prev.ariaLabel,
    pendingOutputPort: locked ? null : prev.pendingOutputPort,
    statusMessage: locked ? null : prev.statusMessage,
    statusTone: locked ? null : prev.statusTone,
    panDrag: disabled ? null : prev.panDrag,
  };
}

function resolvePositive(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}

function formatToolbarSummary(state: FlowGraphStoreState): string {
  const zoomPct = Math.round(state.transform.zoom * 100);
  const modeSuffix = state.readOnly ? ' · read-only' : '';
  return `${zoomPct}% · ${state.nodes.length} nodes · ${state.edges.length} edges${modeSuffix}`;
}

function resolveStatusColor(status: FlowNodeStatus, tokens: KitTokens): Color {
  switch (status) {
    case 'running':
      return tokens.colors.accent;
    case 'complete':
      return tokens.colors.success;
    case 'warning':
      return tokens.colors.warning;
    case 'error':
      return tokens.colors.danger;
    case 'idle':
      return tokens.colors.muted;
  }
}

function buildEdgeVectorShapes(
  graphId: string,
  state: FlowGraphStoreState,
  nodeMap: ReadonlyMap<string, FlowNodeSpec>,
  tokens: KitTokens,
): VectorShapeSpec[] {
  const shapes: VectorShapeSpec[] = [];
  const dashPattern: readonly number[] = [tokens.space.s6, tokens.space.s4];

  for (let i = 0; i < state.edges.length; i += 1) {
    const edge = state.edges[i];
    if (edge === undefined) continue;
    const fromNode = nodeMap.get(edge.fromNodeId);
    const toNode = nodeMap.get(edge.toNodeId);
    if (fromNode === undefined || toNode === undefined) continue;
    const fromAnchor = resolveFlowPortAnchor(fromNode, edge.fromPortId);
    const toAnchor = resolveFlowPortAnchor(toNode, edge.toPortId);
    if (fromAnchor === null || toAnchor === null) continue;

    const fromScreen = worldToScreen(fromAnchor, state.transform);
    const toScreen = worldToScreen(toAnchor, state.transform);
    const sampled = sampleFlowEdgePolyline(fromScreen, toScreen, EDGE_CURVE_SAMPLES);

    const isSelected = state.selectedEdgeId !== null && edge.id === state.selectedEdgeId;
    const isActive = edge.active === true;
    const strokeColor = state.disabled
      ? tokens.colors.soft
      : isSelected || isActive
        ? tokens.colors.accent
        : tokens.colors.series1;
    const strokeWidth = isSelected || isActive ? tokens.stroke.strong : tokens.stroke.medium;

    shapes.push({
      id: `${graphId}-edge-${edge.id}`,
      points: sampled.points,
      strokeColor,
      strokeWidth,
      dashArray: isSelected ? dashPattern : undefined,
    });
  }

  if (state.pendingOutputPort !== null) {
    const draftNode = nodeMap.get(state.pendingOutputPort.nodeId);
    if (draftNode !== undefined) {
      const draftAnchor = resolveFlowPortAnchor(draftNode, state.pendingOutputPort.portId);
      if (draftAnchor !== null) {
        const fromScreen = worldToScreen(draftAnchor, state.transform);
        const toScreen: ViewportPoint = {
          x: fromScreen.x + DRAFT_EDGE_STUB_DX,
          y: fromScreen.y,
        };
        const sampled = sampleFlowEdgePolyline(fromScreen, toScreen, EDGE_CURVE_SAMPLES);
        shapes.push({
          id: `${graphId}-edge-draft`,
          points: sampled.points,
          strokeColor: state.statusTone === 'danger' ? tokens.colors.danger : tokens.colors.accent,
          strokeWidth: tokens.stroke.strong,
          dashArray: dashPattern,
        });
      }
    }
  }

  return shapes;
}

function buildNodeElements(
  graphId: string,
  state: FlowGraphStoreState,
  instance: ReturnType<typeof flowGraphPrimitive.create>,
  context: KitRenderContext | undefined,
  density: KitDensity,
  tokens: KitTokens,
): NativeElement[] {
  const overlays: NativeElement[] = [];
  const zoom = state.transform.zoom;

  for (let i = 0; i < state.nodes.length; i += 1) {
    const node = state.nodes[i];
    if (node === undefined) continue;
    const status: FlowNodeStatus = node.status ?? 'idle';
    const screenPos = worldToScreen({ x: node.x, y: node.y }, state.transform);
    const screenW = Math.max(MIN_NODE_SCREEN_WIDTH, Math.round(node.width * zoom));
    const screenH = Math.max(MIN_NODE_SCREEN_HEIGHT, Math.round(node.height * zoom));

    const headerRow = h_flex()
      .id(`${graphId}-node-${node.id}-header`)
      .w_full()
      .items_center()
      .gap(tokens.space.s4)
      .children([
        div()
          .id(`${graphId}-node-${node.id}-status`)
          .flex_shrink(tokens.space.s0)
          .font_family(READOUT_FONT)
          .text_size(tokens.fontSize.xs)
          .text_color(resolveStatusColor(status, tokens))
          .child(STATUS_GLYPH[status]),
        div()
          .id(`${graphId}-node-${node.id}-title`)
          .flex_grow(tokens.space.s1)
          .min_w(tokens.space.s0)
          .truncate()
          .font_family(HEADING_FONT)
          .text_size(tokens.fontSize.xs)
          .font_weight(tokens.fontWeight.semibold)
          .text_color(tokens.colors.foreground)
          .child(node.label),
      ]);

    const nodeBody: NativeElement[] = [headerRow];

    if (node.subtitle !== undefined && node.subtitle.length > 0) {
      nodeBody.push(
        div()
          .id(`${graphId}-node-${node.id}-subtitle`)
          .w_full()
          .truncate()
          .font_family(READOUT_FONT)
          .text_size(tokens.fontSize.nano)
          .text_color(tokens.colors.soft)
          .child(node.subtitle),
      );
    }

    const inputs = node.inputs ?? [];
    const outputs = node.outputs ?? [];
    if (inputs.length > 0 || outputs.length > 0) {
      const portColumns: NativeElement[] = [];
      if (inputs.length > 0) {
        portColumns.push(
          v_flex()
            .id(`${graphId}-node-${node.id}-inputs`)
            .gap(tokens.space.s2)
            .items_start()
            .children(renderNodePortButtons(node.id, inputs, state, instance, context, density)),
        );
      }
      if (outputs.length > 0) {
        portColumns.push(
          v_flex()
            .id(`${graphId}-node-${node.id}-outputs`)
            .gap(tokens.space.s2)
            .items_end()
            .children(renderNodePortButtons(node.id, outputs, state, instance, context, density)),
        );
      }

      const portsRow = h_flex()
        .id(`${graphId}-node-${node.id}-ports`)
        .w_full()
        .items_start()
        .gap(tokens.space.s6);
      if (inputs.length > 0 && outputs.length > 0) {
        portsRow.justify_between();
      } else if (outputs.length > 0) {
        portsRow.justify_end();
      } else {
        portsRow.justify_start();
      }
      portsRow.children(portColumns);
      nodeBody.push(portsRow);
    }

    const nodePart = renderPart({
      instance,
      context,
      density,
      container: 'column',
      tone: STATUS_TONE[status],
      part: instance.part('node', {
        id: node.id,
        label: node.label,
        status,
        x: node.x,
        y: node.y,
      }),
      styleOverride: {
        position: 'absolute',
        inset: {
          left: Math.round(screenPos.x),
          top: Math.round(screenPos.y),
        },
        width: screenW,
        minHeight: screenH,
      },
      children: nodeBody,
    });
    if (nodePart !== null) {
      overlays.push(nodePart);
    }
  }

  return overlays;
}

function renderNodePortButtons(
  nodeId: string,
  ports: readonly FlowPortSpec[],
  state: FlowGraphStoreState,
  instance: ReturnType<typeof flowGraphPrimitive.create>,
  context: KitRenderContext | undefined,
  density: KitDensity,
): NativeElement[] {
  const buttons: NativeElement[] = [];
  for (let i = 0; i < ports.length; i += 1) {
    const port = ports[i];
    if (port === undefined) continue;
    const isPending =
      port.side === 'output' &&
      state.pendingOutputPort !== null &&
      state.pendingOutputPort.nodeId === nodeId &&
      state.pendingOutputPort.portId === port.id;
    const pinGlyph = isPending ? '●' : '◦';
    const text = port.side === 'input' ? `${pinGlyph} ${port.label}` : `${port.label} ${pinGlyph}`;
    const extraStates: readonly SkinStateKey[] | undefined = isPending
      ? ['pressed', 'active']
      : undefined;
    const tooltip = port.dataType !== undefined ? `${port.label} (${port.dataType})` : port.label;

    const portEl = renderPart({
      instance,
      context,
      density,
      container: 'row',
      variant: port.side,
      extraStates,
      tooltip,
      part: instance.part('port', {
        id: `${nodeId}-${port.side}-${port.id}`,
        nodeId,
        portId: port.id,
        label: port.label,
        side: port.side,
        dataType: port.dataType,
      }),
      children: [text],
    });
    if (portEl !== null) {
      buttons.push(portEl);
    }
  }
  return buttons;
}

function handleStagePan(phase: 'down' | 'move' | 'up', ev: KitPointerEvent, c: StageDragCtx): void {
  if (phase === 'up') {
    if (c.state.panDrag !== null) {
      c.store.set({ panDrag: null });
    }
    return;
  }
  if (c.state.disabled) return;
  if (phase === 'down') {
    c.store.set({
      panDrag: {
        startX: ev.x,
        startY: ev.y,
        origin: c.api.getTransform(),
      },
    });
    return;
  }
  const drag = c.state.panDrag;
  if (drag === null) return;
  const next = panViewport(drag.origin, ev.x - drag.startX, ev.y - drag.startY);
  c.api.setTransform(next, { reason: 'pan', source: 'pointer' });
}

function handleStageWheel(ev: KitWheelEvent, state: FlowGraphStoreState, api: FlowGraphApi): void {
  if (state.disabled || ev.deltaY === 0) return;
  const factor = ev.deltaY < 0 ? WHEEL_ZOOM_IN : WHEEL_ZOOM_OUT;
  const anchor: ViewportPoint = {
    x: Number.isFinite(ev.x) ? ev.x : state.width / 2,
    y: Number.isFinite(ev.y) ? ev.y : state.height / 2,
  };
  const current = api.getTransform();
  api.zoomAt(current.zoom * factor, anchor, { reason: 'zoom', source: 'pointer' });
  ev.stopPropagation();
}

function handleStageKeyDown(ev: KitKeyEvent, state: FlowGraphStoreState, api: FlowGraphApi): void {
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

function handleNodeKeyDown(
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
