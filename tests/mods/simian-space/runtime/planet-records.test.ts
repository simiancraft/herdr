import { describe, expect, test } from 'bun:test';
import { performance } from 'node:perf_hooks';
import type { Context } from 'gpui-kit';
import type { AgentTrailState } from '../../../../src/mods/simian-space/model/session/trail.ts';
import { type NestedViewClass, nestedView } from '../../../nested-view.ts';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  makeFakeContext,
  type RecordedNode,
} from '../kit-standin.ts';
import { crowdedSystem } from '../views/universe/band/crowded.ts';
import { lasting } from '../views/universe/planet/lasting.ts';
import { wholeWindow } from './whole-window-standin.ts';

await installKitStandin();
const { PlanetRecords } = await importMod<
  typeof import('../../../../src/mods/simian-space/runtime/planet-records.ts')
>('runtime/planet-records.ts');

const NOW = Date.UTC(2026, 0, 15, 12);
const STYLE = { color: '#ff8855', mark: 'circle', dash: 'solid' } as const;

/** What has changed since the record was read. */
interface Later {
  readonly minutes?: number;
  readonly contextUsed?: number;
  readonly width?: number;
}

/** The records of one window, whose own views work and end as in the host. */
function stage(
  first: AgentTrailState,
  count = 3,
  theirs: Readonly<Record<string, AgentTrailState>> = {},
) {
  const { planets, snapshot, index } = crowdedSystem(NOW, count, 3);
  const asked: (readonly string[])[] = [];
  const views: { render(): RecordedNode; cx: Context }[] = [];
  const outcomes = [
    {
      repository: 'sample/app',
      number: 12,
      firstMs: NOW - 2 * 3_600_000,
      outcome: { kind: 'not-known', reason: 'not-read' },
      closedIssues: { kind: 'not-known', reason: 'outcome-not-known' },
    },
  ] as const;
  let trail = first;
  const records = new PlanetRecords({
    agentTrail: (address) => theirs[address] ?? trail,
    wantTrails: (addresses) => {
      asked.push(addresses);
    },
    pullRequests: () => outcomes,
    demoWork: () => null,
  });
  let redrawn = 0;
  let windows = 0;
  /** What stood on the screen, one picture for each time the sections were drawn. */
  const pictures: RecordedNode[] = [];
  const soon: ((cx: Context) => void)[] = [];
  let isPlaced = false;
  const ownPicture = (): void => {
    const own = views.at(-1);
    if (own !== undefined) pictures.push(own.render());
  };
  const owner = {
    ...makeFakeContext(),
    timer: { after: (_ms: number, run: (cx: Context) => void) => soon.push(run) },
    // The view is told to draw again; without one the window is.
    notify: (view?: unknown) => {
      if (view === undefined) windows += 1;
      else {
        redrawn += 1;
        ownPicture();
      }
    },
    new(ViewClass: NestedViewClass<RecordedNode>, props: unknown) {
      let released = false;
      const cx = {
        ...makeFakeContext(),
        focus_handle: () => ({
          focus() {
            if (released) throw new Error('this focus handle has been released');
          },
          is_focused: () => false,
          release: () => true,
        }),
      } as unknown as Context;
      views.push({ render: () => nestedView(ViewClass, props).render(), cx });
      return { release: () => (released = true) };
    },
  } as unknown as Context;
  /** One frame, and what it asked to have done right after it. */
  const render = (at = 0, demo = false, later: Later = {}): RecordedNode => {
    const found = planets[at];
    if (found === undefined) throw new Error('the system has this planet');
    const planet = { ...found, contextUsed: later.contextUsed ?? found.contextUsed };
    records.begin();
    const [section] = records.sections({
      planet,
      snapshot: { ...snapshot, usage: 'on' },
      index,
      demo,
      nowMs: NOW + (later.minutes ?? 0) * 60_000,
      width: later.width ?? 900,
      peers: planets,
      styles: new Map(planets.map((peer) => [peer.id, STYLE] as const)),
      reducedMotion: true,
      onOpenData: () => {},
    });
    const drawn = section as unknown as RecordedNode;
    const inPlace = drawn.idName === 'planet-record-sections';
    if (inPlace) pictures.push(drawn);
    else if (!isPlaced) ownPicture();
    isPlaced = !inPlace;
    for (const run of soon.splice(0)) run(owner);
    return drawn;
  };
  /** One frame and the watch after it; the section as it is drawn in place. */
  const show = (at = 0, demo = false, later: Later = {}): RecordedNode => {
    const drawn = render(at, demo, later);
    records.flush(owner);
    return drawn;
  };
  return {
    records,
    owner,
    redrawn: () => redrawn,
    windows: () => windows,
    pictures,
    render,
    asked,
    views,
    show,
    leave: () => {
      records.begin();
      records.flush(owner);
    },
    read: (next: AgentTrailState) => {
      trail = next;
    },
  };
}

const NO_KEYS = { onLeave: () => {}, onGone: () => {} };

const part = (section: RecordedNode, id: string): RecordedNode => {
  const node = findById(section, id);
  if (node === null) throw new Error(`${id} is not drawn`);
  return node;
};
const says = (section: RecordedNode): string =>
  collectText(part(section, 'planet-context-reading')).join('');

describe('runtime/planet-records', () => {
  test('gives the sections of a planet their lines one after the other, each in its place', () => {
    const { records, owner, pictures, show, leave } = stage(lasting(NOW, 26));
    records.init(wholeWindow(owner), NO_KEYS);
    const charts = [
      'planet-context-chart-plotFrame',
      'planet-tokens-chart-plotFrame',
      'planet-work-rows-plot',
    ];
    const drawn = (section: RecordedNode) => charts.filter((id) => findById(section, id) !== null);
    const heights = (section: RecordedNode) =>
      ['planet-context-section', 'planet-tokens-section', 'planet-work-section'].map((id) =>
        lastCallArg(part(section, id), 'h'),
      );
    for (let frame = 0; frame < 4; frame += 1) show(0);
    const frames = [...pictures];
    expect(frames.map(drawn)).toEqual([[], [], charts.slice(0, 1), charts]);
    expect(new Set(frames.map((frame) => heights(frame).join(' '))).size).toBe(1);
    expect(drawn(show(1))).toEqual([]);
    leave();
  });

  test('no section says of an agent what was true of the one shown before it', () => {
    const { records, owner, pictures, show } = stage({ kind: 'not-reported' }, 3, {
      'sample/p1': { kind: 'waiting' },
    });
    records.init(wholeWindow(owner), NO_KEYS);
    for (let frame = 0; frame < 4; frame += 1) show(0);
    const from = pictures.length;
    for (let frame = 0; frame < 4; frame += 1) show(1);
    const words = pictures.slice(from).map((section) => collectText(section).join(' '));
    expect(words.filter((text) => text.includes('not reported'))).toEqual([]);
    records.close();
  });

  test('a later reading gives the first chart its line, then the two below it, and the strip last', () => {
    const { records, owner, pictures, views, show, read, windows } = stage(lasting(NOW, 26));
    records.init(wholeWindow(owner), NO_KEYS);
    for (let frame = 0; frame < 4; frame += 1) show();
    const stripOf = (section: RecordedNode) =>
      JSON.stringify(part(section, 'planet-context-strip'));
    const former = stripOf(pictures.at(-1) as RecordedNode);
    const before = { pictures: pictures.length, windows: windows() };
    read(lasting(NOW, 61));
    const spans = (section: RecordedNode) =>
      ['context', 'tokens', 'work'].map(
        (name) =>
          /of (\d+) h/.exec(collectText(part(section, `planet-${name}-reading`)).join(''))?.[1],
      );
    for (let frame = 0; frame < 4; frame += 1) show();
    const frames = pictures.slice(before.pictures);
    expect(frames.map(stripOf).map((strip) => strip === former)).toEqual([true, true, false]);
    expect(frames.map(spans)).toEqual([
      ['61', '26', '26'],
      ['61', '61', '61'],
      ['61', '61', '61'],
    ]);
    // The sections were drawn alone each time, by the one view they have had from the start.
    expect(windows()).toBe(before.windows);
    expect(views).toHaveLength(1);
    records.close();
  });

  test('a new context value stands on the chart right after the facts have it, before any watch', () => {
    const { records, owner, pictures, views, render, show, windows } = stage(lasting(NOW, 26));
    records.init(wholeWindow(owner), NO_KEYS);
    const shares = (section: RecordedNode): string =>
      collectText(part(section, 'planet-context-chart')).join(' ');
    for (let frame = 0; frame < 6; frame += 1) show(0, false, { contextUsed: 114_000 });
    const before = { pictures: pictures.length, windows: windows() };
    expect(shares(pictures.at(-1) as RecordedNode)).toContain('57%');
    // What the facts beside the planet are drawn from in this render.
    render(0, false, { contextUsed: 150_000 });
    const news = pictures.slice(before.pictures);
    expect(news.map((section) => shares(section).includes('75%'))).toEqual([true]);
    expect(shares(news[0] as RecordedNode)).not.toContain('57%');
    expect(windows()).toBe(before.windows);
    expect(views).toHaveLength(1);
    records.close();
  });

  test('names the shown agent and the others beside it, and nothing after the screen is left', () => {
    const { records, asked, show, leave } = stage(lasting(NOW, 26));
    show(0);
    show(0);
    show(1);
    show(1, true);
    show(2);
    leave();
    const [a, b, c] = ['sample/p0', 'sample/p1', 'sample/p2'] as const;
    expect(asked).toEqual([[a, b, c], [b, a, c], [], [c, a, b], []]);
    records.close();
  });

  test('the hours shown move with the strip and the keys, and "Now" follows the time again', () => {
    const { records, views, show, leave, read } = stage(lasting(NOW, 60));
    show();
    show();
    // From here on the section's own view stands for it, and its presses go there.
    const own = views[0];
    if (own === undefined) throw new Error('a section that rests has its own view');
    const key = (name: string): void => {
      part(own.render(), 'planet-context-strip-strip').onKeyDown?.(
        { key: name, modifiers: {} },
        own.cx,
      );
    };
    expect(says(own.render())).toContain('Last 12 of 60 h');
    key('ArrowLeft');
    const moved = says(own.render());
    expect(moved).not.toContain('Last');
    expect(moved).toContain('12 of 60 h');

    read(lasting(NOW, 61));
    show();
    show();
    expect(says(own.render())).toContain('12 of 61 h');
    expect(says(own.render())).not.toContain('Last');
    part(own.render(), 'planet-context-now').onClick?.({ click_count: 1 }, own.cx);
    expect(says(own.render())).toContain('Last 12 of 61 h');
    key('Home');
    expect(says(own.render())).not.toContain('Last');

    // Another planet, and the next visit to this one, begin with their own last hours.
    show(1);
    expect(says(own.render())).toContain('Last 12 of 61 h');
    show(0);
    key('Home');
    leave();
    show(0);
    expect(says(own.render())).toContain('Last 12 of 61 h');
    records.close();
  });

  test('the section takes a press in the same view after its record has changed', () => {
    const { records, views, show, read } = stage(lasting(NOW, 60));
    const press = (): void => {
      const own = views.at(-1);
      part(own?.render() as RecordedNode, 'planet-context-strip-strip').mouseDown.get('left')?.(
        {
          button: 'left',
          click_count: 1,
          position: { x: 200, y: 5 },
          local_position: { x: 200, y: 5 },
          modifiers: {},
        },
        own?.cx,
      );
    };
    show();
    show();
    press();
    read(lasting(NOW, 61));
    show();
    show();
    press();
    expect(says(views[0]?.render() as RecordedNode)).not.toContain('Last');
    expect(views).toHaveLength(1);
    records.close();
  });

  /** The three charts as they stand in their own view, and the pointer over each. */
  const charts = (given = stage(lasting(NOW, 60))) => {
    given.show();
    given.show();
    const own = given.views[0];
    if (own === undefined) throw new Error('sections that rest have their own view');
    const frames = ['planet-context-chart-plotFrame', 'planet-tokens-chart-plotFrame'];
    const plots = [...frames, 'planet-work-rows-plot'];
    return {
      ...given,
      plots,
      draw: () => own.render(),
      point: (id: string, x: number): void => {
        const event = { position: { x, y: 50 }, local_position: { x, y: 50 }, modifiers: {} };
        for (const { method, args } of part(own.render(), id).calls) {
          if (method !== 'on_mouse_move') continue;
          (args.at(-1) as (event: unknown, cx: unknown) => void)(event, own.cx);
        }
      },
      press: (id: string) => part(own.render(), id).onClick?.({ click_count: 1 }, own.cx),
      reading: (name: string): string =>
        collectText(part(own.render(), `planet-${name}-reading`)).join(''),
    };
  };
  const hourIn = (text: string): string => /(\d\d):\d\d/.exec(text)?.[1] ?? 'none';

  test('an hour pointed at in one chart is read in all three, and the window moves them all', () => {
    const { records, plots, draw, point, reading } = charts();
    const guides = ['planet-context-chart', 'planet-tokens-chart', 'planet-work-rows'];
    for (const plot of plots) {
      for (const x of [60, 300, 500]) {
        point(plot, x);
        const hours = ['context', 'tokens', 'work'].map((name) => hourIn(reading(name)));
        expect({ plot, x, hours: new Set(hours).size }).toEqual({ plot, x, hours: 1 });
        expect(hours[0]).not.toBe('none');
        for (const guide of guides) expect(findById(draw(), `${guide}-guide`)).not.toBeNull();
      }
    }
    records.close();
  });

  test('what is read of an hour is whole in every width', () => {
    for (const width of [258, 330, 479, 480, 560, 639, 640, 900, 1400]) {
      const { records, views, show } = stage(lasting(NOW, 60));
      show(0, false, { width });
      show(0, false, { width });
      const own = views[0];
      if (own === undefined) throw new Error('sections that rest have their own view');
      const readings = new Set<string>();
      for (let x = 60; x < width - 20; x += 40) {
        const event = { position: { x, y: 50 }, local_position: { x, y: 50 }, modifiers: {} };
        const plot = part(own.render(), 'planet-tokens-chart-plotFrame');
        const move = plot.calls.find(({ method }) => method === 'on_mouse_move')?.args.at(-1);
        (move as (event: unknown, cx: unknown) => void)(event, own.cx);
        for (const name of ['context-reading', 'tokens-reading', 'tokens-others', 'work-reading'])
          readings.add(collectText(part(own.render(), `planet-${name}`)).join(''));
      }
      expect(readings.size).toBeGreaterThan(8);
      expect([width, [...readings].filter((text) => text.includes('…'))]).toEqual([width, []]);
      records.close();
    }
  });

  test('the words tell the very value the dot stands on, whichever chart is pointed at', () => {
    const { records, plots, draw, point, reading } = charts();
    const [context, tokens] = plots;
    if (context === undefined || tokens === undefined) throw new Error('both charts are drawn');
    const times = new Set<string>();
    for (let x = 60; x < 640; x += 37) {
      point(tokens, x);
      const words = reading('context');
      const dot = lastCallArg(part(draw(), 'planet-context-chart-guide'), 'left');
      if (typeof dot !== 'number') throw new Error('the guide has a place');
      point(context, dot);
      expect(reading('context')).toBe(words);
      times.add(words);
    }
    expect(times.size).toBeGreaterThan(8);
    records.close();
  });

  test('the lines beside it are the highest within the hours shown, of those with a value there', () => {
    const rested = (hours: number) => lasting(NOW, 336, hours);
    const theirs = Object.fromEntries([
      ...Array.from({ length: 10 }, (_unused, at) => [`sample/p${at + 1}`, rested(14)]),
      ...Array.from({ length: 4 }, (_unused, at) => [`sample/p${at + 11}`, lasting(NOW, 10)]),
      ['sample/p15', { kind: 'waiting' }],
    ]);
    const { records, draw } = charts(stage(lasting(NOW, 20), 16, theirs));
    const names = collectText(part(draw(), 'planet-tokens-chart')).filter((text) =>
      /^Sample \d+$/.test(text),
    );
    // Ten wrote far more in two weeks, but nothing in these twelve hours: they come last.
    expect(new Set(names)).toContain('Sample 1');
    for (const busy of ['Sample 12', 'Sample 13', 'Sample 14', 'Sample 15'])
      expect(names).toContain(busy);
    expect(collectText(part(draw(), 'planet-tokens-section')).join(' ')).toContain(
      'the highest 10 of 15 others · 1 still being read',
    );
    expect(collectText(part(draw(), 'planet-context-rate')).join(' ')).toContain('14 of 15');
    records.close();
  });

  test('nothing of an agent is kept once its screen is left', () => {
    const { records, show, leave } = charts();
    leave();
    const kept = records as unknown as {
      readonly reading: unknown;
      readonly otherTokens: unknown;
      readonly drawn: unknown;
      readonly window: unknown;
    };
    const held = (): unknown[] => [kept.reading, kept.otherTokens, kept.drawn, kept.window];
    expect(held()).toEqual([null, null, null, null]);
    show();
    show();
    expect(held()).not.toContain(null);
    records.close();
  });

  test('a tab changes the tokens alone, and is kept for the next planet', () => {
    const { records, show, press, draw, reading } = charts();
    const before = collectText(part(draw(), 'planet-context-section')).join('|');
    expect(reading('tokens')).toContain('This hour');
    press('planet-tokens-cache');
    expect(collectText(part(draw(), 'planet-context-section')).join('|')).toBe(before);
    const title = (section: RecordedNode): string =>
      String(part(section, 'planet-tokens-chart').childNodes.length);
    expect(title(draw())).toBe(title(show(1)));
    records.close();
  });

  test('the same record gives the same series, and a changed one gives the new numbers', () => {
    const { records, show, draw, read, reading, point, plots } = charts();
    const words = (id: string): string => collectText(part(draw(), id)).join(' ');
    expect(words('planet-work-numbers')).toContain('tokens written');
    const numbers = words('planet-work-numbers');
    read(lasting(NOW, 61));
    show();
    show();
    expect(words('planet-work-numbers')).not.toBe(numbers);
    point(plots[1] ?? '', 300);
    expect(reading('tokens')).toContain('6k written');
    expect(words('planet-tokens-others')).toBe('Median of 2 others: 6k');
    records.close();
  });

  test('the charts give the same context as the facts, also minutes after the record was read', () => {
    const { records, show, draw } = charts();
    const ends = (minutes: number, contextUsed: number): string => {
      for (let frame = 0; frame < 2; frame += 1) show(0, false, { minutes, contextUsed });
      return collectText(part(draw(), 'planet-context-chart')).join(' ');
    };
    expect(ends(0, 114_000)).toContain('57%');
    expect(ends(4, 150_000)).toContain('75%');
    expect(ends(4, 150_000)).not.toContain('57%');
    expect(ends(4, 150_000)).toContain('Now');
    records.close();
  });

  test('the resting view draws a chart again when it gets the keys, and when they go elsewhere', () => {
    const { records, draw, show, owner, redrawn } = charts();
    records.init(wholeWindow(owner), NO_KEYS);
    const strip = 'planet-context-strip-strip';
    const look = (): string => JSON.stringify(part(draw(), strip).calls);
    const rest = look();
    records.focusBoundary('first', owner);
    expect(records.reachedPart).toBe('planet-context-strip:strip');
    const before = redrawn();
    show();
    show();
    expect(redrawn()).toBe(before + 1);
    expect(look()).not.toBe(rest);
    // A press in the top bar: nobody tells the sections.
    (owner as unknown as { focus_handle(): { focus(): void } }).focus_handle().focus();
    expect(records.reachedPart).toBeNull();
    const gone = redrawn();
    show();
    show();
    show();
    expect(redrawn()).toBe(gone + 1);
    records.moveFocus('next', owner);
    records.clearFocus();
    expect(records.hasFocus()).toBe(false);
    records.close();
  });

  test('the window gets the keys back when the chart that has them is no longer drawn', () => {
    const { records, show, leave, read, draw, owner } = charts();
    const gone: string[] = [];
    records.init(wholeWindow(owner), { ...NO_KEYS, onGone: (by) => gone.push(by) });
    records.focusBoundary('first', owner);
    show();
    show();
    expect(gone).toEqual([]);
    read({ kind: 'not-reported' });
    show();
    expect(gone).toEqual(['keyboard']);
    expect(records.hasFocus()).toBe(false);
    read(lasting(NOW, 60));
    show();
    show();
    records.focusBoundary('last', owner);
    show();
    leave();
    expect(gone).toEqual(['keyboard', 'keyboard']);
    show();
    show();
    // Tab had been at the strip before, but this time a press brought the keys to it.
    part(draw(), 'planet-context-strip-strip').mouseDown.get('left')?.(
      {
        button: 'left',
        click_count: 1,
        position: { x: 200, y: 5 },
        local_position: { x: 200, y: 5 },
        modifiers: {},
      },
      owner,
    );
    expect(records.hasFocus()).toBe(true);
    show();
    leave();
    expect(gone).toEqual(['keyboard', 'keyboard', 'press']);
    expect(records.focusBoundary('first', owner)).toBe(false);
    records.close();
  });

  test('one move of the pointer draws the sections in under 16 ms with twelve planets', () => {
    const { records, draw, point, plots } = charts(stage(lasting(NOW, 60), 12));
    const times = Array.from({ length: 21 }, (_unused, at) => {
      const start = performance.now();
      point(plots[1] ?? '', 100 + at * 30);
      draw();
      return performance.now() - start;
    }).sort((a, b) => a - b);
    expect(times[10]).toBeLessThan(16);
    records.close();
  });
});
