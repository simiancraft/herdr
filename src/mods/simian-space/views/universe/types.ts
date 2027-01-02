import type { Context } from 'gpui-kit';
import type { Lens } from '../../model/select/lens.ts';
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
  onZoomUniverse: (cx: Context) => void;
  onClickSystem: (systemId: string, clickCount: number, cx: Context) => void;
  onZoomSystem: (systemId: string, cx: Context, bodyId?: string) => void;
  onClickPlanet: (planetId: string, clickCount: number, cx: Context) => void;
  onSelectPlanet: (planetId: string, cx: Context) => void;
  onZoomPlanet: (planetId: string, cx: Context) => void;
  onSelectExchange: (exchangeId: string, cx: Context) => void;
  onSelectWorkstation: (workstationId: string, cx: Context) => void;
  onJumpToIssue: (factoryId: string, cardKey: string, cx: Context) => void;
  onToggleExpandedList: (key: string, cx: Context) => void;
  onOpenDataSettings: (cx: Context) => void;
}

export interface UniverseCanvasProps {
  /** The solar system screen's styles, card words, and row position. */
  systemScene?: import('./band/types.ts').SystemScene | undefined;
  /** What a planet's own screen takes besides the snapshot. */
  planetScreen?: import('./planet/types.ts').PlanetScreen | undefined;
  pictures?: import('../../bodies/close-orbit.ts').SystemPictures | undefined;
  openTerminal?: ((body: import('../../model/types.ts').Body, cx: Context) => void) | undefined;
  terminalAction?:
    | ((
        body: import('../../model/types.ts').Body,
      ) => import('../../model/actions.ts').ActionAvailability)
    | undefined;
  focusAgent?: ((body: import('../../model/types.ts').Body, cx: Context) => void) | undefined;
  focusAction?:
    | ((
        body: import('../../model/types.ts').Body,
      ) => import('../../model/actions.ts').ActionAvailability)
    | undefined;
  machineSlots?: ReadonlyMap<string, number>;
  railWidth?: number;
  /** How far the small map reaches up from the lower end of the rail. */
  smallMapReach?: number;
  overlayWidth?: number;
  /** What the line of hints for the keyboard takes of the lower end of the page. */
  hintHeight?: number;
  layoutWidth?: number;
  canvasWidth: number;
  canvasHeight: number;
  expandedLists: ReadonlySet<string>;
  t: UiTokens;
  snapshot: SimianSpaceSnapshot;
  index: SnapshotIndex;
  scale: UniverseScale;
  scan: ScanMode;
  /** The question asked of the map or of the system: its answers stand out, all others step back. */
  lens?: Lens | null;
  machineId: string | null;
  systemId: string | null;
  planetId: string | null;
  selection: SelectionTarget;
  reducedMotion: boolean;
  preferDirectoriesWhenEmpty: boolean;
  nowMs: number;
  handlers: UniverseViewHandlers;
}
