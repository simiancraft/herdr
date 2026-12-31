import { type GuideLink, guideTarget } from './model/guide.ts';
/**
 * Per-surface pointer and UI handler builders for `SimianSpace` (`main.ts`).
 * Splits the five surface handler tables (Universe, Factories, Shell, Inspector,
 * and Secondary lists) out of `main.ts` while routing every action through the
 * single chassis host interface.
 */

import type { ScrollHandle } from 'gpui-base';
import type { Context } from 'gpui-kit';
import { assistTerminal, focusTerminal, openExternalUrl, pinTerminal } from './io/commands.ts';
import type { FactoryLoader, FactoryLoaderHost } from './io/factory-loader.ts';
import { ABOUT_TRIGGER_ID, type AboutTargetId } from './model/about.ts';
import { bodyActions, externalUrlAction } from './model/actions.ts';
import type { StationExitStepKind } from './model/factory/layout.ts';
import type { FocusMemberId, FocusStopId, FocusTarget } from './model/focus/types.ts';
import type { RepeatClickKind } from './model/nav/click.ts';
import type { NavAction, NavState } from './model/nav/state.ts';
import {
  cameraFields,
  captureAttentionScrollAnchor,
  MAX_ATTENTION_ITEMS,
} from './model/nav/state.ts';
import { activeFactory } from './model/select/selection.ts';
import type { SnapshotIndex } from './model/select/snapshot-index.ts';
import type {
  Body,
  EventFilter,
  FactoryColumn,
  ScanMode,
  SettingsSection,
  SimianSpaceSnapshot,
  TopTab,
} from './model/types.ts';

export interface SurfaceHandlerHost {
  readonly guardClick: <Args extends unknown[]>(
    fn: (...args: Args) => void,
  ) => (...args: Args) => void;
  readonly dispatch: (action: NavAction, cx: Context) => void;
  readonly handleEntityClick: (
    kind: RepeatClickKind,
    clickedId: string,
    clickCount: number,
    cx: Context,
  ) => void;
  readonly activateFocusTarget: (
    target: FocusTarget,
    source: 'pointer' | 'keyboard',
    cx: Context,
    pointerAdopt?: { readonly stopId: FocusStopId; readonly memberId: FocusMemberId },
  ) => void;
  readonly adoptPointerFocus: (stopId: FocusStopId, memberId: FocusMemberId) => void;
  readonly currentData: () => { snapshot: SimianSpaceSnapshot; index: SnapshotIndex };
  readonly currentMode: () => SimianSpaceSnapshot['mode'];
  readonly isReplaying: () => boolean;
  readonly getNav: () => NavState;
  readonly getOverlayId: () => string | null;
  readonly getMeasuredViewport: () => { width: number; height: number } | null;
  readonly getInspectorScrollHandle: () => ScrollHandle | null;
  readonly previewTerminal: (body: Body, cx: Context) => void;
  readonly recordCommandResult: (
    actionLabel: string,
    result: { error: string | null; standalone?: boolean },
    cx: Context,
  ) => void;
  readonly clearActionNotice: (cx: Context) => void;
  readonly getFactoryLoader: () => FactoryLoader;
  readonly loaderHost: (cx: Context) => FactoryLoaderHost;
  readonly refreshRegistered?: (cx: Context, id?: string) => boolean;
  readonly saveBoardConfiguration: (cx: Context) => void;
  readonly cancelBoardConfiguration: (cx: Context) => void;
}

export function createSurfaceHandlers(host: SurfaceHandlerHost) {
  const universe = buildUniverseHandlers(host);
  const factory = buildFactoryHandlers(host);
  return {
    universe,
    factory,
    shell: buildShellHandlers(host),
    settings: buildSettingsHandlers(host),
    inspector: buildInspectorHandlers(host, universe, factory),
    secondary: buildSecondaryHandlers(host),
  };
}

function buildUniverseHandlers(host: SurfaceHandlerHost) {
  return {
    onClickMachine: (machineId: string, clickCount: number, cx: Context) =>
      host.handleEntityClick('machine', machineId, clickCount, cx),
    onZoomMachine: host.guardClick((machineId: string, cx: Context) =>
      host.dispatch({ type: 'zoom-machine', machineId }, cx),
    ),
    onClickSystem: (systemId: string, clickCount: number, cx: Context) =>
      host.handleEntityClick('system', systemId, clickCount, cx),
    onZoomSystem: host.guardClick((systemId: string, cx: Context) =>
      host.dispatch({ type: 'zoom-system', systemId }, cx),
    ),
    onClickPlanet: (bodyId: string, clickCount: number, cx: Context) =>
      host.handleEntityClick('body', bodyId, clickCount, cx),
    onSelectPlanet: host.guardClick((bodyId: string, cx: Context) =>
      host.dispatch({ type: 'select-body', bodyId }, cx),
    ),
    onZoomPlanet: host.guardClick((bodyId: string, cx: Context) =>
      host.dispatch({ type: 'zoom-body', bodyId }, cx),
    ),
    onSelectExchange: host.guardClick((exchangeId: string, cx: Context) =>
      host.dispatch({ type: 'select-exchange', exchangeId }, cx),
    ),
    onSelectWorkstation: host.guardClick((workstationId: string, cx: Context) =>
      host.dispatch({ type: 'select-workstation', workstationId }, cx),
    ),
    onJumpToIssue: host.guardClick((factoryId: string, cardKey: string, cx: Context) =>
      host.dispatch({ type: 'jump-to-card', factoryId, cardKey }, cx),
    ),
    onToggleExpandedList: host.guardClick((key: string, cx: Context) =>
      host.dispatch({ type: 'toggle-expanded-list', key }, cx),
    ),
  };
}

function buildFactoryHandlers(host: SurfaceHandlerHost) {
  return {
    onSelectStation: (factoryId: string, stationId: string, cx: Context) =>
      host.dispatch({ type: 'select-station', factoryId, stationId }, cx),
    onSelectUnclassified: (factoryId: string, cx: Context) =>
      host.dispatch({ type: 'select-unclassified', factoryId }, cx),
    onSelectIssue: (
      factoryId: string,
      cardId: string,
      fromStationId: string | null,
      cx: Context,
      sourceScrollIndex?: number | null,
    ) =>
      host.dispatch(
        {
          type: 'select-card',
          factoryId,
          cardId,
          fromStationId,
          ...(sourceScrollIndex !== undefined ? { sourceScrollIndex } : {}),
        },
        cx,
      ),
    onTogglePhase: (phaseId: string, cx: Context) => {
      const { snapshot, index } = host.currentData();
      const fac = activeFactory(snapshot, index, cameraFields(host.getNav().camera).factoryId);
      if (fac === null) return;
      host.dispatch({ type: 'toggle-phase', factoryId: fac.id, phaseId }, cx);
    },
    onFocusPhase: (phaseId: string, cx: Context) => {
      const { snapshot, index } = host.currentData();
      const fac = activeFactory(snapshot, index, cameraFields(host.getNav().camera).factoryId);
      if (fac === null) return;
      host.dispatch({ type: 'focus-phase', factoryId: fac.id, phaseId }, cx);
    },
    onSelectBranch: (branch: FactoryColumn, cx: Context) =>
      host.dispatch({ type: 'select-factory-branch', branch }, cx),
    onClearFamily: (cx: Context) => host.dispatch({ type: 'clear-family' }, cx),
    onRetryFactory: (id: string, cx: Context) => {
      host.refreshRegistered?.(cx, id);
    },
    onRefreshBoard: (cx: Context) => {
      if (!host.refreshRegistered?.(cx)) host.getFactoryLoader().startRefresh(host.loaderHost(cx));
    },
    onOpenBoardConfig: (cx: Context) => {
      host.getFactoryLoader().openConfig();
      cx.notify();
    },
    onSelectConfigMachine: (machine: string | null, cx: Context) => {
      if (host.getFactoryLoader().setMachineDraft(machine)) {
        cx.notify();
      }
    },
    onSaveBoardConfig: (cx: Context) => host.saveBoardConfiguration(cx),
    onCancelBoardConfig: (cx: Context) => host.cancelBoardConfiguration(cx),
  };
}

function buildShellHandlers(host: SurfaceHandlerHost) {
  return {
    onAddFactory: (cx: Context) =>
      host.activateFocusTarget({ kind: 'settings-section', section: 'factories' }, 'pointer', cx, {
        stopId: 'shell:rail-actions',
        memberId: 'rail-board-setup',
      }),
    onSelectTab: (tab: TopTab, cx: Context) =>
      host.activateFocusTarget({ kind: 'tab', tab }, 'pointer', cx, {
        stopId: 'shell:tabs',
        memberId: `nav-${tab}`,
      }),
    onSelectScan: (scan: ScanMode, cx: Context) =>
      host.activateFocusTarget({ kind: 'scan', scan }, 'pointer', cx, {
        stopId: 'shell:scans',
        memberId: `scan-${scan}`,
      }),
    onBack: (cx: Context) =>
      host.activateFocusTarget({ kind: 'back' }, 'pointer', cx, {
        stopId: 'shell:back-crumbs',
        memberId: 'top-back',
      }),
    onCrumbUniverse: (cx: Context) =>
      host.activateFocusTarget({ kind: 'crumb-all' }, 'pointer', cx, {
        stopId: 'shell:back-crumbs',
        memberId: 'crumb-universe',
      }),
    onCrumbMachine: (machineId: string, cx: Context) =>
      host.activateFocusTarget({ kind: 'crumb-machine', machineId }, 'pointer', cx, {
        stopId: 'shell:back-crumbs',
        memberId: 'crumb-machine',
      }),
    onCrumbSystem: (systemId: string, cx: Context) =>
      host.activateFocusTarget({ kind: 'crumb-system', systemId }, 'pointer', cx, {
        stopId: 'shell:back-crumbs',
        memberId: 'crumb-system',
      }),
    onOpenNeedsYou: (cx: Context) =>
      host.activateFocusTarget({ kind: 'needs-you' }, 'pointer', cx, {
        stopId: 'shell:needs-you',
        memberId: 'top-needs-you',
      }),
    onOpenFactoryDecisions: (cx: Context) =>
      host.activateFocusTarget({ kind: 'decisions' }, 'pointer', cx, {
        stopId: 'shell:decisions',
        memberId: 'top-factory-decisions',
      }),
    onToggleDemo: (cx: Context) =>
      host.activateFocusTarget({ kind: 'toggle-demo' }, 'pointer', cx, {
        stopId: 'shell:mode',
        memberId: 'top-demo-toggle',
      }),
    onCloseOverlay: (cx: Context) =>
      host.activateFocusTarget({ kind: 'close-overlay' }, 'pointer', cx, {
        stopId: 'shell:close-overlay',
        memberId: 'top-close-overlay',
      }),
    onPeerPrev: (cx: Context) =>
      host.activateFocusTarget({ kind: 'peer-step', delta: -1 }, 'pointer', cx, {
        stopId: 'shell:rail-actions',
        memberId: 'rail-peer-prev',
      }),
    onPeerNext: (cx: Context) =>
      host.activateFocusTarget({ kind: 'peer-step', delta: 1 }, 'pointer', cx, {
        stopId: 'shell:rail-actions',
        memberId: 'rail-peer-next',
      }),
    onSelectFactory: (factoryId: string, cx: Context) =>
      host.activateFocusTarget(
        { kind: 'select-factory', factoryId },
        'pointer',
        cx,
        host.getNav().demoMode
          ? {
              stopId: 'factory:overview',
              memberId: `factory-open-${factoryId}`,
            }
          : { stopId: 'shell:rail-actions', memberId: `rail-fac-${factoryId}` },
      ),
    onSelectReplayEvent: (eventId: string, cx: Context) =>
      host.activateFocusTarget({ kind: 'replay-event', eventId }, 'pointer', cx, {
        stopId: 'shell:footer-events',
        memberId: `tl-pip-${eventId}`,
      }),
    onReturnToLive: (cx: Context) =>
      host.activateFocusTarget({ kind: 'return-to-live' }, 'pointer', cx, {
        stopId: 'shell:return-to-live',
        memberId: 'return-to-live',
      }),
    onToggleReducedMotion: (cx: Context) =>
      host.activateFocusTarget({ kind: 'motion' }, 'pointer', cx, {
        stopId: 'shell:motion',
        memberId: 'toggle-reduced-motion',
      }),
    onOpenAbout: (cx: Context) =>
      host.activateFocusTarget({ kind: 'open-about' }, 'pointer', cx, {
        stopId: 'shell:about',
        memberId: ABOUT_TRIGGER_ID,
      }),
  };
}

function buildSettingsHandlers(host: SurfaceHandlerHost) {
  return {
    onGuide: (link: GuideLink, enabled: boolean, cx: Context) =>
      host.activateFocusTarget(guideTarget(link, enabled), 'pointer', cx, {
        stopId: 'settings:guide',
        memberId: `guide-${link}`,
      }),
    onSelectSection: (section: SettingsSection, cx: Context) =>
      host.activateFocusTarget({ kind: 'settings-section', section }, 'pointer', cx, {
        stopId: 'settings:sections',
        memberId: `settings-sec-${section}`,
      }),
    onOpenAboutLink: (targetId: AboutTargetId, cx: Context) =>
      host.activateFocusTarget({ kind: 'about-open-link', targetId }, 'pointer', cx, {
        stopId: 'settings:about-links',
        memberId: targetId,
      }),
  };
}

function buildInspectorHandlers(
  host: SurfaceHandlerHost,
  universe: ReturnType<typeof buildUniverseHandlers>,
  factory: ReturnType<typeof buildFactoryHandlers>,
) {
  return {
    onCloseInspector: host.guardClick((cx: Context) =>
      host.dispatch({ type: 'close-inspector' }, cx),
    ),
    onZoomMachine: universe.onZoomMachine,
    onZoomSystem: universe.onZoomSystem,
    onZoomPlanet: host.guardClick((bodyId: string, cx: Context) => {
      const nav = host.getNav();
      if (nav.selection.kind === 'attention') {
        const { snapshot } = host.currentData();
        const addresses = snapshot.attentionQueue.map((item) => item.address);
        const clickedAddress =
          snapshot.attentionQueue.find((item) => item.bodyId === bodyId)?.address ?? null;
        const expanded = nav.expandedLists.includes('attention');
        const visibleCount = expanded
          ? addresses.length
          : Math.min(addresses.length, MAX_ATTENTION_ITEMS);
        const handle = host.getInspectorScrollHandle();
        const scroll =
          handle !== null
            ? {
                offsetY: handle.offset().y,
                contentHeight: handle.content_size().height,
                viewportHeight: handle.viewport_size().height,
              }
            : null;
        const attentionScrollAnchor = captureAttentionScrollAnchor(
          addresses,
          clickedAddress,
          scroll,
          visibleCount,
          expanded,
        );
        host.dispatch({ type: 'zoom-body', bodyId, attentionScrollAnchor }, cx);
        return;
      }
      host.dispatch({ type: 'zoom-body', bodyId }, cx);
    }),
    onSelectPlanet: universe.onSelectPlanet,
    onSelectExchange: universe.onSelectExchange,
    onSelectWorkstation: universe.onSelectWorkstation,
    onSelectIssue: host.guardClick(
      (
        factoryId: string,
        cardId: string,
        fromStationId: string | null,
        cx: Context,
        sourceScrollIndex?: number | null,
      ) => factory.onSelectIssue(factoryId, cardId, fromStationId, cx, sourceScrollIndex),
    ),
    onFollowStationExit: host.guardClick((factoryId: string, stationId: string, cx: Context) =>
      host.dispatch({ type: 'follow-station-exit', factoryId, stationId }, cx),
    ),
    onStepStationExits: (
      direction: -1 | 1,
      step: StationExitStepKind,
      visibleCount: number,
      totalExits: number,
      cx: Context,
    ) => {
      host.dispatch({ type: 'step-station-exits', direction, step, visibleCount, totalExits }, cx);
    },
    onBackToStation: host.guardClick(
      (factoryId: string, stationId: string, anchorCardId: string, cx: Context) =>
        host.dispatch({ type: 'back-to-station', factoryId, stationId, anchorCardId }, cx),
    ),
    onJumpToIssue: universe.onJumpToIssue,
    onShowFamily: host.guardClick((familyKey: string, cx: Context) =>
      host.dispatch({ type: 'toggle-family', familyKey }, cx),
    ),
    onPeekAgent: host.guardClick((body: Body, cx: Context) => {
      if (!bodyActions(body, host.currentMode(), host.isReplaying()).peek.available) return;
      host.previewTerminal(body, cx);
    }),
    onAssistAgent: host.guardClick((body: Body, cx: Context) => {
      if (!bodyActions(body, host.currentMode(), host.isReplaying()).assist.available) return;
      host.recordCommandResult(
        'Assist',
        assistTerminal(body, host.getOverlayId(), host.getMeasuredViewport()),
        cx,
      );
    }),
    onFocusAgent: host.guardClick((body: Body, cx: Context) => {
      if (!bodyActions(body, host.currentMode(), host.isReplaying()).focus.available) return;
      host.recordCommandResult('Focus', focusTerminal(body, host.getOverlayId()), cx);
    }),
    onTogglePinAgent: host.guardClick((body: Body, cx: Context) => {
      if (!bodyActions(body, host.currentMode(), host.isReplaying()).pin.availability.available) {
        return;
      }
      const result = pinTerminal(body);
      if (result.error !== null) {
        host.recordCommandResult('Pin', result, cx);
      } else {
        host.clearActionNotice(cx);
      }
    }),
    onOpenExternalUrl: host.guardClick((url: string, cx: Context) => {
      if (!externalUrlAction(url, host.currentMode(), host.isReplaying()).available) return;
      host.recordCommandResult('Open link', openExternalUrl(url, cx), cx);
    }),
    onToggleExpandedList: host.guardClick((key: string, cx: Context) =>
      host.dispatch({ type: 'toggle-expanded-list', key }, cx),
    ),
    onOpenUsageSettings: host.guardClick((cx: Context) =>
      host.activateFocusTarget({ kind: 'settings-section', section: 'data' }, 'pointer', cx, {
        stopId: 'settings:sections',
        memberId: 'settings-sec-data',
      }),
    ),
  };
}

function buildSecondaryHandlers(host: SurfaceHandlerHost) {
  return {
    onClickAgentRow: (bodyId: string, cx: Context) => {
      host.adoptPointerFocus('canvas:agents-roster', bodyId);
      host.handleEntityClick('body', bodyId, 1, cx);
    },
    onOpenUsageSettings: host.guardClick((cx: Context) =>
      host.activateFocusTarget({ kind: 'settings-section', section: 'data' }, 'pointer', cx, {
        stopId: 'settings:sections',
        memberId: 'settings-sec-data',
      }),
    ),
    onSelectEvent: (eventId: string, cx: Context) =>
      host.dispatch({ type: 'select-event', eventId }, cx),
    onFilterEventKind: (kind: EventFilter, cx: Context) =>
      host.dispatch({ type: 'filter-event-kind', kind }, cx),
  };
}
