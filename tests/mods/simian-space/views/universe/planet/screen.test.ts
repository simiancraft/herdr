import { describe, expect, test } from 'bun:test';
import {
  type AgentTrail,
  type AgentTrailState,
  trailContext,
} from '../../../../../../src/mods/simian-space/model/session/trail.ts';
import type { Body, Machine } from '../../../../../../src/mods/simian-space/model/types.ts';
import { fastestMs } from '../../../../../fastest-ms.ts';
import { UNIVERSE_HANDLERS } from '../../../budgets/harness.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
  signsOf,
} from '../../../kit-standin.ts';
import { crowdedSystem } from '../band/crowded.ts';
import { lasting } from './lasting.ts';
import { planetStage } from './stage.ts';

await installKitStandin();
const { uiTokens } =
  await importMod<typeof import('../../../../../../src/mods/simian-space/ui/tokens.ts')>(
    'ui/tokens.ts',
  );
const { renderPlanetScale } = await importMod<{
  renderPlanetScale: (props: Record<string, unknown>) => RecordedNode;
}>('views/universe/planet/screen.ts');
const { indexSnapshot } = await importMod<
  typeof import('../../../../../../src/mods/simian-space/model/select/snapshot-index.ts')
>('model/select/snapshot-index.ts');
const { peersOf } = await importMod<
  typeof import('../../../../../../src/mods/simian-space/model/select/planet-steps.ts')
>('model/select/planet-steps.ts');
const { demoTrail } = await importMod<
  typeof import('../../../../../../src/mods/simian-space/model/demo/system-day.ts')
>('model/demo/system-day.ts');

const NOW = Date.UTC(2026, 0, 15, 12);
const PLANET = 'planet:sample-0';
/** A window of 1920, 1440, 1000, and 700 px, and the canvas beside an open detail column. */
const SIZES = [
  [1584, 998],
  [1104, 998],
  [936, 998],
  [636, 842],
  [420, 700],
] as const;

interface Case {
  readonly nested?: boolean;
  readonly onAction?: (action: string, bodyId: string) => void;
  readonly inspectedMoon?: { id: string; label: string; machineId: string };
  readonly change?: Partial<Body>;
  readonly planets?: number;
  readonly moons?: number;
  /** The moon that waits for a person. */
  readonly asks?: string;
  readonly usage?: 'on' | 'off';
  readonly trail?: AgentTrailState;
  /** The agent is gone: with what the window held of it, with nothing held, with its system, or
   * with its machine too. */
  readonly gone?: 'held' | 'unknown' | 'all' | 'machine';
  readonly onZoomSystem?: (id: string) => void;
  readonly onZoomUniverse?: () => void;
  /** What Herdr says of the agent's machine. */
  readonly connection?: Machine['connection'];
}

function screen(size: readonly [number, number], given: Case = {}): RecordedNode {
  const system = crowdedSystem(NOW, given.planets ?? 3, 0);
  const helpers = crowdedSystem(NOW, 1, given.moons ?? 0)
    .snapshot.bodies.filter(({ id }) => id.startsWith('moon:sample-'))
    .map((moon) => (moon.id === given.asks ? { ...moon, status: 'blocked' as const } : moon))
    .map((moon, i) => (given.nested && i === 1 ? { ...moon, parentId: 'moon:sample-0' } : moon));
  const snapshot = {
    ...system.snapshot,
    machines: system.snapshot.machines.map((machine) => ({
      ...machine,
      connection: given.connection ?? machine.connection,
    })),
    usage: given.usage ?? ('on' as const),
    bodies: [
      ...system.snapshot.bodies.map((body) =>
        body.id === PLANET ? { ...body, ...given.change } : body,
      ),
      ...helpers,
    ],
  };
  const full = indexSnapshot(snapshot);
  const own = full.bodyById.get(PLANET);
  const left = {
    ...snapshot,
    bodies: snapshot.bodies.filter(({ id, parentId }) => id !== PLANET && parentId !== PLANET),
    systems: given.gone === 'all' || given.gone === 'machine' ? [] : snapshot.systems,
    machines: given.gone === 'machine' ? [] : snapshot.machines,
  };
  const index =
    given.gone === undefined || own === undefined
      ? full
      : {
          ...indexSnapshot(left),
          ...(given.gone === 'held'
            ? { former: { body: own, order: peersOf(full, PLANET).map(({ id }) => id) } }
            : {}),
        };
  const stage = planetStage({
    snapshot,
    index,
    nowMs: NOW,
    trail: given.trail,
    ...(given.onAction ? { onAction: given.onAction } : {}),
  });
  return renderPlanetScale({
    t: uiTokens(),
    snapshot,
    index,
    scale: 'planet',
    planetId: PLANET,
    systemId: system.systemId,
    machineId: own?.machineId ?? null,
    selection: { kind: 'none' },
    nowMs: NOW,
    canvasWidth: size[0],
    canvasHeight: size[1],
    handlers: {
      ...UNIVERSE_HANDLERS,
      onSelectPlanet: (id: string) => given.onAction?.('select', id),
      onClickPlanet: (id: string, n: number) => given.onAction?.(`click-${n}`, id),
      onZoomPlanet: (id: string) => given.onAction?.('zoom', id),
      ...(given.onZoomSystem ? { onZoomSystem: given.onZoomSystem } : {}),
      ...(given.onZoomUniverse ? { onZoomUniverse: given.onZoomUniverse } : {}),
    },
    ...stage,
    planetScreen: { ...stage.planetScreen, inspectedMoon: given.inspectedMoon },
  });
}

/** What fills the place of the chart: the chart, a strip above it, or the words without one. */
function filled(plot: RecordedNode): number {
  const heights = plot.childNodes.map((part) => {
    const named = ['planet-context-chart-plotFrame', 'planet-context-strip-strip']
      .map((id) => findById(part, id))
      .find((found) => found !== null);
    return Number(lastCallArg(named ?? part, 'h') ?? Number.NaN);
  });
  const gap = Number(lastCallArg(plot, 'gap'));
  return heights.reduce((sum, height) => sum + height, gap * (heights.length - 1));
}

/** The chart of a section and the words that stand in its place, which must be as high. */
const PLATES: Readonly<Record<string, string>> = {
  'planet-tokens-none': 'tokens plot',
  'planet-tokens-chart-plotFrame': 'tokens plot',
  'planet-work-none': 'work plot',
  'planet-work-plot': 'work plot',
};

/** Every part with a name and a fixed size, in the order it is drawn. */
function boxes(node: RecordedNode): string[] {
  const id = node.idName ?? '';
  if (id === 'planet-context-plot') return [`${id} h=${lastCallArg(node, 'h')} ${filled(node)}`];
  // It stands in a line of a fixed height, beside words that give way.
  if (id === 'planet-context-now') return [];
  const plate = PLATES[id];
  if (plate !== undefined) return [`${plate} h=${lastCallArg(node, 'h')}`];
  // The mark stands in a line of a fixed height.
  if (id.startsWith('planet-work-key-')) return [];
  if (id === 'planet-tokens-chart' || id === 'planet-work-rows')
    return node.childNodes.flatMap((child) => boxes(child));
  const own = ['w', 'h', 'size']
    .map((method) => [method, lastCallArg(node, method)] as const)
    .filter(([, value]) => typeof value === 'number')
    .map(([method, value]) => `${method}=${value}`);
  const named = id.startsWith('planet-') && !id.startsWith('planet-moon-');
  return [
    ...(named && own.length > 0 ? [`${id} ${own.join(' ')}`] : []),
    ...node.childNodes.flatMap((child) => boxes(child)),
  ];
}

/** What is drawn with the records off: the last two sections give way to one sentence. */
const withoutRecords = (parts: readonly string[]): string[] =>
  parts.filter((name) => !/^(planet-)?(tokens|work)[ -](?!h=)/.test(name));

/** A request may take room from the moons: the two are as high together as without one. */
const withoutRequest = (parts: readonly string[]): string[] => {
  const shares = /^planet-(message-.*|moons) h=(\d+)$/;
  const taken = parts.reduce((sum, name) => sum + Number(shares.exec(name)?.[2] ?? 0), 0);
  return [...parts.filter((name) => !shares.test(name)), `message and moons h=${taken}`];
};

function trailOf(state: AgentTrailState) {
  if (state.kind !== 'ready') throw new Error('the record is there');
  return state.trail;
}

const LONG = 'May I drop the old table and copy the rows over tonight? '.repeat(12);
const ready = (): AgentTrailState => ({
  kind: 'ready',
  trail: demoTrail('sample/p0', 200_000, NOW, false),
  readAtMs: NOW,
});
const CASES: Readonly<Record<string, Case>> = {
  'records off': { usage: 'off' },
  'reading the record': {},
  'record there': { trail: ready() },
  'record of eleven hours': { trail: lasting(NOW, 11) },
  'record of sixty hours': { trail: lasting(NOW, 60) },
  'rested for a day': { trail: lasting(NOW, 60, 24) },
  'record of five hours ago': { trail: lasting(NOW - 5 * 3_600_000, 60) },
  'record failed': { trail: { kind: 'failed', last: null } },
  'not reported': { trail: { kind: 'not-reported' } },
  'one moon': { moons: 1 },
  'twelve moons': { moons: 12 },
  'waits with a long request': {
    change: { status: 'blocked', blockedKind: 'question', blockedRequest: LONG },
  },
  'long name and task': { change: { label: LONG, currentTask: LONG, modelName: LONG } },
  'nothing known': {
    change: {
      modelName: null,
      account: null,
      currentTask: null,
      contextUsed: null,
      contextCapacity: null,
      sinceMs: null,
    },
  },
};

describe('views/universe/planet', () => {
  test('every part keeps its place and size, whatever is known of the agent', () => {
    for (const size of SIZES) {
      const rest = boxes(screen(size));
      expect(rest.length).toBeGreaterThan(8);
      for (const [name, given] of Object.entries(CASES)) {
        const drawn = boxes(screen(size, given));
        const asked = given.change?.status === 'blocked';
        expect({ size, name, boxes: asked ? withoutRequest(drawn) : drawn }).toEqual({
          size,
          name,
          boxes: given.usage === 'off' ? withoutRecords(rest) : asked ? withoutRequest(rest) : rest,
        });
      }
    }
  });

  test('the parts of every section fill the height kept for it', () => {
    for (const size of SIZES) {
      for (const given of [CASES['record of sixty hours'], {}]) {
        const root = screen(size, given);
        for (const name of ['tokens', 'work']) {
          const section = findById(root, `planet-${name}-section`) as RecordedNode;
          const gap = Number(lastCallArg(section, 'gap'));
          const heights = section.childNodes.map((child) => {
            const chart = Object.keys(PLATES)
              .map((id) => findById(child, id))
              .find((found) => found !== null);
            return Number(lastCallArg(chart ?? child, 'h') ?? Number.NaN);
          });
          const taken = heights.reduce((sum, h) => sum + h, gap * (heights.length - 1));
          expect({ size, name, taken }).toEqual({
            size,
            name,
            taken: Number(lastCallArg(section, 'h')),
          });
        }
      }
    }
  });

  test('a task takes two lines, and a request more without moving anything outside the facts', () => {
    for (const size of SIZES) {
      const rooms = (change: Case['change']): readonly unknown[] => {
        const root = screen(size, { moons: 3, ...(change === undefined ? {} : { change }) });
        const message = findById(root, `planet-message-${PLANET}`);
        return [
          lastCallArg(message as RecordedNode, 'h'),
          lastCallArg(findById(root, 'planet-facts') as RecordedNode, 'h'),
          lastCallArg(findById(root, 'planet-first-screen') as RecordedNode, 'h'),
        ];
      };
      const [task, ...around] = rooms({ currentTask: LONG });
      const [request, ...beside] = rooms({ status: 'blocked', blockedRequest: LONG });
      expect(Number(request)).toBeGreaterThan(80);
      // In two columns nothing stands under the task.
      expect([46, 132]).toContain(Number(task));
      expect(Number(task)).toBeLessThanOrEqual(Number(request));
      expect(around).toEqual(beside);
    }
  });

  test('the facts fit the height kept for them, and the first chart begins above the lower edge', () => {
    for (const size of SIZES) {
      const root = screen(size, { moons: 12 });
      const facts = findById(root, 'planet-facts') as RecordedNode;
      const room = lastCallArg(facts, 'h') as number;
      for (const column of facts.childNodes) {
        const gap = lastCallArg(column, 'gap') as number;
        const heights = column.childNodes.map((part) =>
          Number(lastCallArg(part, 'h') ?? Number.NaN),
        );
        const taken = heights.reduce((sum, height) => sum + height, gap * (heights.length - 1));
        expect(taken).toBeLessThanOrEqual(room);
      }
      const first = lastCallArg(
        findById(root, 'planet-first-screen') as RecordedNode,
        'h',
      ) as number;
      if (size[1] > 800) expect(first).toBeLessThan(size[1]);
    }
  });

  test('says why there is no line, and leads to Settings only when the records are off', () => {
    const said = (given: Case): string =>
      collectText(findById(screen(SIZES[0], given), 'planet-context-section') as RecordedNode).join(
        ' ',
      );
    expect(said({ usage: 'off' })).toContain('needs “Read session records”');
    expect(findById(screen(SIZES[0], { usage: 'off' }), 'planet-open-data')).not.toBeNull();
    expect(said({})).toContain('Reading the session record');
    expect(findById(screen(SIZES[0]), 'planet-open-data')).toBeNull();
    expect(said({ trail: { kind: 'failed', last: null } })).toContain('could not be read');
    expect(said({ trail: { kind: 'not-reported' } })).toContain('is not reported by');
    expect(said({ trail: ready() })).toMatch(/reset/i);
  });

  test('with the records off one sentence and one button stand for all three charts', () => {
    const root = screen(SIZES[0], { usage: 'off' });
    expect(findById(root, 'planet-tokens-section')).toBeNull();
    expect(findById(root, 'planet-work-section')).toBeNull();
    const words = collectText(root).filter((text) => text.startsWith('The past of an agent needs'));
    expect(words).toHaveLength(1);
  });

  test('what the software does not report is said, and is no empty chart', () => {
    const said = (trail: AgentTrailState, part: string): string =>
      collectText(findById(screen(SIZES[0], { trail }), part) as RecordedNode).join(' ');
    const sixty = lasting(NOW, 60);
    if (sixty.kind !== 'ready') throw new Error('the record is there');
    const silent: AgentTrailState = {
      ...sixty,
      trail: {
        ...sixty.trail,
        buckets: sixty.trail.buckets.map((bucket) => ({ ...bucket, readCached: null })),
        pullRequests: null,
      },
    };
    expect(said(silent, 'planet-work-none')).toContain('Pull requests are not reported by');
    const none = { links: [], elsewhere: 0, atLeast: false };
    const named = (elsewhere: number): string =>
      said(
        { ...sixty, trail: { ...sixty.trail, pullRequests: { ...none, elsewhere } } },
        'planet-work-section',
      );
    expect(named(0)).toContain('No pull request in this record');
    expect(named(4)).not.toContain('No pull request in this record');
    expect(named(4)).toContain('4 pull requests in other repositories');
    expect(said(sixty, 'planet-work-section')).toContain('2 more in other repositories');
  });

  test('an agent that ended keeps its name, its record, and every height, and leads to its system', () => {
    const fixed = (root: RecordedNode): (number | undefined)[] =>
      [
        'planet-first-screen',
        ...['context', 'tokens', 'work'].map((n) => `planet-${n}-section`),
      ].map((id) => lastCallArg(findById(root, id) as RecordedNode, 'h') as number | undefined);
    const past: AgentTrailState = { kind: 'failed', last: trailOf(lasting(NOW - 60_000, 60)) };
    const opened: string[] = [];
    const onZoomSystem = (id: string): void => {
      opened.push(id);
    };
    for (const size of SIZES) {
      const there = screen(size, { trail: past });
      const ended = screen(size, { trail: past, gone: 'held', onZoomSystem });
      expect(fixed(ended)).toEqual(fixed(there));
      const words = collectText(ended).join(' | ');
      expect(words).toContain('Sample 1');
      expect(words).toContain('This agent has ended.');
      expect(words).toMatch(/Known until \d\d:59/);
      expect(words).not.toContain('Now');
      expect(findById(ended, 'planet-terminal')).toBeNull();
      findById(ended, 'planet-gone-back')?.onClick?.({ click_count: 1 }, makeFakeContext());
    }
    expect(opened).toHaveLength(SIZES.length);
    expect(new Set(opened).size).toBe(1);
  });

  test('an agent has ended only where its machine answers, and is then promised nothing', () => {
    const empty = trailOf(lasting(NOW - 60_000, 1));
    const last: AgentTrail = {
      ...empty,
      context: trailContext([]),
      resets: [],
      buckets: empty.buckets.slice(0, 1).map((bucket) => ({ ...bucket, written: null })),
    };
    const trail: AgentTrailState = { kind: 'ready', trail: last, readAtMs: NOW };
    const words = (connection: Machine['connection'], gone?: 'held'): string =>
      collectText(screen(SIZES[0], { trail, connection, ...(gone ? { gone } : {}) })).join(' | ');
    expect(words('connected', 'held')).toContain('This agent has ended.');
    expect(words('unavailable', 'held')).toContain('The machine of this agent is away.');
    expect(words('loading', 'held')).toContain('The machine of this agent is connecting.');
    expect(words('unknown', 'held')).toContain('This agent is not listed now.');
    expect(words('connected')).toContain('The first one comes with the next answer.');
    for (const connection of ['connected', 'unavailable'] as const) {
      expect(words(connection, 'held')).toContain('No value up to the last reading.');
      expect(words(connection, 'held')).not.toMatch(/\byet\b|next answer|so far/);
    }
  });

  test('an agent nobody remembers still leads to its system, its machine, or the universe', () => {
    const said = (gone: 'unknown' | 'all' | 'machine') => {
      const root = screen(SIZES[0], { gone });
      return {
        words: collectText(root).join(' '),
        back: signsOf(findById(root, 'planet-gone-back') as RecordedNode),
      };
    };
    expect(said('unknown').words).toContain('This agent is not listed now.');
    expect(said('unknown').back).toBe('[solar-system] Solar system');
    expect(said('all').back).toBe('[machine] Machine');
    expect(said('machine').back).toBe('[universe] Universe');
    let opened = 0;
    const onZoomUniverse = (): void => {
      opened += 1;
    };
    const bare = screen(SIZES[0], { gone: 'machine', onZoomUniverse });
    findById(bare, 'planet-gone-back')?.onClick?.({ click_count: 1 }, makeFakeContext());
    expect(opened).toBe(1);
  });

  test('a record that ends in the past never says "Now", on the axis or in the words', () => {
    const words = (ago: number): readonly string[] =>
      collectText(screen(SIZES[0], { trail: lasting(NOW - ago * 3_600_000, 60) }));
    expect(words(0).filter((text) => text === 'Now').length).toBeGreaterThan(2);
    expect(words(0).join(' ')).not.toContain('Known until');
    expect(words(5)).not.toContain('Now');
    expect(words(5).filter((text) => /^Until \d\d:\d\d$/.test(text)).length).toBeGreaterThan(2);
    expect(words(5).join(' ')).not.toMatch(/so far|This hour/);
  });

  test('a waiting agent shows its whole request and the terminal to answer it', () => {
    const root = screen(SIZES[1], CASES['waits with a long request']);
    const message = findById(root, `planet-message-${PLANET}`) as RecordedNode;
    expect(collectText(message).join(' ')).toContain(LONG.trim().slice(0, 200));
    expect(findById(root, `planet-terminal-${PLANET}`)?.onClick).toBeDefined();
  });

  test('tokens that nobody reports have no interval either', () => {
    const none = { readPerMin: null, writtenPerMin: null, rateCovered: true };
    const said = (given: Case): string =>
      collectText(findById(screen(SIZES[0], given), 'planet-tokens') as RecordedNode).join(' ');
    expect(said({ change: { rates: none as never } })).not.toContain('five minutes');
    expect(said({ change: { rates: { ...none, readPerMin: 5 } as never } })).toContain(
      'five minutes',
    );
  });

  test('blue inspection ring and marked row retain the attention mark', () => {
    const id = 'moon:sample-0';
    const root = screen(SIZES[0], {
      moons: 2,
      asks: id,
      inspectedMoon: { id, label: 'Finch', machineId: 'a' },
    });
    const selected = findById(root, `planet-moon-${id}`) as RecordedNode;
    const sibling = findById(root, 'planet-moon-moon:sample-1') as RecordedNode;
    const ink = uiTokens();
    expect(lastCallArg(selected, 'border_color')).toEqual(ink.cyan);
    expect(lastCallArg(sibling, 'border_color')).not.toEqual(ink.cyan);
    expect(signsOf(selected)).toContain('[attention]');
    expect(
      selected.childNodes.some((child) => lastCallArg(child, 'border_color') === ink.blocked),
    ).toBe(true);
    const row = findById(root, `orbit-moon-${id}`) as RecordedNode;
    expect(lastCallArg(row, 'bg')).toEqual(ink.cyanFill);
    expect(lastCallArg(row, 'border_color')).toEqual(ink.blocked);
  });

  test('the moon owns all actions, while sky and the way back select the root without zoom', () => {
    const id = 'moon:sample-0';
    const calls: string[] = [];
    const root = screen(SIZES[0], {
      moons: 2,
      inspectedMoon: { id, label: 'Finch', machineId: 'a' },
      onAction: (action, body) => calls.push(`${action}/${body}`),
    });
    const click = (key: string, count = 1) => {
      const action = findById(root, key)?.onClick;
      if (!action) throw new Error(`Missing action ${key}`);
      action({ click_count: count }, makeFakeContext());
    };
    for (const action of ['terminal', 'focus', 'pin']) click(`planet-${action}-${id}`);
    click('planet-sky');
    click('jump-parent-planet');
    click('planet-zoom');
    click(`planet-moon-${id}`);
    click(`orbit-moon-${id}`, 2);
    expect(calls).toEqual([
      `terminal/${id}`,
      `focus/${id}`,
      `pin/${id}`,
      `select/${PLANET}`,
      `select/${PLANET}`,
      `zoom/${id}`,
      `click-1/${id}`,
      `click-2/${id}`,
    ]);
  });

  test('the first request can come from a nested helper and always gets the full request height', () => {
    const id = 'moon:sample-1';
    const calls: string[] = [];
    const given = {
      moons: 2,
      nested: true,
      asks: id,
      onAction: (action: string, body: string) => calls.push(`${action}/${body}`),
    };
    const before = screen(SIZES[0], given);
    findById(before, `moon-request-${PLANET}`)?.onClick?.({ click_count: 1 }, makeFakeContext());
    expect(calls).toEqual([`click-1/${id}`]);
    const root = screen(SIZES[0], {
      ...given,
      inspectedMoon: { id, label: 'Finch', machineId: 'a' },
    });
    expect(lastCallArg(findById(root, `planet-message-${id}`) as RecordedNode, 'h')).toBe(132);
    expect(collectText(findById(root, 'planet-place') as RecordedNode).join(' ')).toContain(
      'via Helper 1',
    );
  });

  test('two-line badges fit the facts and successive moons on an unavailable machine', () => {
    for (const size of [...SIZES, [360, 760] as const]) {
      const root = screen(size, { connection: 'unavailable', moons: 2 });
      for (const id of ['planet-state', 'orbit-moon-moon:sample-0', 'orbit-moon-moon:sample-1']) {
        const row = findById(root, id) as RecordedNode;
        expect(collectText(row).join(' ')).toContain('Last known');
        expect(Number(lastCallArg(row, 'h'))).toBeGreaterThanOrEqual(44);
      }
      const facts = findById(root, 'planet-facts') as RecordedNode;
      for (const column of facts.childNodes) {
        const taken = column.childNodes.reduce(
          (sum, part) => sum + Number(lastCallArg(part, 'h')),
          Number(lastCallArg(column, 'gap')) * (column.childNodes.length - 1),
        );
        expect(taken).toBeLessThanOrEqual(Number(lastCallArg(facts, 'h')));
      }
    }
  });

  test('inspecting a moon keeps its siblings and handles a moon ending while selected', () => {
    const inspectedMoon = {
      id: 'moon:sample-0',
      label: 'Finch',
      machineId: crowdedSystem(NOW).planets[0]?.machineId ?? '',
    };
    for (const size of [SIZES[0], [360, 760] as const]) {
      const selected = screen(size, { moons: 2, inspectedMoon });
      expect(findById(selected, 'planet-terminal-moon:sample-0')).not.toBeNull();
      expect(findById(selected, 'orbit-moon-moon:sample-1')).not.toBeNull();
      expect(findById(selected, 'planet-sky')).not.toBeNull();
      expect(findById(selected, `planet-scroll-${PLANET}`)).not.toBeNull();
      const gone = screen(size, { inspectedMoon });
      const notice = findById(gone, 'planet-ended-moon') as RecordedNode;
      const style = notice.calls.map((call) => call.method);
      expect(style).toContain('whitespace_normal');
      expect(style).not.toContain('truncate');
      expect(collectText(gone).join(' ')).toContain('Finch · This agent has ended.');
      const away = screen(size, { inspectedMoon, connection: 'unavailable' });
      expect(collectText(away).join(' ')).toContain('Finch · The machine of this agent is away.');
      expect(collectText(away).join(' ')).not.toContain('has ended');
      const connecting = screen(size, { inspectedMoon, connection: 'loading' });
      expect(collectText(connecting).join(' ')).toContain(
        'Finch · The machine of this agent is connecting.',
      );
      expect(collectText(findById(gone, 'planet-place') as RecordedNode).join(' ')).not.toMatch(
        /\d+ of \d+/,
      );
      expect(findById(gone, 'planet-actions')).toBeNull();
      expect(findById(gone, 'planet-zoom')).toBeNull();
      expect(findById(gone, 'jump-parent-planet')).not.toBeNull();
    }
  });

  test('every moon can be hit, and one that needs a person lies on top', () => {
    const root = screen(SIZES[0], { moons: 6, asks: 'moon:sample-0' });
    const picture = findById(root, 'planet-picture') as RecordedNode;
    const moons = picture.childNodes.filter(({ idName }) => idName?.startsWith('planet-moon-'));
    expect(moons).toHaveLength(6);
    for (const moon of moons) expect(lastCallArg(moon, 'size')).toBeGreaterThanOrEqual(32);
    const marked = moons.map((moon) => signsOf(moon).includes('[attention]'));
    expect(marked).toContain(true);
    expect(marked.lastIndexOf(false)).toBeLessThan(marked.indexOf(true));
  });

  test('a render stays under 16 ms with twelve planets, twelve moons, and sixty hours', () => {
    const render = () => screen(SIZES[0], { planets: 12, moons: 12, trail: lasting(NOW, 60) });
    expect(fastestMs(16, render)).toBeLessThan(16);
  });
});
