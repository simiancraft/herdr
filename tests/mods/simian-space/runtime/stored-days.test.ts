import { expect, test } from 'bun:test';
import type { Context } from 'gpui-kit';
import type { HistoryIoDeps } from '../../../../src/mods/simian-space/io/history.ts';
import type { LiveInput } from '../../../../src/mods/simian-space/model/types.ts';
import { importMod, installKitStandin } from '../kit-standin.ts';
import { crowdedSystem } from '../views/universe/band/crowded.ts';

await installKitStandin();
const { HistoryRecorder } = await importMod<
  typeof import('../../../../src/mods/simian-space/runtime/history-recorder.ts')
>('runtime/history-recorder.ts');
const { SystemDayView } =
  await importMod<typeof import('../../../../src/mods/simian-space/runtime/system-day.ts')>(
    'runtime/system-day.ts',
  );
const { loadRecentHistory } =
  await importMod<typeof import('../../../../src/mods/simian-space/io/history.ts')>(
    'io/history.ts',
  );

const SECOND = 1000;
const TICK = 15 * SECOND;
const START = new Date(2026, 0, 15, 12).getTime();

type Recorder = InstanceType<typeof HistoryRecorder>;

/** A recorder over files in memory; `settle` waits for everything it began to write. */
function harness(): {
  readonly deps: HistoryIoDeps;
  readonly recorder: Recorder;
  readonly cx: Context;
  readonly settle: () => Promise<void>;
} {
  const files = new Map<string, string>();
  const deps: HistoryIoDeps = {
    appHome: () => '/home',
    checking: () => false,
    mkdir: () => Promise.resolve(undefined),
    readdir: () => Promise.resolve([]),
    readTextFile: (path) => Promise.resolve(files.get(path) ?? null),
    writeTextFile: (path, text) => {
      files.set(path, text);
      return Promise.resolve(null);
    },
  };
  const tasks: Promise<unknown>[] = [];
  const cx = {
    notify: () => {},
    spawn: (run: (later: unknown) => Promise<void>) => {
      tasks.push(run(cx));
    },
  };
  const recorder = new HistoryRecorder({ ioDeps: deps, isChecking: () => false });
  const settle = async (): Promise<void> => {
    while (tasks.length > 0) await tasks.shift();
  };
  return { deps, recorder, cx: cx as unknown as Context, settle };
}

function working(address: string, createdMs: number): LiveInput {
  return {
    machines: [{ name: null, layout: 'ready' }],
    spaces: [],
    panes: [],
    agents: [],
    terminals: [
      {
        address,
        state: 'live',
        name: null,
        template: null,
        title: null,
        parent: null,
        cwd: null,
        foregroundCwd: null,
        status: 'working',
        app: null,
        statusMessage: null,
        blockedKind: null,
        statusMs: createdMs,
        turn: 1,
        createdMs,
        programName: null,
        spaceLabel: null,
        argv: [],
        foregroundArgv: [],
      },
    ],
  };
}

/**
 * How much of the recorded time the chart of a system lacks at its worst, in seconds. The saving,
 * the opening of the page, and the minute of the chart each keep their own time.
 */
async function worstShortfall(): Promise<number> {
  let worst = 0;
  for (let past = 0; past < 60; past += 5) {
    for (let opened = 0; opened < 60; opened += TICK / SECOND) {
      const start = START + past * SECOND;
      const { deps, recorder, cx, settle } = harness();
      const system = crowdedSystem(start, 1, 0);
      const view = new SystemDayView({
        unsaved: () => recorder.unsavedRecords(),
        load: (now) => loadRecentHistory(now, 2, deps),
        trails: { agentTrail: () => ({ kind: 'waiting' }), wantTrails: () => {} },
      });
      for (let now = start; now <= start + 300 * SECOND; now += TICK) {
        recorder.tick(working('t1', START - 60 * SECOND), [], now, cx);
        await settle();
        if (now < start + opened * SECOND) continue;
        const scene = () => {
          view.begin();
          return view.scene({
            snapshot: system.snapshot,
            index: system.index,
            systemId: system.systemId,
            selectedId: null,
            demo: false,
            nowMs: now,
            canvasHeight: 900,
            provider: () => '',
            reducedMotion: false,
          });
        };
        scene();
        view.flush(cx);
        const { day, loaded } = scene().band;
        await settle();
        if (!loaded) continue;
        const shown = day.hours.reduce((sum, hour) => sum + hour.observedMs, 0);
        worst = Math.max(worst, (day.toMs - start - shown) / SECOND);
      }
      view.close();
    }
  }
  return worst;
}

test('the chart of a system shows all the time that is recorded, saved or not', async () => {
  expect(await worstShortfall()).toBe(0);
});
