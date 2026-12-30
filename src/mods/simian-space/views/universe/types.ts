import type { Context } from 'gpui-kit';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type {
  ScanMode,
  SelectionTarget,
  SimianSpaceSnapshot,
  UniverseScale,
} from '../../model/types.ts';
import type { UiTokens } from '../../ui/tokens.ts';

export interface UniverseViewHandlers {
  onClickMachine: (machineId: string, clickCount: number, cx: Context) => void;
  onZoomMachine: (machineId: string, cx: Context) => void;
  onClickSystem: (systemId: string, clickCount: number, cx: Context) => void;
  onZoomSystem: (systemId: string, cx: Context) => void;
  onClickPlanet: (planetId: string, clickCount: number, cx: Context) => void;
  onSelectPlanet: (planetId: string, cx: Context) => void;
  onZoomPlanet: (planetId: string, cx: Context) => void;
  onSelectExchange: (exchangeId: string, cx: Context) => void;
  onSelectWorkstation: (workstationId: string, cx: Context) => void;
  onJumpToIssue: (factoryId: string, cardKey: string, cx: Context) => void;
  onToggleExpandedList: (key: string, cx: Context) => void;
}

export interface UniverseCanvasProps {
  canvasWidth: number;
  canvasHeight: number;
  expandedLists: ReadonlySet<string>;
  t: UiTokens;
  snapshot: SimianSpaceSnapshot;
  index: SnapshotIndex;
  scale: UniverseScale;
  scan: ScanMode;
  machineId: string | null;
  systemId: string | null;
  planetId: string | null;
  selection: SelectionTarget;
  reducedMotion: boolean;
  preferDirectoriesWhenEmpty: boolean;
  nowMs: number;
  handlers: UniverseViewHandlers;
}
