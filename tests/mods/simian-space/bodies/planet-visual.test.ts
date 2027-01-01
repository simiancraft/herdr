import { describe, expect, test } from 'bun:test';
import {
  ART,
  planetArtPath,
  planetThumbPath,
} from '../../../../src/mods/simian-space/model/assets.ts';
import type { AgentStatus, Body } from '../../../../src/mods/simian-space/model/types.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
  signsOf,
} from '../kit-standin.ts';

await installKitStandin();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const bodyMod = await importMod<Record<string, unknown>>('bodies/planet-visual.ts');
const planetVisual = bodyMod.planetVisual as (
  t: Record<string, string>,
  planet: Body,
  options: {
    scale: 'card' | 'zoom';
    selected: boolean;
    reducedMotion: boolean;
    blockedMoons: readonly Body[];
    blockedMoonsLastKnown?: boolean;
    isMoonWaiting: (moon: Body) => boolean;
    moonWaitingCount?: (moon: Body) => number;
    moons?: readonly Body[];
    totalMoons: number;
    directMoons?: number;
    selectedMoonId?: string | null;
    frameSize?: number;
    onSelectMoon?: (moonId: string, cx: unknown) => void;
  },
) => RecordedNode;

const t = uiTokens();

function makeBody(overrides: Partial<Body> & { id: string; status: AgentStatus }): Body {
  return {
    address: overrides.id,
    machineId: 'local:',
    machineName: 'Local',
    placedMachineId: 'local:',
    systemId: 'sys:alpha',
    systemName: 'Alpha',
    ownSpaceName: null,
    paneId: null,
    role: 'planet',
    parentId: null,
    rootPlanetId: overrides.id,
    label: overrides.id,
    labelKind: 'name',
    title: null,
    software: 'Claude Code',
    modelName: 'sonnet',
    modelSource: null,
    modelSizeLabel: null,
    sizeBand: 'medium',
    account: null,
    accountInferred: false,
    sinceMs: null,
    sinceSource: 'terminal',
    pinned: false,
    focused: false,
    unreadCompletion: false,
    currentTask: null,
    lastAction: null,
    lastActionAtMs: null,
    blockedKind: null,
    blockedRequest: null,
    intensity: null,
    contextUsed: null,
    contextCapacity: null,
    cwd: null,
    branch: null,
    workstationId: null,
    cardKey: null,
    cardNumber: null,
    cardTitle: null,
    factoryId: null,
    moonIds: [],
    processes: [],
    history: [],
    ...overrides,
  };
}

function findNodes(
  node: RecordedNode,
  pred: (n: RecordedNode) => boolean,
  out: RecordedNode[] = [],
): RecordedNode[] {
  if (pred(node)) out.push(node);
  for (const child of node.childNodes) {
    findNodes(child, pred, out);
  }
  return out;
}

describe('bodies/planet-visual (planetVisual)', () => {
  test('exports strictly one runtime function', () => {
    const runtimeExports = Object.entries(bodyMod)
      .filter(([, value]) => typeof value === 'function')
      .map(([name]) => name);
    expect(runtimeExports).toEqual(['planetVisual']);
  });

  test('renders planet surface, solid pulsing orbit when working, and suppresses loop under reducedMotion', () => {
    const planet = makeBody({ id: 'p-work', status: 'working' });
    const animated = planetVisual(t, planet, {
      scale: 'card',
      selected: false,
      reducedMotion: false,
      blockedMoons: [],
      isMoonWaiting: () => false,
      totalMoons: 0,
    });
    const calm = planetVisual(t, planet, {
      scale: 'card',
      selected: false,
      reducedMotion: true,
      blockedMoons: [],
      isMoonWaiting: () => false,
      totalMoons: 0,
    });

    const surface = animated.childNodes[0];
    expect(surface?.kind).toBe('image');
    expect(surface?.srcPath).toBe(planetArtPath(planet.id));

    const animatedOrbit = findNodes(animated, (n) => n.kind === 'svg')[0];
    const calmOrbit = findNodes(calm, (n) => n.kind === 'svg')[0];
    expect(animatedOrbit?.srcPath).toBe(ART.orbit);
    expect(lastCallArg(animatedOrbit as RecordedNode, 'text_color')).toBe(t.working);
    expect(animatedOrbit?.calls.some((c) => c.method === 'loop')).toBe(true);
    expect(calmOrbit?.calls.some((c) => c.method === 'loop')).toBe(false);
  });

  test('encodes blocked, error, and unreadCompletion alert marks plus dashed error orbit at >= 80 px track', () => {
    const blocked = planetVisual(t, makeBody({ id: 'p-blk', status: 'blocked' }), {
      scale: 'card',
      selected: false,
      reducedMotion: true,
      blockedMoons: [],
      isMoonWaiting: () => false,
      totalMoons: 0,
    });
    expect(signsOf(blocked)).toBe('[orbit] [attention]');
    expect(findNodes(blocked, (n) => n.kind === 'svg')[0]?.srcPath).toBe(ART.orbit);

    const erroredWide = planetVisual(t, makeBody({ id: 'p-err', status: 'error' }), {
      scale: 'card',
      frameSize: 192,
      selected: false,
      reducedMotion: true,
      blockedMoons: [],
      isMoonWaiting: () => false,
      totalMoons: 0,
    });
    expect(signsOf(erroredWide)).toBe('[orbit-dashed] [failed]');
    expect(findNodes(erroredWide, (n) => n.kind === 'svg')[0]?.srcPath).toBe(ART.orbitDashed);

    const erroredTiny = planetVisual(t, makeBody({ id: 'p-err-sm', status: 'error' }), {
      scale: 'card',
      frameSize: 80,
      selected: false,
      reducedMotion: true,
      blockedMoons: [],
      isMoonWaiting: () => false,
      totalMoons: 0,
    });
    expect(signsOf(erroredTiny)).toBe('[orbit] [failed]');
    expect(findNodes(erroredTiny, (n) => n.kind === 'svg')[0]?.srcPath).toBe(ART.orbit);

    const unread = planetVisual(
      t,
      makeBody({ id: 'p-done', status: 'done', unreadCompletion: true }),
      {
        scale: 'card',
        selected: false,
        reducedMotion: true,
        blockedMoons: [],
        isMoonWaiting: () => false,
        totalMoons: 0,
      },
    );
    const disc = findNodes(unread, (n) => signsOf(n) === '[finished]')[0];
    expect(lastCallArg(disc as RecordedNode, 'size')).toBe(18);
    expect(lastCallArg(disc as RecordedNode, 'bg')).toBe(t.done);
    for (const unreadCompletion of [false, null])
      expect(
        signsOf(
          planetVisual(t, makeBody({ id: 'p-seen', status: 'done', unreadCompletion }), {
            scale: 'card',
            selected: false,
            reducedMotion: true,
            blockedMoons: [],
            isMoonWaiting: () => false,
            totalMoons: 0,
          }),
        ),
      ).toBe('[orbit]');
  });

  test('renders zoom selection rim and scales satellite moons with non-bubbling clicks', () => {
    const planet = makeBody({ id: 'p-zoom', status: 'working' });
    const waitingMoon = makeBody({
      id: 'm-wait',
      role: 'moon',
      parentId: 'p-zoom',
      label: 'Helper A',
      status: 'blocked',
    });
    const errorMoon = makeBody({
      id: 'm-err',
      role: 'moon',
      parentId: 'p-zoom',
      label: 'Helper B',
      status: 'error',
    });

    const selectedIds: string[] = [];
    let stopped = 0;

    const tree = planetVisual(t, planet, {
      scale: 'zoom',
      selected: true,
      reducedMotion: true,
      moons: [waitingMoon, errorMoon],
      blockedMoons: [waitingMoon],
      isMoonWaiting: (m) => m.id === 'm-wait',
      moonWaitingCount: (m) => (m.id === 'm-wait' ? 1 : 0),
      totalMoons: 3,
      directMoons: 2,
      selectedMoonId: 'm-wait',
      onSelectMoon: (id) => {
        selectedIds.push(id);
      },
    });

    const rim = findNodes(
      tree,
      (n) => lastCallArg(n, 'border') === 2 && lastCallArg(n, 'border_color') === t.cyan,
    );
    expect(rim.length).toBeGreaterThanOrEqual(2);

    const satWait = findById(tree, 'satellite-p-zoom-m-wait');
    const satErr = findById(tree, 'satellite-p-zoom-m-err');
    const pill = findById(tree, 'moon-request-p-zoom');
    expect(satWait).not.toBeNull();
    expect(satErr).not.toBeNull();
    expect(pill).not.toBeNull();

    expect(lastCallArg(satWait as RecordedNode, 'size')).toBe(46);
    expect(findNodes(satWait as RecordedNode, (n) => n.kind === 'image')[0]?.srcPath).toBe(
      planetThumbPath('m-wait'),
    );
    expect(signsOf(satWait as RecordedNode)).toBe('[attention]');
    expect(signsOf(satErr as RecordedNode)).toBe('[failed]');
    expect(signsOf(pill as RecordedNode)).toBe('3 moons [attention] 1');

    const cx = {
      ...makeFakeContext(),
      stop_propagation: () => {
        stopped += 1;
      },
    };
    satErr?.onClick?.({ click_count: 1 }, cx);
    pill?.onClick?.({ click_count: 1 }, cx);

    expect(selectedIds).toEqual(['m-err', 'm-wait']);
    expect(stopped).toBe(2);
  });

  test('renders non-clickable muted moon pill when no helpers need attention', () => {
    const planet = makeBody({ id: 'p-calm', status: 'idle' });
    const moon = makeBody({
      id: 'm-idle',
      role: 'moon',
      parentId: 'p-calm',
      status: 'idle',
    });

    const tree = planetVisual(t, planet, {
      scale: 'card',
      selected: false,
      reducedMotion: true,
      moons: [moon],
      blockedMoons: [],
      isMoonWaiting: () => false,
      totalMoons: 1,
    });

    const pill = findById(tree, 'moon-request-p-calm');
    expect(pill).not.toBeNull();
    expect(pill?.onClick).toBeNull();
    expect(lastCallArg(pill as RecordedNode, 'text_color')).toBe(t.textMuted);
    expect(collectText(pill as RecordedNode)).toEqual(['1 moon']);
  });
});
