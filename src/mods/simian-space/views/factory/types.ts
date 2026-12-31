/** Shared domain view contracts for the Factory screen and its sub-components. */

import type { ScrollHandle } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import type { FactoryLoadState } from '../../model/factory/load.ts';
import type { ResolvedFactoryLook } from '../../model/factory/looks.ts';
import type { FamilySummary } from '../../model/family.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type { FactoryColumn, SelectionTarget } from '../../model/types.ts';
import type { UiTokens } from '../../ui/tokens.ts';

export interface FactoryViewHandlers {
  onSelectStation: (factoryId: string, stationId: string, cx: Context) => void;
  onSelectUnclassified: (factoryId: string, cx: Context) => void;
  onSelectIssue: (
    factoryId: string,
    cardId: string,
    fromStationId: string | null,
    cx: Context,
  ) => void;
  onTogglePhase: (phaseId: string, cx: Context) => void;
  onFocusPhase: (phaseId: string, cx: Context) => void;
  onSelectBranch: (branch: FactoryColumn, cx: Context) => void;
  onClearFamily: (cx: Context) => void;
  onRetryFactory?: (id: string, cx: Context) => void;
  onRefreshBoard: (cx: Context) => void;
}

export interface FactoryViewProps {
  registered?: boolean;
  /** The score of the opened factory, above the stations. */
  lifeZone?: NativeElement | null;
  summaryFactory?: import('../../model/types.ts').Factory | null;
  factoryLook?: ResolvedFactoryLook | undefined;
  unavailableFor?: string | null;
  toggleUnavailable?: (id: string, cx: Context) => void;
  t: UiTokens;
  loadState: FactoryLoadState;
  configNotice?: string | null | undefined;
  cacheNotice?: string | null | undefined;
  index: SnapshotIndex;
  selection: SelectionTarget;
  collapsedPhases: ReadonlySet<string>;
  focusedPhaseId: string | null;
  narrowBranch: FactoryColumn;
  family: FamilySummary | null;
  canvasWidth: number;
  canvasHeight: number;
  scrollHandle?: ScrollHandle | null | undefined;
  nowMs: number;
  handlers: FactoryViewHandlers;
}
