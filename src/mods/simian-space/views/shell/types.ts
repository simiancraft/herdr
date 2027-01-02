/** Shared prop and handler contracts for the persistent shell chrome zones. */

import type { Context } from 'gpui-kit';
import type { ResolvedFactoryLook } from '../../model/factory/looks.ts';
import type { ShellModePresentation } from '../../model/mode.ts';
import type { Lens } from '../../model/select/lens.ts';
import type { ScanGaps } from '../../model/select/scan-gaps.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type {
  ScanMode,
  SettingsSection,
  SimianSpaceSnapshot,
  TopTab,
  UniverseScale,
} from '../../model/types.ts';
import type { UiTokens } from '../../ui/tokens.ts';
import type { HeaderRoom } from './layout.ts';
import type { LegendMark } from './parts/legend-mark.ts';

export interface ShellHandlers {
  onAddFactory: (cx: Context) => void;
  onSelectTab: (tab: TopTab, cx: Context) => void;
  onSelectScan: (scan: ScanMode, cx: Context) => void;
  onBack: (cx: Context) => void;
  onCrumbUniverse: (cx: Context) => void;
  onCrumbMachine: (machineId: string, cx: Context) => void;
  onCrumbSystem: (systemId: string, cx: Context) => void;
  onOpenNeedsYou: (cx: Context) => void;
  onOpenFactoryDecisions: (cx: Context) => void;
  onToggleDemo: (cx: Context) => void;
  onCloseOverlay: (cx: Context) => void;
  onPeerPrev: (cx: Context) => void;
  onPeerNext: (cx: Context) => void;
  onSelectFactory: (factoryId: string, cx: Context) => void;
  onSelectReplayEvent: (eventId: string, cx: Context) => void;
  onReturnToLive: (cx: Context) => void;
  onToggleReducedMotion: (cx: Context) => void;
  onOpenAbout: (cx: Context) => void;
}

export interface ShellProps {
  t: UiTokens;
  snapshot: SimianSpaceSnapshot;
  index: SnapshotIndex;
  tab: TopTab;
  systemFromTree?: boolean;
  scale: UniverseScale;
  scan: ScanMode;
  /** None when it is not given. */
  scanGaps?: ScanGaps;
  /** The person's choice, also while it is not drawn; `scan` when it is not given. */
  chosenScan?: ScanMode;
  /** The question asked of the map or of the system, for the legend. */
  lens?: Lens | null;
  machineId: string | null;
  systemId: string | null;
  planetId: string | null;
  factoryId: string | null;
  factoryLooks?: ReadonlyMap<string, ResolvedFactoryLook> | undefined;
  settingsSection?: SettingsSection | null;
  canGoBack: boolean;
  isOverlay: boolean;
  narrowWindow: boolean;
  /** Wide when it is not given. */
  headerRoom?: HeaderRoom;
  compactMap?: boolean;
  /** The foot bar names every event when it is not given. */
  windowWidth?: number;
  inspectorOpen: boolean;
  replayEventId: string | null;
  reducedMotion: boolean;
  modePresentation: ShellModePresentation;
  focusedMemberId?: string | null;
  nowMs: number;
  handlers: ShellHandlers;
  legend?: LegendMark | undefined;
}
