import { describe, expect, test } from 'bun:test';
import { buildLiveSnapshot } from '../../../../../../src/mods/simian-space/model/live/snapshot.ts';
import { indexSnapshot } from '../../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type { RawTerminal } from '../../../../../../src/mods/simian-space/model/types.ts';
import { repoCrew } from '../../../invented-crew.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../../../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { renderGalaxyScale, renderUniverseScale } = await importMod<
  Record<string, (props: Record<string, unknown>) => RecordedNode>
>('views/universe/galaxy.ts');
const { renderSystemScale } = await importMod<
  Record<string, (props: Record<string, unknown>) => RecordedNode>
>('views/universe/system.ts');

const NOW = 1_760_000_000_000;
const SYSTEM = 'Navigation Core and Long Range Telemetry';
const MACHINE = 'observatory-orbital-west-02.lab';
const { makeSpace, makeTerminal } = repoCrew;

/** Three machines; the first is lost, with a long name, a request, a failure, and a GPU. */
function fleet(connection: 'ready' | 'unavailable' = 'unavailable') {
  const terminal = (fields: Partial<RawTerminal> & { address: string }) =>
    makeTerminal({ status: 'working', spaceLabel: 'sp-long', ...fields });
  const live = buildLiveSnapshot(
    {
      machines: [
        { name: null, layout: 'ready' },
        { name: 'ash', layout: connection },
        { name: 'elm', layout: 'ready' },
      ],
      spaces: [
        makeSpace({ id: 'ash/sp-long', name: SYSTEM, machine: 'ash' }),
        makeSpace({ id: 'sp-short', name: 'Docs', machine: null }),
      ],
      agents: [],
      panes: [],
      terminals: [
        terminal({ address: 'ash/t1', name: 'Lead' }),
        terminal({
          address: 'ash/t2',
          name: 'catalogue-reconciliation-helper',
          parent: 'ash/t1',
          status: 'blocked',
          blockedKind: 'question',
        }),
        terminal({
          address: 'ash/t3',
          name: 'long-telescope-calibration',
          parent: 'ash/t1',
          status: 'error',
        }),
      ],
    },
    NOW,
  );
  const machines = live.machines.map((machine) =>
    machine.id === 'machine:ash'
      ? { ...machine, displayName: MACHINE, gpuUtilization: '100% VRAM · 100% compute' }
      : machine,
  );
  const snapshot = { ...live, machines };
  const system = snapshot.systems.find((sys) => sys.name === SYSTEM);
  if (!system) throw new Error('Missing system');
  return { snapshot, system };
}

function draw(
  render: ((props: Record<string, unknown>) => RecordedNode) | undefined,
  { snapshot, system }: ReturnType<typeof fleet>,
  scale: string,
  canvasWidth: number,
): RecordedNode {
  return (render as (props: Record<string, unknown>) => RecordedNode)({
    t: uiTokens(),
    snapshot,
    index: indexSnapshot(snapshot),
    scale,
    machineId: 'machine:ash',
    systemId: system.id,
    planetId: null,
    selection: { kind: 'none' },
    scan: 'activity',
    reducedMotion: true,
    nowMs: NOW,
    canvasWidth,
    canvasHeight: 900,
    expandedLists: new Set<string>(),
    handlers: {},
  });
}

const words = (root: RecordedNode, id: string) => collectText(findById(root, id) as RecordedNode);

describe('cards keep their content', () => {
  test.each([
    // Three cards of 220 px beside the panel, and three of 352 px without it.
    [
      744,
      'observatory-\norbital-west-\n02.lab',
      '1 needs you · 1 failed\nLast known',
      '1 needs you\n1 failed\nLast known',
      '100% VRAM\n100% compute',
    ],
    [
      1122,
      'observatory-orbital-west-\n02.lab',
      '1 needs you · 1 failed · Last known',
      '1 needs you · 1 failed\nLast known',
      '100% VRAM · 100% compute',
    ],
  ])('a machine at %i px breaks its lines and loses no word', (width, name, asks, row, gpu) => {
    const data = fleet();
    const root = draw(renderUniverseScale, data, 'all', width);
    const card = words(root, 'machine-card-machine:ash');
    for (const text of [name, asks, gpu, 'Machine']) expect(card).toContain(text);
    expect(words(root, `m-sys-${data.system.id}`)).toEqual([SYSTEM, row, '1 planet']);
  });

  test('a preview row holds a short name, its count, and the unit on one line', () => {
    const { snapshot } = fleet();
    const docs = snapshot.systems.find((sys) => sys.name === 'Docs');
    const root = draw(renderUniverseScale, fleet(), 'all', 744);
    expect(words(root, `m-sys-${docs?.id}`)).toEqual(['Docs', '0 planets']);
  });

  test('a system card has its name on two lines, and the request beside the button', () => {
    const data = fleet();
    const card = words(
      draw(renderGalaxyScale, data, 'machine', 700),
      `system-card-${data.system.id}`,
    );
    expect(card).toContain('Navigation Core and\nLong Range Telemetry');
    expect(card).toContain('1 needs you\nLast known');
  });

  test('an agent card names its helpers where the name fits, and counts them where it does not', () => {
    const data = fleet('ready');
    const links = (width: number) => {
      const root = draw(renderSystemScale, data, 'system', width);
      const planet = data.system.planetIds[0];
      return words(root, `peer-col-${planet}`).filter((text) => /needs you|failed/.test(text));
    };
    expect(links(1180)).toEqual([
      'catalogue-reconciliation-helper needs you',
      'long-telescope-calibration failed',
    ]);
    expect(links(285)).toEqual(['1 helper needs you', '1 helper failed']);
  });

  test.each([
    // The cards of a row share the room above the galaxy: three, two and one, and one in each row.
    [744, [3 * 34, 3 * 34, 3 * 34], [78, 78, 78]],
    [1122, [2 * 34, 2 * 34, 2 * 34], [58, 58, 58]],
    [640, [2 * 34, 2 * 34, undefined], [78, 78, 26]],
    [320, [undefined, 2 * 34, undefined], [26, 78, 26]],
  ])('machine cards at %i px begin their galaxies at one height', (width, names, captions) => {
    const data = fleet();
    const root = draw(renderUniverseScale, data, 'all', width);
    const zones = data.snapshot.machines.map(
      (machine) => (findById(root, `machine-card-${machine.id}`) as RecordedNode).childNodes,
    );
    expect(zones.map(([name]) => lastCallArg(name as RecordedNode, 'h'))).toEqual(names);
    expect(zones.map(([, caption]) => lastCallArg(caption as RecordedNode, 'h'))).toEqual(captions);
  });
});
