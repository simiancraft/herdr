/** The stations of the chosen factory, and above them its life beside the other factories. */

import { v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import type { FactoryLoadState } from '../model/factory/load.ts';
import type { ResolvedFactoryLook } from '../model/factory/looks.ts';
import { collapsedPhasesFor } from '../model/nav/state.ts';
import type { Factory } from '../model/types.ts';
import { SPACE } from '../ui/tokens.ts';
import { renderFactoryCanvas } from '../views/factory/index.ts';
import type { ActiveZoneHandlers, FrameContext } from './canvas-frame.ts';
import type { ComponentsLoader } from './components-loader.ts';
import type { FactoryLife } from './factory-life.ts';
import type { SnapshotStore } from './snapshot-store.ts';
import type { ViewHandles } from './view-handles.ts';

interface FactoryZoneDeps {
  factoryLooks?: ReadonlyMap<string, ResolvedFactoryLook> | undefined;
  handles: ViewHandles;
  snapshots: SnapshotStore;
  handlers: ActiveZoneHandlers;
}

interface OpenedFactoryDeps extends FactoryZoneDeps {
  factorySkies?: ReadonlyMap<string, string> | undefined;
  life: FactoryLife;
  components: ComponentsLoader;
}

/** The row of factories, and below it the opened one with its score above the stations. */
export function renderOpenedFactory(
  frame: FrameContext,
  deps: OpenedFactoryDeps,
  openedId: string,
): NativeElement {
  const { t, nav, snapshot, budget, nowMs } = frame;
  const life = deps.life;
  const zones = life.render({
    t,
    kit: deps.components.renderContext(nav.reducedMotion, budget.canvasWidth),
    snapshot,
    openedId,
    looks: deps.factoryLooks ?? new Map(),
    pictures: deps.factorySkies,
    rowWidth: budget.canvasWidth,
    // The station canvas keeps this much on either side.
    blockWidth: Math.max(0, budget.canvasWidth - 2 * SPACE.s20),
    nowMs,
    openFactory: deps.handlers.shell.onSelectFactory,
    openUrl: deps.handlers.inspector.onOpenExternalUrl,
  });
  const canvasHeight = Math.max(1, budget.canvasHeight - zones.rowHeight);
  return v_flex()
    .size_full()
    .min_w(SPACE.s0)
    .child(zones.rowZone)
    .child(
      div()
        .flex_1()
        .min_h(SPACE.s0)
        .child(
          renderFactoryZone(
            { ...frame, budget: { ...budget, canvasHeight } },
            { ...deps, lifeZone: zones.blockZone },
          ),
        ),
    );
}

export function renderFactoryZone(
  frame: FrameContext,
  deps: FactoryZoneDeps & { lifeZone?: NativeElement | null },
): NativeElement {
  const { t, nav, snapshot, index, currentFactory, factoryState, budget, nowMs } = frame;
  const collapsedPhases = collapsedPhasesFor(nav, currentFactory);
  const factoryLoadState: FactoryLoadState = nav.demoMode
    ? currentFactory !== null
      ? currentFactory.staleError === null
        ? {
            kind: 'ready',
            current: { factory: currentFactory, fetchedAtMs: currentFactory.refreshedAtMs },
          }
        : {
            kind: 'stale',
            failure: currentFactory.staleError,
            current: { factory: currentFactory, fetchedAtMs: currentFactory.refreshedAtMs },
          }
      : { kind: 'never-loaded' }
    : factoryState.loadState;
  const boardFactory: Factory | null =
    factoryLoadState.kind === 'ready' || factoryLoadState.kind === 'stale'
      ? factoryLoadState.current.factory
      : factoryLoadState.kind === 'loading'
        ? (factoryLoadState.previous?.factory ?? null)
        : null;
  const boardFamily = deps.snapshots.resolveFamily(boardFactory, nav.familyKey);

  return renderFactoryCanvas({
    lifeZone: deps.lifeZone ?? null,
    unavailableFor: deps.handles.unavailableFor,
    toggleUnavailable: (id, cx) => {
      deps.handles.unavailableFor = deps.handles.unavailableFor === id ? null : id;
      cx.notify();
    },
    t,
    loadState: factoryLoadState,
    registered: snapshot.registered === true,
    summaryFactory: snapshot.registered ? currentFactory : null,
    factoryLook: currentFactory ? deps.factoryLooks?.get(currentFactory.id) : undefined,
    configNotice: nav.demoMode ? null : factoryState.configNotice,
    cacheNotice: nav.demoMode ? null : factoryState.cacheNotice,
    index,
    selection: nav.selection,
    collapsedPhases,
    focusedPhaseId: nav.focusedPhaseId,
    narrowBranch: nav.narrowFactoryBranch,
    family: boardFamily,
    canvasWidth: budget.canvasWidth,
    canvasHeight: budget.canvasHeight,
    scrollHandle: deps.handles.factoryScroll,
    nowMs,
    handlers: deps.handlers.factory,
  });
}
