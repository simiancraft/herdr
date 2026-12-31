/** Shared domain view contracts and row caps for the Inspector panel. */

import type { InputState, ScrollHandle, VirtualListScrollHandle } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import type { ActionAvailability, BodyActionSet } from '../../model/actions.ts';
import type { StationExitStepKind } from '../../model/factory/layout.ts';
import type { FamilySummary } from '../../model/family.ts';
import type { EventsModePresentation } from '../../model/mode.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type { Body, SelectionTarget, SimianSpaceSnapshot } from '../../model/types.ts';
import type { UiTokens } from '../../ui/tokens.ts';

export const MAX_INSPECTOR_ROWS = 16;

interface InspectorHandlers {
  onCloseInspector: (cx: Context) => void;
  onZoomMachine: (machineId: string, cx: Context) => void;
  onZoomSystem: (systemId: string, cx: Context) => void;
  onZoomPlanet: (bodyId: string, cx: Context) => void;
  onSelectPlanet: (bodyId: string, cx: Context) => void;
  onSelectExchange: (exchangeId: string, cx: Context) => void;
  onSelectWorkstation: (workstationId: string, cx: Context) => void;
  onSelectIssue: (
    factoryId: string,
    cardId: string,
    fromStationId: string | null,
    cx: Context,
    sourceScrollIndex?: number | null,
  ) => void;
  onFollowStationExit: (factoryId: string, stationId: string, cx: Context) => void;
  onStepStationExits: (
    direction: -1 | 1,
    step: StationExitStepKind,
    visibleCount: number,
    totalExits: number,
    cx: Context,
  ) => void;
  onBackToStation: (
    factoryId: string,
    stationId: string,
    anchorCardId: string,
    cx: Context,
  ) => void;
  onJumpToIssue: (factoryId: string, cardKey: string, cx: Context) => void;
  onShowFamily: (familyKey: string, cx: Context) => void;
  onPeekAgent: (body: Body, cx: Context) => void;
  onAssistAgent: (body: Body, cx: Context) => void;
  onFocusAgent: (body: Body, cx: Context) => void;
  onTogglePinAgent: (body: Body, cx: Context) => void;
  onOpenExternalUrl: (url: string, cx: Context) => void;
  onToggleExpandedList: (key: string, cx: Context) => void;
  onOpenUsageSettings?: (cx: Context) => void;
}

export interface InspectorProps {
  issue?: import('../../model/factory/issue.ts').IssueReading | null;
  flow?: ((body: Body) => NativeElement) | undefined;
  pictures?: import('../../bodies/close-orbit.ts').SystemPictures | undefined;
  t: UiTokens;
  snapshot: SimianSpaceSnapshot;
  index: SnapshotIndex;
  selection: SelectionTarget;
  bodyActionsFor: (body: Body) => BodyActionSet;
  attentionAssistFor: (bodyPresent: boolean) => ActionAvailability;
  externalUrlActionFor: (url: string | null) => ActionAvailability;
  eventsPresentation: EventsModePresentation;
  /** When true on a planet inspector, hides the redundant Zoom button. */
  isZoomed?: boolean;
  fromTree?: boolean;
  nowMs: number;
  canvasHeight: number;
  expandedLists: ReadonlySet<string>;
  laneFilter: string;
  laneSearchInput: InputState;
  stationExitStart?: number;
  inspectorScrollHandle?: ScrollHandle | null;
  laneScrollHandle?: VirtualListScrollHandle | null;
  familyKey: string | null;
  family: FamilySummary | null;
  handlers: InspectorHandlers;
}
