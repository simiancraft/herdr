import { describe, expect, test } from 'bun:test';
import { indexSnapshot } from '../../../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import { UNIVERSE_HANDLERS } from '../../../budgets/harness.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  type RecordedNode,
} from '../../../kit-standin.ts';
import { crowdedSystem } from '../band/crowded.ts';

await installKitStandin();
const { uiTokens } =
  await importMod<typeof import('../../../../../../src/mods/simian-space/ui/tokens.ts')>(
    'ui/tokens.ts',
  );
const { renderSystemButtons } = await importMod<
  typeof import('../../../../../../src/mods/simian-space/views/universe/parts/system-cue.ts')
>('views/universe/parts/system-cue.ts');

const system = crowdedSystem(Date.UTC(2026, 0, 15, 12), 12, 0);

function buttons(
  offset: number,
  viewWidth: number,
  states: Readonly<Record<number, string>>,
  places?: { open: boolean; show: () => void },
): RecordedNode {
  const planets = system.planets.map((body, at) => ({
    ...body,
    status: (states[at] ?? 'working') as typeof body.status,
  }));
  const ids = new Set(planets.map((body) => body.id));
  const bodies = [...system.snapshot.bodies.filter((body) => !ids.has(body.id)), ...planets];
  return renderSystemButtons({
    t: uiTokens(),
    padX: 20,
    places,
    planets: planets.map((body) => ({ body, width: 400 })),
    gap: 0,
    offset,
    viewWidth,
    selection: { kind: 'none' },
    index: indexSnapshot({ ...system.snapshot, bodies }),
    handlers: { ...UNIVERSE_HANDLERS, onOpenDataSettings: () => {} },
    onReveal: () => {},
  }) as unknown as RecordedNode;
}

/** The planets named at one side, with these planets in another state than working. */
function named(side: 'left' | 'right', offset: number, states: Readonly<Record<number, string>>) {
  const root = buttons(offset, 800, states);
  return (findById(root, `system-outside-${side}`)?.childNodes ?? []).flatMap((node) =>
    node.idName?.startsWith('system-jump-') ? [node.idName.replace('system-jump-planet:', '')] : [],
  );
}

describe('views/universe/parts/system-cue', () => {
  test('names the nearest planets outside the view at each side', () => {
    expect(named('right', 2000, {})).toEqual(['sample-7', 'sample-8', 'sample-9']);
    expect(named('left', 2000, {})).toEqual(['sample-4', 'sample-3', 'sample-2']);
  });

  test('keeps one height with and without the small map and planets outside the view', () => {
    const places = { open: false, show: () => {} };
    const rows = [
      buttons(0, 4000, {}),
      buttons(0, 4000, {}, places),
      buttons(2000, 800, {}),
      buttons(2000, 800, {}, places),
    ];
    expect(new Set(rows.map((row) => lastCallArg(row, 'h'))).size).toBe(1);
    expect(rows.map((row) => findById(row, 'system-places') !== null)).toEqual([
      false,
      true,
      false,
      true,
    ]);
  });

  test('names as many planets as fit beside the small map and counts the rest', () => {
    const row = buttons(2000, 400, {}, { open: false, show: () => {} });
    for (const [side, count] of [
      ['left', '+4'],
      ['right', '+5'],
    ] as const) {
      const outside = findById(row, `system-outside-${side}`) as RecordedNode;
      const names = outside.childNodes.filter((node) => node.idName?.startsWith('system-jump-'));
      expect(names).toHaveLength(1);
      expect(collectText(outside)).toContain(count);
    }
  });

  test('names a waiting or failed planet before nearer ones', () => {
    const states = { 0: 'blocked', 1: 'error', 11: 'blocked' };
    expect(named('right', 2000, states)).toEqual(['sample-11', 'sample-7', 'sample-8']);
    expect(named('left', 2000, states)).toEqual(['sample-1', 'sample-0', 'sample-4']);
  });
});
