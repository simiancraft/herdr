import { describe, expect, test } from 'bun:test';
import { buildDemoSnapshot } from '../../../../../src/mods/simian-space/model/demo.ts';
import {
  type ScanPlace,
  shellModePresentation,
} from '../../../../../src/mods/simian-space/model/mode.ts';
import { KeptLens, lensQuestion } from '../../../../../src/mods/simian-space/model/select/lens.ts';
import { indexSnapshot } from '../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { ScanMode } from '../../../../../src/mods/simian-space/model/types.ts';
import { createNode, importMod, installKitStandin, type RecordedNode } from '../../kit-standin.ts';
import { planetStage } from './planet/stage.ts';

await installKitStandin();
const { uiTokens } = await importMod<{ uiTokens: () => unknown }>('ui/tokens.ts');
const { renderUniverseCanvas } = await importMod<{
  renderUniverseCanvas: (props: Record<string, unknown>) => RecordedNode;
}>('views/universe/index.ts');
const { AtlasView } = await importMod<{
  AtlasView: new () => {
    prepare(snapshot: unknown): void;
    render(props: Record<string, unknown>): RecordedNode;
  };
}>('views/atlas/index.ts');

const NOW = 1_760_000_000_000;
const PLACES: readonly ScanPlace[] = ['map', 'all', 'galaxy', 'system', 'planet'];
const QUESTIONS: readonly ScanMode[] = [
  'attention',
  'communication',
  'consumption',
  'context',
  'ownership',
];

/** Everything that was asked of the host for a part, in order; a function only by its being there. */
function drawn(value: unknown): unknown {
  if (typeof value === 'function') return 'function';
  if (Array.isArray(value)) return value.map(drawn);
  if (value === null || typeof value !== 'object') return value;
  if (isNode(value))
    return [
      value.kind,
      value.idName,
      value.srcPath,
      value.texts,
      value.tooltipText,
      value.calls.map(({ method, args }) => [method, method === 'child' ? '' : drawn(args)]),
      value.childNodes.map(drawn),
    ];
  return String(value) === '[object Object]' ? Object.entries(value).map(drawn) : String(value);
}

function isNode(value: object): value is RecordedNode {
  return 'childNodes' in value && 'calls' in value;
}

/** The demo holds all there is to ask about: requests, messages, rates, context, and accounts. */
function drawer(mode: 'live' | 'demo', place: ScanPlace): (scan: ScanMode) => string {
  const snapshot = { ...buildDemoSnapshot(NOW), mode };
  const index = indexSnapshot(snapshot);
  const shared = {
    t: uiTokens(),
    snapshot,
    index,
    canvasWidth: 1200,
    canvasHeight: 780,
    nowMs: NOW,
    selection: { kind: 'none' },
  };
  const lensOf = (scan: ScanMode, systemId: string | null) =>
    new KeptLens().ask(lensQuestion(scan, systemId === null), snapshot, index, NOW, systemId);
  const draw = (scan: ScanMode): RecordedNode => {
    if (place !== 'map')
      return renderUniverseCanvas({
        ...shared,
        scale: place,
        scan,
        lens: place === 'system' ? lensOf(scan, 'sys-nav') : null,
        machineId: 'mach-orbital',
        systemId: 'sys-nav',
        planetId: 'planet-arch',
        expandedLists: new Set(),
        reducedMotion: false,
        preferDirectoriesWhenEmpty: false,
        handlers: {},
        ...(place === 'planet' ? planetStage({ snapshot, index, nowMs: NOW }) : {}),
      });
    const map = new AtlasView();
    map.prepare(snapshot);
    return map.render({
      ...shared,
      scan,
      lens: lensOf(scan, null),
      motionTime: 0,
      freeze: () => {},
      animate: () => {},
      camera: {
        x: 600,
        y: 350,
        zoom: 0.65,
        fitZoom: 0.35,
        dragged: false,
        click: () => true,
        fit() {},
        set() {},
      },
      reveal: null,
      select: () => {},
      pressPlace: () => {},
      planet: () => createNode('div'),
      orbitPhase: () => 0,
    });
  };
  return (scan) => JSON.stringify(drawn(draw(scan)));
}

describe('a scan is shown where it changes the drawing, and only there', () => {
  test.each(PLACES)('%s', (place) => {
    for (const mode of ['demo', 'live'] as const) {
      const draw = drawer(mode, place);
      const plain = draw('activity');
      expect(plain.length).toBeGreaterThan(1000);
      expect(draw('activity')).toBe(plain);
      const answering = QUESTIONS.filter((scan) => draw(scan) !== plain);
      // Live knows no messages and no accounts, so it never offers the scans that ask for them.
      const offered = answering.filter(
        (id) => mode === 'demo' || (id !== 'communication' && id !== 'ownership'),
      );
      const shown = [...shellModePresentation(mode, place).allowedScanIds];
      expect(shown, mode).toEqual(offered.length > 0 ? ['activity', ...offered] : []);
    }
  });
});
