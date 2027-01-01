import { describe, expect, test } from 'bun:test';
import { performance } from 'node:perf_hooks';
import type { AsyncContext, Context } from 'gpui-kit';
import type { AgentTrailState } from '../../../../src/mods/simian-space/model/session/trail.ts';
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
  let trail = first;
  const records = new PlanetRecords({
    agentTrail: (address) => theirs[address] ?? trail,
    wantTrails: (addresses) => {
      asked.push(addresses);
    },
  });
  let redrawn = 0;
  const owner = {
    ...makeFakeContext(),
    // The view is told to draw again; without one the window is.
    notify: (view?: unknown) => {
      if (view !== undefined) redrawn += 1;
    },
    new(ViewClass: new () => { render(): RecordedNode }) {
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
      views.push({ render: () => new ViewClass().render(), cx });
      return { release: () => (released = true) };
    },
  } as unknown as Context;
  /** One frame and the watch after it; the section as it is drawn in place. */
  const show = (at = 0, demo = false, later: Later = {}): RecordedNode => {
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
      width: 900,
      peers: planets,
      styles: new Map(planets.map((peer) => [peer.id, STYLE] as const)),
      reducedMotion: true,
      onOpenData: () => {},
    });
    records.flush(owner);
    return section as unknown as RecordedNode;
  };
  return {
    records,
    owner,
    redrawn: () => redrawn,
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
  test('gives the strip and the chart of a planet their lines one after the other, each in its place', () => {
    const { records, show, leave } = stage(lasting(NOW, 26));
    records.init(makeFakeContext() as unknown as AsyncContext, NO_KEYS);
    const drawn = (section: RecordedNode) => ({
      // The words of the record come with the line of the strip.
      strip: collectText(part(section, 'planet-context-rate')).join('') !== '',
      chart: findById(section, 'planet-context-chart-plotFrame') !== null,
    });
    const frames = [show(0), show(0), show(0)];
    expect(frames.map(drawn)).toEqual([
      { strip: false, chart: false },
      { strip: true, chart: false },
      { strip: true, chart: true },
    ]);
    const heights = frames.map((frame) => lastCallArg(part(frame, 'planet-context-section'), 'h'));
    expect(new Set(heights).size).toBe(1);
    expect(drawn(show(1))).toEqual({ strip: false, chart: false });
    leave();
  });

  test('a later reading gives the chart its line, and the strip in the next frame', () => {
    const { records, show, read } = stage(lasting(NOW, 26));
    records.init(makeFakeContext() as unknown as AsyncContext, NO_KEYS);
    for (let frame = 0; frame < 3; frame += 1) show();
    const stripOf = (section: RecordedNode) =>
      JSON.stringify(part(section, 'planet-context-strip'));
    const former = stripOf(show());
    read(lasting(NOW, 61));
    const frames = [show(), show(), show()];
    expect(frames.map(says).map((words) => words.includes('of 61 h'))).toEqual([true, true, true]);
    expect(frames.map(stripOf).map((strip) => strip === former)).toEqual([true, false, false]);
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

  /** The chart as it stands in its own view, and the pointer over it. */
  const charts = (given = stage(lasting(NOW, 60))) => {
    given.show();
    given.show();
    const own = given.views[0];
    if (own === undefined) throw new Error('sections that rest have their own view');
    return {
      ...given,
      plot: 'planet-context-chart-plotFrame',
      draw: () => own.render(),
      point: (id: string, x: number): void => {
        const event = { position: { x, y: 50 }, local_position: { x, y: 50 }, modifiers: {} };
        for (const { method, args } of part(own.render(), id).calls) {
          if (method !== 'on_mouse_move') continue;
          (args.at(-1) as (event: unknown, cx: unknown) => void)(event, own.cx);
        }
      },
      reading: (name: string): string =>
        collectText(part(own.render(), `planet-${name}-reading`)).join(''),
    };
  };
  test('nothing of an agent is kept once its screen is left', () => {
    const { records, show, leave } = charts();
    leave();
    const kept = records as unknown as {
      readonly reading: unknown;
      readonly drawn: unknown;
      readonly window: unknown;
    };
    const held = (): unknown[] => [kept.reading, kept.drawn, kept.window];
    expect(held()).toEqual([null, null, null]);
    show();
    show();
    expect(held()).not.toContain(null);
    records.close();
  });

  test('a changed record gives the new values, and the others beside it are counted', () => {
    const { records, show, draw, read, reading } = charts();
    const before = reading('context');
    read(lasting(NOW, 61));
    show();
    show();
    expect(reading('context')).not.toBe(before);
    expect(collectText(part(draw(), 'planet-context-others')).join(' ')).toContain(
      '40 resets in the whole session',
    );
    expect(collectText(part(draw(), 'planet-context-rate')).join(' ')).toContain('2 others');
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
    records.init(owner, NO_KEYS);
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
    records.init(owner, { ...NO_KEYS, onGone: (by) => gone.push(by) });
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

  test('one move of the pointer draws the section in under 16 ms with twelve planets', () => {
    const { records, draw, point, plot } = charts(stage(lasting(NOW, 60), 12));
    const times = Array.from({ length: 21 }, (_unused, at) => {
      const start = performance.now();
      point(plot, 100 + at * 30);
      draw();
      return performance.now() - start;
    }).sort((a, b) => a - b);
    expect(times[10]).toBeLessThan(16);
    records.close();
  });
});
