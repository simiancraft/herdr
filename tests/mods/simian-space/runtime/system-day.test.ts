import { describe, expect, test } from 'bun:test';
import type { Context } from 'gpui-kit';
import { CutRender } from '../../../../src/lib/simian-herdr-ui/adapter/cut-render.ts';
import { demoTrail } from '../../../../src/mods/simian-space/model/demo/system-day.ts';
import { formatLocalDateKey } from '../../../../src/mods/simian-space/model/history/time.ts';
import { indexSnapshot } from '../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  AgentTrail,
  AgentTrailState,
} from '../../../../src/mods/simian-space/model/session/trail.ts';
import { WholeWindow } from '../../../../src/mods/simian-space/runtime/whole-window.ts';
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
import { until } from '../settle.ts';
import { crowdedSystem } from '../views/universe/band/crowded.ts';

await installKitStandin();
const { SystemDayView } =
  await importMod<typeof import('../../../../src/mods/simian-space/runtime/system-day.ts')>(
    'runtime/system-day.ts',
  );
const { uiTokens } =
  await importMod<typeof import('../../../../src/mods/simian-space/ui/tokens.ts')>('ui/tokens.ts');

type Load = NonNullable<ConstructorParameters<typeof SystemDayView>[0]['load']>;

const NOW = Date.UTC(2026, 0, 15, 12);
const system = crowdedSystem(NOW, 2, 0);
const trails = {
  agentTrail: (): AgentTrailState => ({ kind: 'waiting' }),
  wantTrails: () => {},
};

function input(demo: boolean, usage: 'on' | 'off' = 'on') {
  return {
    snapshot: { ...system.snapshot, usage },
    index: system.index,
    systemId: system.systemId,
    selectedId: null,
    question: null,
    demo,
    nowMs: NOW,
    canvasHeight: 900,
    provider: () => '',
    reducedMotion: false,
  };
}

function context(tasks: Promise<unknown>[]): Context {
  const cx = {
    notify: () => {},
    spawn: (run: (later: unknown) => Promise<void>) => {
      tasks.push(run(cx));
    },
  };
  return cx as unknown as Context;
}

function hover(node: RecordedNode, over: boolean, cx: Context): void {
  const handler = lastCallArg(node, 'on_hover') as (over: boolean, cx: Context) => void;
  handler(over, cx);
}

describe('runtime/system-day', () => {
  test('names the agents whose past it shows, and none once the screen is left', () => {
    const asked: (readonly string[])[] = [];
    const view = new SystemDayView({
      unsaved: () => [],
      load: () => Promise.resolve([]),
      trails: {
        agentTrail: (): AgentTrailState => ({ kind: 'not-reported' }),
        wantTrails: (addresses) => asked.push(addresses),
      },
    });
    const cx = context([]);
    view.begin();
    view.scene(input(false)).band.onMeasure('context', cx);
    view.begin();
    const { band } = view.scene(input(false));
    view.flush(cx);
    expect(asked).toEqual([['sample/p0', 'sample/p1']]);
    expect(band.lines).toEqual([]);
    expect(band.notes.join(' ')).toContain('Not reported by');
    view.begin();
    view.flush(cx);
    expect(asked.at(-1)).toEqual([]);
    view.close();
  });

  test('a question turns the chart once, until another choice, not until its numbers fail', () => {
    const view = new SystemDayView({ unsaved: () => [], trails });
    const cx = context([]);
    const shown = (question: 'consumption' | 'context' | null) => {
      view.begin();
      return view.scene({ ...input(true), question }).band;
    };
    const asked = (question: 'consumption' | 'context' | null) => {
      view.keepQuestion(question);
      return shown(question).measure;
    };
    expect(asked('consumption')).toBe('tokens');
    shown('consumption').onMeasure('turns', cx);
    // All numbers go for one refresh, and come back.
    expect(shown(null).measure).toBe('turns');
    expect(shown('consumption').measure).toBe('turns');
    // Taken off and asked anew while another screen is drawn, it turns the chart again.
    view.keepQuestion(null);
    expect(asked('consumption')).toBe('tokens');
    expect(asked('context')).toBe('context');
    expect(asked(null)).toBe('turns');
    // The same chart chosen by hand is a choice as well, and stays when the question goes.
    expect(asked('consumption')).toBe('tokens');
    shown('consumption').onMeasure('turns', cx);
    shown('consumption').onMeasure('tokens', cx);
    expect(asked(null)).toBe('tokens');
    shown(null).onMeasure('working', cx);
    expect(asked('context')).toBe('context');
    shown('context').onMeasure('context', cx);
    expect(asked('consumption')).toBe('tokens');
    expect(asked(null)).toBe('context');
    view.close();
  });

  test('an agent whose answers never say what they read is named, and its gaps stay gaps', () => {
    const quiet = { written: 0, readNew: null, readCached: null, toolCalls: 0 };
    const trail: AgentTrail = {
      knownFromMs: NOW - 4 * 3_600_000,
      knownUntilMs: NOW,
      sessionStartMs: null,
      contextLimit: null,
      context: { atMs: [], used: [] },
      resets: [],
      buckets: [4, 3, 2, 1].map((ago) => ({
        fromMs: NOW - ago * 3_600_000,
        toMs: NOW - (ago - 1) * 3_600_000,
        ...quiet,
        ...(ago === 3 ? { written: 500, readMissing: true } : {}),
      })),
      pullRequests: null,
    };
    const view = new SystemDayView({
      unsaved: () => [],
      trails: {
        agentTrail: () => ({ kind: 'ready', trail, readAtMs: NOW }),
        wantTrails: () => {},
      },
    });
    view.begin();
    const { band } = view.scene({ ...input(false), question: 'consumption' });
    expect(band.measure).toBe('tokens');
    expect(band.notes.join()).toContain('Only written tokens recorded (2)');
    const values = band.lines[0]?.points.map(({ y }) => y).slice(-4);
    expect(values).toEqual([0, null, 0, 0]);
    view.close();
  });

  test('reads the record once and keeps the series for the minute', async () => {
    let loads = 0;
    const tasks: Promise<unknown>[] = [];
    const view = new SystemDayView({
      unsaved: () => [],
      trails,
      load: () => {
        loads += 1;
        return Promise.resolve([]);
      },
    });
    view.begin();
    expect(view.scene(input(false)).band.loaded).toBe(false);
    view.flush(context(tasks));
    await until(() => view.scene(input(false)).band.loaded, 'the record is read');
    view.flush(context(tasks));
    expect(loads).toBe(1);
    const first = view.scene(input(false)).band.day;
    expect(view.scene(input(false)).band.day).toBe(first);
    view.close();
  });

  test('says what of the record could not be read, where the shown measure comes from it', async () => {
    const readWith = async (load: Load) => {
      const view = new SystemDayView({ unsaved: () => [], trails, load });
      const cx = context([]);
      const shown = (demo = false) => {
        view.begin();
        const made = view.scene(input(demo));
        view.flush(cx);
        return made;
      };
      shown();
      await until(() => shown().band.loaded, 'the reading has ended');
      return { view, shown, cx };
    };
    const broken = await readWith(() => Promise.reject(new Error('no disk')));
    expect(broken.shown().band.readFailure).toBe('Local history could not be loaded.');
    const [planet] = broken.shown().planets;
    if (planet === undefined) throw new Error('Expected a planet');
    expect(broken.shown().facts(planet).day.at(-1)).toBe('Record not readable');
    expect(broken.shown(true).band.readFailure).toBeUndefined();
    broken.shown().band.onMeasure('context', broken.cx);
    expect(broken.shown().band.readFailure).toBeUndefined();
    broken.view.close();

    const damaged = await readWith((_nowMs, onReadFailure) => {
      onReadFailure('unreadable', formatLocalDateKey(NOW));
      return Promise.resolve([]);
    });
    expect(damaged.shown().band.readFailure).toBe('The record for Jan 15 cannot be read.');
    damaged.view.close();

    const unsaved = 'What is recorded now cannot be saved.';
    const view = new SystemDayView({ unsaved: () => [], saveFailure: () => unsaved, trails });
    view.begin();
    expect(view.scene(input(false)).band.notes).toContain(unsaved);
    expect(view.scene(input(true)).band.notes).not.toContain(unsaved);
    view.close();

    const whole = await readWith(() => Promise.resolve([]));
    expect(whole.shown().band.readFailure).toBeUndefined();
    whole.view.close();
  });

  test('a chart that began without a record waits for a press, or for the next visit', async () => {
    let state: AgentTrailState = { kind: 'waiting' };
    let demo = true;
    const view = new SystemDayView({
      unsaved: () => [],
      load: () => Promise.resolve([]),
      trails: { agentTrail: () => state, wantTrails: () => {} },
    });
    const cx = context([]);
    const shown = () => {
      view.begin();
      const { band } = view.scene(input(demo));
      view.flush(cx);
      return band;
    };
    // Demo has a day from the start, so its chart is whole.
    expect(shown().line).toBeNull();
    demo = false;
    shown().onMeasure('context', cx);
    await until(() => shown().loaded, 'the record is read');
    state = { kind: 'not-reported' };
    expect(shown().line).toBe('empty');
    state = { kind: 'ready', trail: demoTrail('sample/p0', null, NOW), readAtMs: NOW };
    const begun = shown();
    expect(begun.line).toBe('begun');
    expect(shown().line).toBe('begun');
    begun.onShowChart(cx);
    expect(shown().line).toBeNull();
    state = { kind: 'not-reported' };
    expect(shown().line).toBe('empty');
    view.leave();
    state = { kind: 'ready', trail: demoTrail('sample/p0', null, NOW), readAtMs: NOW };
    expect(shown().line).toBeNull();
    view.close();
  });

  test('computes the next minute between renders, not inside one', () => {
    const view = new SystemDayView({ unsaved: () => [], trails });
    view.begin();
    const first = view.scene(input(true)).band;
    const later = { ...input(true), nowMs: NOW + 60_000 };
    view.begin();
    expect(view.scene(later).band.day).toBe(first.day);
    let asked = 0;
    view.flush({ ...context([]), notify: () => (asked += 1) } as unknown as Context);
    expect(asked).toBe(1);
    expect(view.scene(later).band.day).not.toBe(first.day);
    view.close();
  });

  test('gives the chart the same tokens on every render, so that its paths are kept', () => {
    const view = new SystemDayView({ unsaved: () => [], trails });
    const first = view.scene(input(true)).band.context.tokens;
    expect(view.scene(input(true)).band.context.tokens).toBe(first);
    view.close();
  });

  test('a planet keeps its style on every screen, and one that is gone is forgotten', () => {
    const view = new SystemDayView({ unsaved: () => [], trails });
    const provider = () => '';
    const both = view.stylesOf(system.planets, provider, system.index);
    const [first, second] = system.planets;
    if (first === undefined || second === undefined) throw new Error('the system has two planets');
    const bodies = system.snapshot.bodies.filter(({ id }) => id !== first.id);
    const index = indexSnapshot({ ...system.snapshot, bodies });
    const former = { body: first, order: [first.id, second.id] };
    const open = view.stylesOf([second], provider, { ...index, former });
    expect(open.get(first.id)).toBe(both.get(first.id));
    const left = view.stylesOf([second], provider, index);
    expect([...left.keys()]).toEqual([second.id]);
    expect(left.get(second.id)).toBe(both.get(second.id));
  });

  test('the row keeps its order while it is shown, and brings waiting planets first on return', () => {
    const three = crowdedSystem(NOW, 3, 0);
    const withStates = (states: readonly string[]) => {
      const bodies = three.snapshot.bodies.map((body) => {
        const at = three.planets.findIndex((planet) => planet.id === body.id);
        return at < 0 ? body : { ...body, status: (states[at] ?? 'idle') as typeof body.status };
      });
      const snapshot = { ...three.snapshot, bodies };
      return { ...input(true), snapshot, index: indexSnapshot(snapshot) };
    };
    const view = new SystemDayView({ unsaved: () => [], trails });
    const cx = context([]);
    const order = (states: readonly string[]) => {
      view.begin();
      const { planets } = view.scene({ ...withStates(states), systemId: three.systemId });
      view.flush(cx);
      return planets.map((body) => `${body.label} ${body.status}`);
    };
    const opened = ['Sample 3 blocked', 'Sample 1 working', 'Sample 2 working'];
    expect(order(['working', 'working', 'blocked'])).toEqual(opened);
    const changed = ['working', 'blocked', 'working'];
    expect(order(changed)).toEqual(['Sample 3 working', 'Sample 1 working', 'Sample 2 blocked']);
    view.begin();
    view.flush(cx);
    view.flush(cx);
    const back = ['Sample 2 blocked', 'Sample 1 working', 'Sample 3 working'];
    expect(order(changed)).toEqual(back);
    expect(order(changed)).toEqual(back);
    expect(order(['error', 'working', 'working'])[0]).toBe('Sample 2 working');
    view.leave();
    expect(order(['error', 'working', 'working'])[0]).toBe('Sample 1 error');
    view.close();
  });

  test('asks once for the planet one came from or has chosen, and else leaves the row alone', () => {
    const many = crowdedSystem(NOW, 12, 12);
    const view = new SystemDayView({ unsaved: () => [], trails });
    const cx = context([]);
    let turn = 0;
    /** What one more frame of the screen asks for: a planet, and whether the row glides to it. */
    const asked = (selectedId: string | null) => {
      view.begin();
      const { reveal } = view.scene({ ...input(true), ...many, selectedId }).row;
      view.flush(cx);
      if (reveal === null || reveal.turn === turn) return null;
      turn = reveal.turn;
      return `${reveal.glide === false ? 'at once' : 'gliding'}: ${reveal.id}`;
    };
    const leave = () => {
      view.begin();
      view.flush(cx);
    };
    // A first visit begins at the start, where the waiting ones stand.
    expect(asked(null)).toBeNull();
    expect(asked('planet:sample-9')).toBe('gliding: planet:sample-9');
    expect(asked('planet:sample-9')).toBeNull();
    expect(asked('moon:sample-7')).toBe('gliding: planet:sample-7');
    leave();
    // The same choice as before: the row stays where the person left it.
    expect(asked('moon:sample-7')).toBeNull();
    leave();
    view.comeFrom('planet:sample-8');
    expect(asked('moon:sample-7')).toBe('at once: planet:sample-8');
    leave();
    // It counts for one return only.
    expect(asked('moon:sample-7')).toBeNull();
    // A press on a line or a name of the planet chosen before brings it back into view.
    view.reveal('planet:sample-7');
    expect(asked('moon:sample-7')).toBe('gliding: planet:sample-7');
    view.close();
  });

  test('the lines that stand out are the highest of the shown measure, held for the visit', async () => {
    const many = crowdedSystem(NOW);
    let shift = 0;
    let demo = true;
    const view = new SystemDayView({
      unsaved: () => [],
      load: () => Promise.resolve([]),
      trails: {
        agentTrail: (address): AgentTrailState => {
          const past = `sample/p${(Number(address.slice(8)) + shift) % 12}`;
          return { kind: 'ready', trail: demoTrail(past, null, NOW), readAtMs: NOW };
        },
        wantTrails: () => {},
      },
    });
    const cx = context([]);
    const strongest = (selectedId: string | null = null) => {
      const props = { ...input(demo), ...many, selectedId };
      view.begin();
      view.scene(props);
      view.flush(cx);
      const { lines } = view.scene(props).band;
      const newest = (line: (typeof lines)[number]) => line.points.at(-1)?.y ?? 0;
      const total = (line: (typeof lines)[number]) =>
        line.points.reduce((sum, point) => sum + (point.y ?? 0), 0);
      const ranked = [...lines].sort((a, b) => newest(b) - newest(a) || total(b) - total(a));
      return {
        highest: ranked.slice(0, 4).map(({ id }) => id),
        lowest: ranked.at(-1)?.id ?? '',
        shown: ranked.filter((line) => line.emphasis === 'normal').map(({ id }) => id),
        strong: lines.filter((line) => line.emphasis === 'strong').map(({ id }) => id),
      };
    };
    const picks = new Set<string>();
    for (const measure of ['working', 'turns', 'context', 'tokens'] as const) {
      view.scene({ ...input(true), ...many }).band.onMeasure(measure, cx);
      const { highest, shown } = strongest();
      expect({ measure, shown }).toEqual({ measure, shown: highest });
      picks.add(shown.toSorted().join());
    }
    expect(picks.size).toBeGreaterThan(1);

    demo = false;
    strongest();
    await until(() => view.scene({ ...input(demo), ...many }).band.loaded, 'the record is read');
    const first = strongest();
    expect(first.shown).toEqual(first.highest);
    shift = 5;
    const held = strongest();
    expect(held.highest).not.toEqual(first.highest);
    expect(held.shown.toSorted()).toEqual(first.shown.toSorted());
    expect(strongest(held.lowest).strong).toEqual([held.lowest]);
    view.leave();
    expect(strongest().shown).toEqual(held.highest);
    view.close();
  });

  test('the band has a view of its own, which a reading redraws and a press leaves', () => {
    const window = new WholeWindow();
    const view = new SystemDayView({ unsaved: () => [], trails, wholeWindow: window });
    let whole = 0;
    let made = 0;
    const live: { render(): unknown }[] = [];
    const redrawn: unknown[] = [];
    const owner = {
      ...context([]),
      notify: (target?: unknown) => {
        if (target === undefined) whole += 1;
        else redrawn.push(target);
      },
      new(ViewClass: NestedViewClass, props: unknown) {
        made += 1;
        const entity = { render: () => nestedView(ViewClass, props).render(), release: () => true };
        live.push(entity);
        return entity;
      },
    } as unknown as Context;
    window.keep(owner);
    const pressed: string[] = [];
    const frame = (selectedId: string | null = null) => {
      view.begin();
      const { band } = view.scene({ ...input(true), selectedId });
      const place = view.placeBand({
        t: uiTokens(),
        band,
        width: 1280,
        canvasHeight: 900,
        onSelect: (id, cx) => {
          pressed.push(id);
          cx.notify();
        },
        onOpenData: () => {},
      });
      view.flush(owner);
      return { band, place };
    };
    frame();
    const { band } = frame();
    expect(made).toBe(1);
    frame();
    const draw = () => live.at(-1)?.render() as RecordedNode;
    const rest = collectText(draw()).join(' ');
    whole = 0;
    band.onReading(band.day.hours[10]?.x ?? null);
    expect(view.takeReadingMove()).toBe(false);
    expect(collectText(draw()).join(' ')).not.toBe(rest);

    const own = { ...makeFakeContext(), notify: () => {} } as unknown as Context;
    const row = findById(draw(), 'system-rank-planet:sample-1');
    if (row === null || row === undefined) throw new Error('Expected a ranked planet');
    hover(row, true, own);
    expect(view.scene(input(true)).band.pointedId).toBe('planet:sample-1');
    hover(row, false, own);
    expect(view.scene(input(true)).band.pointedId).toBeNull();
    // Herdr does not always say that the pointer has left, so the name follows its steps.
    const step = (x: number, y = 9) => {
      const name = findById(draw(), 'system-rank-planet:sample-1');
      const heard = name && lastCallArg(name, 'on_window_mouse_move');
      const bounds = { x: 0, y: 0, width: 90, height: 18 };
      if (typeof heard === 'function') heard({ local_position: { x, y }, bounds }, own);
      return typeof heard === 'function';
    };
    for (const [x, y] of [
      [95, 9],
      [-5, 9],
      [40, 23],
      [40, -5],
    ] as const) {
      hover(row, true, own);
      // A box between two pixels holds the pointer up to one of them further out.
      for (const [inX, inY] of [
        [40, 9],
        [-0.9, -0.9],
        [90.9, 18.9],
      ] as const) {
        expect(step(inX, inY)).toBe(true);
        expect(view.scene(input(true)).band.pointedId).toBe('planet:sample-1');
      }
      expect(step(x, y)).toBe(true);
      expect(view.scene(input(true)).band.pointedId).toBeNull();
    }
    // On its line in the chart the pointer is not on the name.
    band.onPoint('planet:sample-1');
    expect(step(95)).toBe(false);
    band.onPoint(null);
    expect(whole).toBe(0);
    row.onClick?.({}, own);
    expect(pressed).toEqual(['planet:sample-1']);
    expect(whole).toBe(1);

    // Another selection draws other lines, at once and in place, and then in the same view.
    const inView = (place: { node: unknown }) =>
      (place.node as RecordedNode).childNodes.includes(live[0] as unknown as RecordedNode);
    expect(inView(frame('planet:sample-1').place)).toBe(false);
    expect(redrawn).toEqual([]);
    frame('planet:sample-1');
    expect(redrawn).toEqual(live);
    expect(inView(frame('planet:sample-1').place)).toBe(true);

    // The next visit starts without the line pointed at in the last one.
    view.begin();
    view.flush(owner);
    expect(inView(frame('planet:sample-1').place)).toBe(false);
    expect(made).toBe(1);
    view.close();
  });

  test('the chart is drawn again alone when it gets the keys, and when they go elsewhere', () => {
    const view = new SystemDayView({ unsaved: () => [], trails });
    const cx = makeFakeContext() as unknown as Context;
    let whole = 0;
    let drawn: RecordedNode | null = null;
    const drawings = new Set<{ draw(): void }>();
    const owner = {
      ...makeFakeContext(),
      ...context([]),
      notify: (target?: { draw(): void }) => {
        if (target === undefined) whole += 1;
        else drawings.add(target);
      },
      new(ViewClass: NestedViewClass, props: unknown) {
        const band = nestedView(ViewClass, props);
        const entity = { draw: () => (drawn = band.render() as RecordedNode), release: () => true };
        entity.draw();
        return entity;
      },
    } as unknown as Context;
    // As in the host: a view is drawn again only when something asks for it.
    const watch = (): number => {
      view.flush(owner);
      const asked = [...drawings];
      drawings.clear();
      for (const entity of asked) entity.draw();
      return asked.length;
    };
    const frame = () => {
      view.begin();
      const { band } = view.scene(input(true));
      const none = () => {};
      const size = { width: 1280, canvasHeight: 900 };
      view.placeBand({ t: uiTokens(), band, ...size, onSelect: none, onOpenData: none });
      return watch();
    };
    const plot = (): RecordedNode => {
      const found = drawn === null ? null : findById(drawn, 'system-band-chart-plotFrame');
      if (found === null) throw new Error('Expected a chart');
      return found;
    };
    // The frame around a part with the keys is a child of its own.
    const parts = (): number => plot().childNodes.length;
    for (let i = 0; i < 3; i += 1) frame();
    const rest = parts();
    whole = 0;

    plot().onClick?.({ click_count: 1 }, cx);
    expect(view.hasFocus()).toBe(true);
    expect(watch()).toBe(1);
    expect(parts()).toBe(rest + 1);

    // A press elsewhere takes the keys, and the band hears nothing of it.
    const elsewhere = cx.focus_handle();
    elsewhere.focus();
    expect(view.hasFocus()).toBe(false);
    expect(watch()).toBe(1);
    expect(parts()).toBe(rest);
    expect(watch()).toBe(0);
    expect(whole).toBe(0);

    // On another page nothing is asked for, wherever the keys are.
    plot().onClick?.({ click_count: 1 }, cx);
    watch();
    view.begin();
    elsewhere.focus();
    for (let i = 0; i < 3; i += 1) expect(watch()).toBe(0);
    expect(whole).toBe(0);
    elsewhere.release();
    view.close();
  });

  test('keys that leave a chart drawn in place ask for one render, and then for nothing', () => {
    const view = new SystemDayView({ unsaved: () => [], trails });
    const cx = makeFakeContext() as unknown as Context;
    let whole = 0;
    let alone = 0;
    const owner = {
      ...makeFakeContext(),
      ...context([]),
      notify: (target?: unknown) => {
        if (target === undefined) whole += 1;
        else alone += 1;
      },
      new: (ViewClass: NestedViewClass, props: unknown) => {
        const band = nestedView(ViewClass, props);
        return { draw: () => band.render(), release: () => true };
      },
    } as unknown as Context;
    // As in the host: a new view is drawn by the render that puts it on the screen.
    const cutRender = new CutRender();
    const frame = (): RecordedNode => {
      const { node } = cutRender.draw(() => {
        view.begin();
        const { band } = view.scene(input(true));
        const none = () => {};
        const size = { width: 1280, canvasHeight: 900 };
        return view.placeBand({
          t: uiTokens(),
          band,
          ...size,
          onSelect: none,
          onOpenData: none,
        });
      });
      const placed = node as unknown as RecordedNode;
      const [child] = placed.childNodes as { draw?: () => RecordedNode }[];
      return child?.draw?.() ?? placed;
    };
    const plot = (node: RecordedNode): RecordedNode => {
      const found = findById(node, 'system-band-chart-plotFrame');
      if (found === null) throw new Error('Expected a chart');
      return found;
    };
    const rest = plot(frame()).childNodes.length;
    plot(frame()).onClick?.({ click_count: 1 }, cx);
    expect(plot(frame()).childNodes.length).toBe(rest + 1);
    // The watch makes the view, and the screen still holds the band drawn in place.
    view.flush(owner);
    whole = 0;

    const elsewhere = cx.focus_handle();
    elsewhere.focus();
    view.flush(owner);
    expect(whole).toBe(1);
    expect(plot(frame()).childNodes.length).toBe(rest);
    alone = 0;
    for (let i = 0; i < 20; i += 1) view.flush(owner);
    expect({ whole, alone }).toEqual({ whole: 1, alone: 0 });
    elsewhere.release();
    view.close();
  });

  test('a line pressed before still takes a press after the band has changed', () => {
    const view = new SystemDayView({ unsaved: () => [], trails });
    const views: { render(): unknown; cx: Context }[] = [];
    const owner = {
      ...makeFakeContext(),
      ...context([]),
      // As in the host: what a view makes is released with it.
      new(ViewClass: NestedViewClass, props: unknown) {
        let released = false;
        const cx = {
          ...makeFakeContext(),
          focus_handle: () => ({
            focus() {
              if (released) throw new Error('this focus handle has been released');
            },
            is_focused: () => !released,
            release: () => true,
          }),
        } as unknown as Context;
        views.push({ render: () => nestedView(ViewClass, props).render(), cx });
        return { release: () => (released = true) };
      },
    } as unknown as Context;
    const pressed: string[] = [];
    const frame = (selectedId: string | null) => {
      view.begin();
      const { band } = view.scene({ ...input(true), selectedId });
      view.placeBand({
        t: uiTokens(),
        band,
        width: 1280,
        canvasHeight: 900,
        onSelect: (id) => pressed.push(id),
        onOpenData: () => {},
      });
      view.flush(owner);
    };
    const press = (planetId: string) => {
      const now = views.at(-1);
      const name = findById(
        now?.render() as RecordedNode,
        `system-band-chart-lineName-${planetId}`,
      );
      name?.onClick?.({ click_count: 1 }, now?.cx);
    };
    for (const selected of [null, null]) frame(selected);
    press('planet:sample-1');
    for (const selected of ['planet:sample-1', 'planet:sample-1']) frame(selected);
    press('planet:sample-1');
    view.begin();
    view.flush(owner);
    for (const selected of [null, null]) frame(selected);
    press('planet:sample-1');
    expect(pressed).toEqual(['planet:sample-1', 'planet:sample-1', 'planet:sample-1']);
    view.close();
  });

  test('a press in the band answers with the handlers of the newest render', () => {
    const view = new SystemDayView({ unsaved: () => [], trails });
    let made: { render(): unknown } | null = null;
    const owner = {
      ...context([]),
      new(ViewClass: NestedViewClass, props: unknown) {
        made = nestedView(ViewClass, props);
        return { release: () => true };
      },
    } as unknown as Context;
    const called: string[] = [];
    const frame = (render: string) => {
      view.begin();
      const { band } = view.scene(input(true, 'off'));
      const call = (what: string) => () => called.push(`${render} ${what}`);
      view.placeBand({
        t: uiTokens(),
        band: { ...band, onMeasure: call('measure'), onFold: call('fold') },
        width: 1280,
        canvasHeight: 900,
        onSelect: call('select'),
        onOpenData: call('data'),
      });
      view.flush(owner);
    };
    const press = (ids: readonly string[]) => {
      const drawn = (made as { render(): unknown } | null)?.render() as RecordedNode;
      frame('newest');
      for (const id of ids) findById(drawn, id)?.onClick?.({}, makeFakeContext());
    };
    frame('first');
    frame('second');
    press(['system-tab-turns', 'system-band-fold', 'system-rank-planet:sample-0']);
    expect(called).toEqual(['newest measure', 'newest fold', 'newest select']);
    view.scene(input(true, 'off')).band.onMeasure('tokens', owner);
    frame('third');
    frame('fourth');
    press(['system-band-data']);
    expect(called.at(-1)).toBe('newest data');
    view.close();
  });

  test('a moved reading is told once, then owes one full render', () => {
    const view = new SystemDayView({ unsaved: () => [], trails });
    view.begin();
    const { band } = view.scene(input(true));
    let asked = 0;
    const cx = { ...context([]), notify: () => (asked += 1) } as unknown as Context;
    view.flush(cx);
    expect(asked).toBe(0);
    band.onReading(NOW);
    expect(view.takeReadingMove()).toBe(true);
    view.flush(cx);
    expect(asked).toBe(1);
    expect(view.takeReadingMove()).toBe(false);
    view.flush(cx);
    expect(asked).toBe(1);
    view.close();
  });

  test('an unreadable session record is not called unreported', () => {
    const notes = (state: AgentTrailState) => {
      const view = new SystemDayView({
        unsaved: () => [],
        trails: { ...trails, agentTrail: () => state },
      });
      view.scene(input(false)).band.onMeasure('context', context([]));
      const found = view.scene(input(false)).band.notes;
      view.close();
      return found;
    };
    expect(notes({ kind: 'failed', last: null })).toEqual([
      'Session record could not be read (2): Sample 1, Sample 2',
    ]);
    expect(notes({ kind: 'waiting' })).toEqual(['Reading session record (2): Sample 1, Sample 2']);
    expect(notes({ kind: 'not-reported' }).join(' ')).toContain('Not reported by');
  });

  test('context is in tokens for all once one agent does not say how many fit', () => {
    const past = demoTrail('sample/p0', 1000, NOW);
    const known = { ...past, contextLimit: 1000 };
    const open = { ...past, contextLimit: null };
    const bodies = system.snapshot.bodies.map((body) => ({ ...body, contextCapacity: null }));
    const snapshot = { ...system.snapshot, usage: 'on' as const, bodies };
    const read = (second: AgentTrail) => {
      const view = new SystemDayView({
        unsaved: () => [],
        load: () => Promise.resolve([]),
        trails: {
          agentTrail: (address): AgentTrailState => ({
            kind: 'ready',
            trail: address === 'sample/p1' ? second : known,
            readAtMs: NOW,
          }),
          wantTrails: () => {},
        },
      });
      const props = { ...input(false), snapshot, index: indexSnapshot(snapshot) };
      view.scene(props).band.onMeasure('context', context([]));
      const { band } = view.scene(props);
      expect(view.scene(props).band.lines[0]?.points).toBe(band.lines[0]?.points ?? []);
      view.close();
      return band;
    };
    const percent = read({ ...known });
    expect(percent.contextInTokens).toBe(false);
    expect(percent.notes).toEqual([]);
    expect(percent.lines[0]?.points.every(({ y }) => y !== null && y <= 100)).toBe(true);
    const tokens = read(open);
    expect(tokens.contextInTokens).toBe(true);
    expect(tokens.lines).toHaveLength(2);
    expect(tokens.lines[0]?.points.some(({ y }) => y !== null && y > 100)).toBe(true);
    expect(tokens.notes.join(' ')).toContain('In tokens, because the context size is not known');
  });

  test('Demo has a day of its own, and session records off shows no lines', () => {
    const view = new SystemDayView({ unsaved: () => [], trails });
    view.begin();
    const { band } = view.scene(input(true));
    expect(band.lines).toHaveLength(2);
    band.onMeasure('tokens', context([]));
    expect(view.scene(input(true)).band.lines).toHaveLength(2);
    const off = view.scene(input(true, 'off')).band;
    expect(off.usageOff).toBe(true);
    expect(off.lines).toEqual([]);
    view.close();
  });
});
