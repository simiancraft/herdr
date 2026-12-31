import { describe, expect, test } from 'bun:test';
import type { Context } from 'gpui-kit';
import { demoTrail } from '../../../../src/mods/simian-space/model/demo/system-day.ts';
import { indexSnapshot } from '../../../../src/mods/simian-space/model/select/snapshot-index.ts';
import type {
  AgentTrail,
  AgentTrailState,
} from '../../../../src/mods/simian-space/model/session/trail.ts';
import { importMod, installKitStandin, scrollMock } from '../kit-standin.ts';
import { until } from '../settle.ts';
import { crowdedSystem } from '../views/universe/band/crowded.ts';

await installKitStandin();
const { SystemDayView } =
  await importMod<typeof import('../../../../src/mods/simian-space/runtime/system-day.ts')>(
    'runtime/system-day.ts',
  );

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
    view.init();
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

  test('reads the record once between flushes and keeps the series for the minute', async () => {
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
    view.init();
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

  test('computes the next minute between renders, not inside one', () => {
    const view = new SystemDayView({ unsaved: () => [], trails });
    view.init();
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
    view.init();
    const first = view.scene(input(true)).band.context.tokens;
    expect(view.scene(input(true)).band.context.tokens).toBe(first);
    view.close();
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
    view.init();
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
    view.reveal('planet:sample-1');
    expect(scrollMock.inspectorScrollToCalls.at(-1)).toBe(2);
    const requests = scrollMock.inspectorScrollToCalls.length;
    view.begin();
    view.flush(cx);
    view.flush(cx);
    const back = ['Sample 2 blocked', 'Sample 1 working', 'Sample 3 working'];
    expect(order(changed)).toEqual(back);
    expect(order(changed)).toEqual(back);
    // The visit begins where the waiting ones stand, and asks for it once.
    expect(scrollMock.inspectorScrollToCalls.slice(requests)).toEqual([0]);
    expect(order(['error', 'working', 'working'])[0]).toBe('Sample 2 working');
    view.leave();
    expect(order(['error', 'working', 'working'])[0]).toBe('Sample 1 error');
    view.close();
  });

  test('a visit begins at the planet one came from, else at the selected one', () => {
    const many = crowdedSystem(NOW, 12, 12);
    const view = new SystemDayView({ unsaved: () => [], trails });
    view.init();
    const cx = context([]);
    const target = (selectedId: string | null) => {
      view.begin();
      const found = view.scene({ ...input(true), ...many, selectedId });
      view.flush(cx);
      const again = view.scene({ ...input(true), ...many, selectedId });
      expect(again.rowTarget).toBeNull();
      view.begin();
      view.flush(cx);
      return found.rowTarget === null ? null : found.planets[found.rowTarget]?.id;
    };
    // The waiting one stands first.
    expect(target(null)).toBe('planet:sample-11');
    expect(target('planet:sample-9')).toBe('planet:sample-9');
    expect(target('moon:sample-7')).toBe('planet:sample-7');
    view.comeFrom('planet:sample-8');
    expect(target('planet:sample-9')).toBe('planet:sample-8');
    // It counts for one return only.
    expect(target(null)).toBe('planet:sample-11');
    view.close();
  });

  test('a moved reading is told once, then owes one full render', () => {
    const view = new SystemDayView({ unsaved: () => [], trails });
    view.init();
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
      view.init();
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
      view.init();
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
    view.init();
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
