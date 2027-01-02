import { describe, expect, test } from 'bun:test';
import { fastestMs } from '../../../../../fastest-ms.ts';
import { UNIVERSE_HANDLERS } from '../../../budgets/harness.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  measureRender,
  type RecordedNode,
} from '../../../kit-standin.ts';
import { crowdedSystem } from './crowded.ts';

await installKitStandin();
const { uiTokens } =
  await importMod<typeof import('../../../../../../src/mods/simian-space/ui/tokens.ts')>(
    'ui/tokens.ts',
  );
const { SystemDayView } =
  await importMod<typeof import('../../../../../../src/mods/simian-space/runtime/system-day.ts')>(
    'runtime/system-day.ts',
  );
const { renderSystemBand, systemBandHeight } = await importMod<
  typeof import('../../../../../../src/mods/simian-space/views/universe/band/system-band.ts')
>('views/universe/band/system-band.ts');
const { renderUniverseCanvas } = await importMod<{
  renderUniverseCanvas: (props: Record<string, unknown>) => unknown;
}>('views/universe/index.ts');

const t = uiTokens();
const NOW = Date.UTC(2026, 0, 15, 12);
const system = crowdedSystem(NOW);

function scene(usage: 'on' | 'off' = 'on', canvasHeight = 1040, nowMs = NOW) {
  const view = new SystemDayView({
    unsaved: () => [],
    trails: { agentTrail: () => ({ kind: 'waiting' }), wantTrails: () => {} },
  });
  return view.scene({
    snapshot: { ...system.snapshot, usage },
    index: system.index,
    systemId: system.systemId,
    selectedId: null,
    question: null,
    demo: true,
    nowMs,
    canvasHeight,
    provider: () => '',
    reducedMotion: false,
  });
}

function band(model: ReturnType<typeof scene>['band'], width: number) {
  const props = {
    t,
    band: model,
    width,
    canvasHeight: 1040,
    onSelect: () => {},
    onOpenData: () => {},
  };
  return { node: renderSystemBand(props), height: systemBandHeight(props) };
}

function ids(node: RecordedNode): string[] {
  return [
    ...(node.idName === undefined || node.idName === null ? [] : [node.idName]),
    ...node.childNodes.flatMap((child) => ids(child)),
  ];
}

describe('views/universe/band', () => {
  test('has five tabs, a ranking for many planets, and folds to its header', () => {
    const open = band(scene().band, 1280);
    const found = ids(open.node as unknown as RecordedNode);
    for (const tab of ['working', 'turns', 'waiting', 'context', 'tokens']) {
      expect(found).toContain(`system-tab-${tab}`);
    }
    expect(found).toContain('system-band-ranking');
    const folded = band(scene('on', 500).band, 1280);
    expect(folded.height).toBeLessThan(open.height);
    expect(ids(folded.node as unknown as RecordedNode)).not.toContain('system-band-ranking');
  });

  test('ranks under the chart at every width, at a height that reading does not change', () => {
    const few = crowdedSystem(NOW, 3, 0);
    const view = new SystemDayView({
      unsaved: () => [],
      trails: { agentTrail: () => ({ kind: 'waiting' }), wantTrails: () => {} },
    });
    const model = (): ReturnType<typeof scene>['band'] =>
      view.scene({
        snapshot: few.snapshot,
        index: few.index,
        systemId: few.systemId,
        selectedId: null,
        question: null,
        demo: true,
        nowMs: NOW,
        canvasHeight: 1040,
        provider: () => '',
        reducedMotion: false,
      }).band;
    for (const width of [480, 900, 1500]) {
      const rest = band(model(), width);
      const row = model().lines[0]?.points.find((point) => point.y !== null);
      model().onReading(row?.x ?? null);
      const read = band(model(), width);
      expect(ids(read.node as unknown as RecordedNode)).toContain('system-band-ranking');
      expect(ids(read.node as unknown as RecordedNode)).toContain('system-rank-planet:sample-0');
      expect(read.height).toBe(rest.height);
      model().onReading(null);
    }
    view.close();
  });

  test('keeps one height for every tab, note, helper, and number of lines read so far', () => {
    const { band: model } = scene();
    const tabs = ['working', 'turns', 'waiting', 'context', 'tokens'] as const;
    const notes = ['Reading session record (3): Sample 1, Sample 2, Sample 3', 'No value yet'];
    const helpers = new Map(model.day.hours.map((hour) => [hour.x, 8000]));
    for (const width of [1920, 1000, 700, 500]) {
      const heights = new Set<number>();
      const add = (change: Partial<typeof model>): void => {
        heights.add(band({ ...model, ...change }, width).height);
      };
      for (const measure of tabs) {
        for (const count of [0, 3, 12]) {
          const lines = model.lines.slice(0, count);
          add({ measure, lines });
          add({ measure, lines, notes });
          add({ measure, lines: lines.map((line) => ({ ...line, helpers })) });
          add({
            measure,
            lines: lines.map((line) => ({ ...line, label: `${line.label} renamed` })),
          });
        }
      }
      add({ measure: 'context', contextInTokens: true });
      add({ measure: 'tokens', usageOff: true, lines: [] });
      expect({ width, heights: heights.size }).toEqual({ width, heights: 1 });
    }
  });

  test('"Now" stands alone at the end of a narrow chart when midnight was just before', () => {
    const nowMs = new Date(2026, 0, 15, 1, 37).getTime();
    const model = scene('on', 1040, nowMs).band;
    const hours = (width: number) => {
      const root = band(model, width).node as unknown as RecordedNode;
      return ids(root)
        .filter((id) => id.startsWith('system-band-chart-tick-label-'))
        .flatMap((id) => collectText(findById(root, id) as RecordedNode));
    };
    expect(hours(280)).toEqual(['06:00', '12:00', '18:00', 'Now']);
    expect(hours(1280).slice(-2)).toEqual(['00:00', 'Now']);
  });

  test('a chart without a record is one line, and grows only when asked to', () => {
    const { band: model } = scene();
    const shown: string[] = [];
    const onShowChart = (): void => {
      shown.push('chart');
    };
    for (const width of [1920, 1000, 500]) {
      const open = band(model, width).height;
      const empty = band({ ...model, lines: [], recording: true, line: 'empty' }, width);
      const begun = band({ ...model, line: 'begun', onShowChart }, width);
      expect(empty.height).toBeLessThan(open - 200);
      expect(begun.height).toBe(empty.height);
      const root = empty.node as unknown as RecordedNode;
      expect(findById(root, 'system-band-chart')).toBeNull();
      expect(collectText(root)).toContain('No record yet. It fills while Simian Space is open.');
      expect(findById(root, 'system-band-show')).toBeNull();
      findById(begun.node as unknown as RecordedNode, 'system-band-show')?.onClick?.(
        { click_count: 1 },
        makeFakeContext(),
      );
    }
    expect(shown).toEqual(['chart', 'chart', 'chart']);
  });

  test('what could not be read stands where the record would, never "No record yet"', () => {
    const { band: model } = scene();
    const readFailure = 'The record for Jan 15 cannot be read.';
    const textOf = (change: Partial<typeof model>): string => {
      const { node } = band({ ...model, recording: true, readFailure, ...change }, 1000);
      return collectText(node as unknown as RecordedNode).join(' ');
    };
    const empty = textOf({ lines: [], line: 'empty' });
    expect(empty).toContain(readFailure);
    expect(empty).not.toContain('No record yet');
    expect(textOf({ line: 'begun' })).toContain(`The record has begun. · ${readFailure}`);
    expect(textOf({ line: null })).toContain(readFailure);
  });

  test('gives every planet, the time, and the missing ones a place in the kept rows', () => {
    const { band: model } = scene();
    for (const width of [1920, 1000, 731, 730, 729, 700, 500]) {
      const lines = model.lines.slice(0, 11);
      const made = band({ ...model, lines, measure: 'tokens' }, width);
      const ranking = findById(made.node as unknown as RecordedNode, 'system-band-ranking');
      const cells = ranking?.childNodes[0]?.childNodes ?? [];
      const cell = Number(lastCallArg(cells[1] as RecordedNode, 'w'));
      // Beside the band's margin, padding, and border.
      const columns = Math.floor((width - 46) / cell);
      expect(cells).toHaveLength(12);
      expect(Math.ceil(13 / columns) * 20).toBe(Number(lastCallArg(ranking as RecordedNode, 'h')));
    }
  });

  test('the header has the state first, and the day only with what is known of it', () => {
    const { band: model } = scene();
    const day = { recordedMs: 70 * 60_000, turns: 0, workedMs: 111 * 60_000, missed: false };
    const words = (width: number, of: typeof model.totals.day): readonly string[] => {
      const made = band({ ...model, totals: { ...model.totals, day: of } }, width);
      const totals = findById(made.node as unknown as RecordedNode, 'system-band-totals');
      return collectText(totals as RecordedNode);
    };
    const counts = ['11 working', '1 needs you', '0 idle'];
    expect(words(1900, null)).toEqual(counts);
    expect(words(1900, day)).toEqual([
      ...counts,
      'Recorded 1h 10m of 24h:',
      '0 turns · 1h 51m worked',
    ]);
    expect(words(1900, { ...day, recordedMs: 24 * 3_600_000 }).slice(3)).toEqual([
      'Last 24h:',
      '0 turns · 1h 51m worked',
    ]);
  });

  test('an hour recorded in part says so where it has room, and then its numbers stand alone', () => {
    const { band: model } = scene();
    const hour = model.day.hours[10];
    const [first] = model.lines;
    if (hour === undefined || first === undefined) throw new Error('Expected a day and a line');
    const hours = model.day.hours.map((one) =>
      one === hour ? { ...one, observedMs: 34 * 60_000 } : one,
    );
    const text = (width: number, missed: readonly number[] = []): string => {
      const points = [{ x: hour.x, y: 0 }];
      const line = { ...first, points, partial: new Set([hour.x]), missed: new Set(missed) };
      const day = { ...model.day, hours };
      const made = band({ ...model, day, lines: [line], readingX: hour.x }, width);
      const ranking = findById(made.node as unknown as RecordedNode, 'system-band-ranking');
      return collectText(ranking as RecordedNode).join(' ');
    };
    expect(text(1900)).toContain('· 34m recorded');
    expect(text(1900)).not.toContain('≥');
    expect(text(1900, [hour.x])).toContain('≥0m');
    expect(text(500)).not.toContain('recorded');
    expect(text(500)).toContain('≥0m');
  });

  test('says how many planets were not observed at all', () => {
    const { band: model } = scene();
    const made = band({ ...model, lines: model.lines.slice(0, 9) }, 1280);
    expect(collectText(made.node as unknown as RecordedNode)).toContain('3 not observed');
  });

  test('a held reading keeps its hour when the minute changes', () => {
    const { band: model } = scene();
    const hour = model.day.hours[10];
    if (hour === undefined) throw new Error('Expected a day');
    const texts = (readingX: number): string =>
      collectText(band({ ...model, readingX }, 1280).node as unknown as RecordedNode).join(' ');
    expect(texts(hour.x - 60_000)).toBe(texts(hour.x));
    expect(texts(hour.x - 60_000)).not.toContain('Not observed');
  });

  test('token readings name their parts, and lower bounds in every part', () => {
    const { band: model } = scene();
    const x = model.day.hours[10]?.x ?? 0;
    const [first] = model.lines;
    if (first === undefined) throw new Error('Expected a line');
    const text = (partial: readonly number[], width = 1280, planetCount = 3): string => {
      const line = {
        ...first,
        points: [{ x, y: 95_000 }],
        read: new Map([[x, 90_000]]),
        helpers: new Map([[x, 2000]]),
        partial: new Set(partial),
      };
      const shown = { ...model, planetCount, lines: [line], readingX: x };
      const made = band({ ...shown, measure: 'tokens' }, width);
      const root = made.node as unknown as RecordedNode;
      const row = findById(root, `system-rank-${first.id}`);
      return `${collectText(root).join(' ')} / ${row?.tooltipText}`;
    };
    expect(text([])).toContain('90k read, 5k written');
    const whole = '95k tokens, 90k read and 5k written, 2k of them by helpers';
    expect(text([])).toContain(whole);
    expect(text([x])).toContain('≥90k read, ≥5k written');
    // With many planets or in a narrow band a name has room for one value beside it.
    expect(text([], 1280, 12)).toContain('95k /');
    expect(text([], 1280, 12)).toContain(whole);
    expect(text([], 500)).not.toContain('90k read, 5k');
    expect(text([], 500)).toContain(whole);
    expect(text([x])).toContain('≥95k tokens, ≥90k read and ≥5k written, ≥2k of them by helpers');
  });

  test('an hour with only written tokens says so, apart from one without any value', () => {
    const { band: model } = scene();
    const x = model.day.hours[10]?.x ?? 0;
    const [first, second, third] = model.lines;
    if (!(first && second && third)) throw new Error('Expected three lines');
    const lines = [
      { ...first, points: [{ x, y: 5 }] },
      { ...second, points: [{ x, y: null }], onlyWritten: new Set([x]) },
      { ...third, points: [{ x, y: null }] },
    ];
    const made = band({ ...model, measure: 'tokens', lines, readingX: x }, 1280);
    const ranking = findById(made.node as unknown as RecordedNode, 'system-band-ranking');
    const words = collectText(ranking as RecordedNode);
    expect(words).toContain('1 only written');
    expect(words).toContain('1 no value at this time');
    const cell = findById(ranking as RecordedNode, 'system-rank-only-written');
    expect(cell?.tooltipText).toContain('their sum is not known');
  });

  test('renders 12 planets and 30 moons, band and cards, in under 16 ms', () => {
    const made = scene();
    const render = (): void => {
      band(made.band, 1280);
      renderUniverseCanvas({
        canvasWidth: 1100,
        canvasHeight: 700,
        expandedLists: new Set(),
        t,
        snapshot: system.snapshot,
        index: system.index,
        scale: 'system',
        scan: 'activity',
        machineId: system.index.systemById.get(system.systemId)?.machineId ?? null,
        systemId: system.systemId,
        planetId: null,
        selection: { kind: 'none' },
        reducedMotion: false,
        preferDirectoriesWhenEmpty: false,
        nowMs: NOW,
        handlers: UNIVERSE_HANDLERS,
        systemScene: made,
      });
    };
    expect(fastestMs(16, () => measureRender(render))).toBeLessThan(16);
  });
});
