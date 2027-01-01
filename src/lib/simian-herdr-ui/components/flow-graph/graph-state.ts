/** What a flow graph keeps between two redraws, and the calls its parts make to change it. */

import type {
  FlowConnectionValidation,
  FlowEdgeSpec,
  FlowNodeSpec,
  FlowPortSide,
} from '../../behaviors/connect.ts';
import type { ViewportPoint, ViewportTransform } from '../../behaviors/viewport.ts';
import type { BaseSlotProps } from '../../define-primitive.ts';
import type { ChangeDispatchOptions, Store } from '../../store.ts';

export type FlowGraphChangeReason =
  'node-select' | 'node-move' | 'port-connect' | 'pan' | 'zoom' | 'fit' | 'reset' | 'imperative';

interface PendingFlowOutputPort {
  readonly nodeId: string;
  readonly portId: string;
}

type FlowGraphActiveDrag =
  | {
      readonly kind: 'pan';
      readonly startX: number;
      readonly startY: number;
      readonly origin: ViewportTransform;
    }
  | {
      readonly kind: 'node';
      readonly nodeId: string;
      readonly startX: number;
      readonly startY: number;
      readonly originNodeX: number;
      readonly originNodeY: number;
      readonly zoom: number;
    }
  | {
      readonly kind: 'wire';
      readonly fromNodeId: string;
      readonly fromPortId: string;
      readonly startX: number;
      readonly startY: number;
      readonly stageOriginX: number;
      readonly stageOriginY: number;
      readonly pointerLocalX: number;
      readonly pointerLocalY: number;
      readonly moved: boolean;
    };

export interface FlowGraphApi {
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

export interface FlowGraphStoreState {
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
  readonly stageOrigin: ViewportPoint;
  readonly activeDrag: FlowGraphActiveDrag | null;
}

export interface FlowPortSlotProps extends BaseSlotProps {
  readonly id: string;
  readonly nodeId: string;
  readonly portId: string;
  readonly label: string;
  readonly side: FlowPortSide;
  readonly dataType?: string | undefined;
}

export type StageDragCtx = {
  readonly state: FlowGraphStoreState;
  readonly api: FlowGraphApi;
  readonly store: Store<FlowGraphStoreState>;
};

export const MIN_NODE_SCREEN_WIDTH = 96;
export const MIN_NODE_SCREEN_HEIGHT = 48;
