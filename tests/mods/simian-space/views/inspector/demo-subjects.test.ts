import { describe, expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import { eventsModePresentation } from '../../../../../src/mods/simian-space/model/mode.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  ExchangeItem,
  SelectionTarget,
  WorkstationItem,
} from '../../../../../src/mods/simian-space/model/types.ts';
import {
  collectText,
  collectTooltips,
  findById,
  importMod,
  installKitStandin,
  makeFakeInputState,
  type RecordedNode,
} from '../../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { renderExchangeInspector } = await importMod<{
  renderExchangeInspector: (props: Record<string, unknown>, ex: ExchangeItem) => RecordedNode;
}>('views/inspector/subjects/exchange.ts');
const { renderWorkstationInspector } = await importMod<{
  renderWorkstationInspector: (props: Record<string, unknown>, ws: WorkstationItem) => RecordedNode;
}>('views/inspector/subjects/workstation.ts');

const NOW = 1_760_000_000_000;

function makeTrackingCx(): { cx: { stop_propagation: () => void }; stopped: () => number } {
  let stopCount = 0;
  return {
    cx: {
      stop_propagation: () => {
        stopCount += 1;
      },
    },
    stopped: () => stopCount,
  };
}

function makeInspectorProps(selection: SelectionTarget) {
  const snapshot = buildDemoSnapshot(NOW);
  const index = indexSnapshot(snapshot);
  const t = uiTokens();
  const selectedPlanets: string[] = [];
  let closed = 0;

  return {
    snapshot,
    index,
    selectedPlanets,
    closedCount: () => closed,
    props: {
      t,
      snapshot,
      index,
      selection,
      bodyActionsFor: () => ({
        peek: { enabled: true, reason: null },
        assist: { enabled: true, reason: null },
        focus: { enabled: true, reason: null },
        pin: { enabled: true, reason: null },
      }),
      attentionAssistFor: () => ({ enabled: true, reason: null }),
      externalUrlActionFor: () => ({ enabled: true, reason: null }),
      eventsPresentation: eventsModePresentation('demo'),
      nowMs: NOW,
      canvasHeight: 600,
      expandedLists: new Set<string>(),
      laneFilter: '',
      laneSearchInput: makeFakeInputState({ placeholder: 'Filter' }),
      familyKey: null,
      family: null,
      handlers: {
        onCloseInspector: () => {
          closed += 1;
        },
        onZoomMachine: () => {},
        onZoomSystem: () => {},
        onZoomPlanet: () => {},
        onSelectPlanet: (bodyId: string) => {
          selectedPlanets.push(bodyId);
        },
        onSelectExchange: () => {},
        onSelectWorkstation: () => {},
        onSelectIssue: () => {},
        onFollowStationExit: () => {},
        onStepStationExits: () => {},
        onBackToStation: () => {},
        onJumpToIssue: () => {},
        onShowFamily: () => {},
        onPeekAgent: () => {},
        onAssistAgent: () => {},
        onFocusAgent: () => {},
        onTogglePinAgent: () => {},
        onOpenExternalUrl: () => {},
        onToggleExpandedList: () => {},
      },
    },
  };
}

function hasStartEllipsisDescendant(root: RecordedNode, expectedText: string): boolean {
  const hasCall = root.calls.some((call) => call.method === 'text_ellipsis_start');
  if (hasCall && root.texts.includes(expectedText)) {
    return true;
  }
  return root.childNodes.some((child) => hasStartEllipsisDescendant(child, expectedText));
}

describe('views/inspector exchange and workstation subjects', () => {
  test('renderExchangeInspector displays metadata, payload fallback, and Sender/Recipient navigation actions', () => {
    const { snapshot, props, selectedPlanets } = makeInspectorProps({
      kind: 'exchange',
      exchangeId: 'ex-1',
    });
    const ex = snapshot.exchanges[0];
    expect(ex).toBeDefined();
    if (!ex) return;

    const withBody = renderExchangeInspector(props, ex);
    const bodyText = collectText(withBody);
    expect(bodyText).toContain('Observed Shuttle');
    expect(bodyText).toContain(ex.summary);
    expect(bodyText).toContain(ex.body ?? '');

    const fromBtn = findById(withBody, 'ex-goto-from');
    const toBtn = findById(withBody, 'ex-goto-to');
    expect(fromBtn).not.toBeNull();
    expect(toBtn).not.toBeNull();

    const { cx, stopped } = makeTrackingCx();
    fromBtn?.onClick?.({}, cx);
    toBtn?.onClick?.({}, cx);
    expect(selectedPlanets).toEqual([ex.fromId, ex.toId]);
    expect(stopped()).toBe(2);

    const withoutBody = renderExchangeInspector(props, { ...ex, body: null });
    expect(collectText(withoutBody)).toContain('Text is not read');

    const exitedSender = renderExchangeInspector(props, {
      ...ex,
      fromId: 'planet:t99',
      fromLabel: 't99',
      body: null,
    });
    expect(collectText(exitedSender)).toContain('t99');
    expect(collectText(exitedSender)).toContain('Text is not read');
    const exitedFromBtn = findById(exitedSender, 'ex-goto-from');
    const liveToBtn = findById(exitedSender, 'ex-goto-to');
    expect(exitedFromBtn).not.toBeNull();
    expect(exitedFromBtn?.onClick).toBeNull();
    expect(exitedFromBtn?.calls.some((c) => c.method === 'cursor_pointer')).toBe(false);
    expect(liveToBtn?.onClick).not.toBeNull();
    expect(liveToBtn?.calls.some((c) => c.method === 'cursor_pointer')).toBe(true);
  });

  test('renderWorkstationInspector renders start-ellipsis paths, process empty state, and clickable associated agents', () => {
    const { snapshot, props, selectedPlanets } = makeInspectorProps({
      kind: 'workstation',
      workstationId: 'ws-nav-main',
    });
    const baseWs = snapshot.workstations[0];
    expect(baseWs).toBeDefined();
    if (!baseWs) return;

    const longPath = '/workspace/clients/nebula/subsystems/navigation/core-checkout';
    const ws: WorkstationItem = {
      ...baseWs,
      path: longPath,
      activeProcesses: [],
      branch: null,
      hasConflicts: null,
      changedFiles: null,
    };

    const root = renderWorkstationInspector(props, ws);
    const text = collectText(root);
    const tooltips = collectTooltips(root);

    expect(text).toContain('Workstation · detached');
    expect(text).toContain('No background build processes observed');
    expect(text).toContain('Unknown');
    expect(tooltips).toContain(longPath);

    const pathRow = findById(root, `insp-ws-path-${ws.id}`);
    const repoRow = findById(root, `insp-ws-repo-${ws.id}`);
    expect(pathRow).not.toBeNull();
    expect(repoRow).not.toBeNull();
    if (pathRow && repoRow) {
      expect(hasStartEllipsisDescendant(pathRow, longPath)).toBe(true);
      expect(hasStartEllipsisDescendant(repoRow, ws.repository)).toBe(true);
    }

    const firstBodyId = ws.bodyIds[0];
    expect(firstBodyId).toBeDefined();
    if (!firstBodyId) return;
    const agentRow = findById(root, `ws-agent-${firstBodyId}`);
    expect(agentRow).not.toBeNull();

    const { cx, stopped } = makeTrackingCx();
    agentRow?.onClick?.({}, cx);
    expect(selectedPlanets).toEqual([firstBodyId]);
    expect(stopped()).toBe(1);
  });
});
