/** What all zones of one render share: the snapshot, the sizes, and the handlers. */

import type { FactoryLoadState } from '../model/factory/load.ts';
import { INSPECTOR_W } from '../model/geometry.ts';
import { drawnScan, eventsModePresentation, shellModePresentation } from '../model/mode.ts';
import { cameraFields, type NavState } from '../model/nav/state.ts';
import { type KeptLens, type Lens, lensQuestion } from '../model/select/lens.ts';
import { type ScanGaps, scanGaps } from '../model/select/scan-gaps.ts';
import { activeFactory } from '../model/select/selection.ts';
import type { SnapshotIndex } from '../model/select/snapshot-index.ts';
import type { Factory, ScanMode, SimianSpaceSnapshot } from '../model/types.ts';
import { type UiTokens, uiTokens } from '../ui/tokens.ts';
import type { renderAgentsTab } from '../views/agents/index.ts';
import type { PlaceHandlers } from '../views/atlas/door.ts';
import type { renderEventsTab } from '../views/events/index.ts';
import type { renderFactoryCanvas } from '../views/factory/index.ts';
import type { renderInspector } from '../views/inspector/index.ts';
import type { renderSettingsScreen } from '../views/settings/index.ts';
import type { renderWorkspaceShell } from '../views/shell/index.ts';
import { computeCanvasBudget } from '../views/shell/layout.ts';
import type { renderUniverseCanvas } from '../views/universe/index.ts';

export type ShellProps = Parameters<typeof renderWorkspaceShell>[0]['shellProps'];

interface FactoryViewState {
  readonly loadState: FactoryLoadState;
  readonly configNotice: string | null;
  readonly cacheNotice: string | null;
}

export interface FrameContext {
  t: UiTokens;
  nav: NavState;
  snapshot: SimianSpaceSnapshot;
  index: SnapshotIndex;
  currentFactory: Factory | null;
  factoryState: FactoryViewState;
  expandedSet: ReadonlySet<string>;
  modePresentation: ReturnType<typeof shellModePresentation>;
  /** What is drawn and marked; `nav.scan` keeps the choice where it is not shown. */
  scan: ScanMode;
  scanGaps: ScanGaps;
  /** The question asked of the map or of the system, with its answers; null without one. */
  lens: Lens | null;
  eventsPresentation: ReturnType<typeof eventsModePresentation>;
  budget: ReturnType<typeof computeCanvasBudget>;
  /** The space beside the rail; the shell's 320 px planning minimum can exceed it. */
  physicalWidth: number;
  nowMs: number;
}

export interface ActiveZoneHandlers {
  universe: Parameters<typeof renderUniverseCanvas>[0]['handlers'] & PlaceHandlers;
  factory: Parameters<typeof renderFactoryCanvas>[0]['handlers'];
  secondary: Parameters<typeof renderAgentsTab>[0]['handlers'] &
    Parameters<typeof renderEventsTab>[0]['handlers'];
  inspector: Parameters<typeof renderInspector>[0]['handlers'];
  shell: ShellProps['handlers'];
  settings: {
    readonly onGuide?: (
      link: import('../model/guide.ts').GuideLink,
      enabled: boolean,
      cx: import('gpui-kit').Context,
    ) => void;
    readonly onSelectSection: Parameters<typeof renderSettingsScreen>[0]['onSelectSection'];
    readonly onOpenAboutLink: Parameters<typeof renderSettingsScreen>[0]['onOpenAboutLink'];
  };
}

/** Derives the shared per-render frame context consumed by shell, canvas, and inspector zones. */
export function buildFrameContext(params: {
  nav: NavState;
  snapshot: SimianSpaceSnapshot;
  index: SnapshotIndex;
  factoryState: FactoryViewState;
  viewportWidth: number;
  viewportHeight: number;
  nowMs: number;
  /** The Universe draws its map, not its cards. */
  onMap: boolean;
  lens: KeptLens;
}): FrameContext {
  const { nav, snapshot, index, factoryState, viewportWidth, viewportHeight, nowMs, onMap } =
    params;
  const cam = cameraFields(nav.camera);
  const budget = computeCanvasBudget(
    viewportWidth,
    viewportHeight,
    nav.selection.kind !== 'none',
    INSPECTOR_W,
    cam.tab === 'universe' || (cam.tab === 'tree' && nav.selection.kind !== 'none'),
  );
  const place = onMap ? 'map' : cam.scale;
  const modePresentation = shellModePresentation(snapshot.mode, place);
  const gaps = scanGaps(snapshot, index, place, cam.systemId);
  const scan = drawnScan(modePresentation, nav.scan, gaps);
  const question =
    cam.tab === 'universe' && (place === 'map' || place === 'system')
      ? lensQuestion(scan, onMap)
      : null;
  const physicalWidth = Math.max(0, viewportWidth - budget.railWidth - budget.inspectorWidth);
  if (cam.tab === 'agents') budget.canvasWidth = physicalWidth;
  return {
    t: uiTokens(),
    nav,
    snapshot,
    index,
    currentFactory: activeFactory(snapshot, index, cam.factoryId),
    factoryState,
    expandedSet: new Set(nav.expandedLists),
    modePresentation,
    scan,
    scanGaps: gaps,
    lens: params.lens.ask(
      question,
      snapshot,
      index,
      nowMs,
      onMap ? null : cam.systemId,
      budget.narrowWindow,
    ),
    eventsPresentation: eventsModePresentation(snapshot.mode, {
      hasUnknownStatus: index.hasUnknownStatus,
    }),
    budget,
    physicalWidth,
    nowMs,
  };
}
