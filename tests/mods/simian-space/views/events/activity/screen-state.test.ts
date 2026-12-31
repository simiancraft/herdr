import { describe, expect, test } from 'bun:test';
import type { Context } from 'gpui-kit';
import { buildActivity } from '../../../../../../src/mods/simian-space/model/activity/build.ts';
import type { ActivityView } from '../../../../../../src/mods/simian-space/model/activity/types.ts';
import { runSteps } from '../../../../../../src/mods/simian-space/model/steps.ts';
import type { ChartFrame } from '../../../../../../src/mods/simian-space/views/events/activity/screen-state.ts';
import { importMod, installKitStandin, makeFakeContext } from '../../../kit-standin.ts';
import { crowdInput } from '../../../model/activity/crowd.ts';
import { HOUR, localMs } from '../../../model/activity/fixtures.ts';

await installKitStandin();
const { EventsScreenState } = await importMod<
  typeof import('../../../../../../src/mods/simian-space/views/events/activity/screen-state.ts')
>('views/events/activity/screen-state.ts');
const { OPEN_LANES } = await importMod<
  typeof import('../../../../../../src/mods/simian-space/views/events/activity/rows.ts')
>('views/events/activity/rows.ts');

const now = localMs(2026, 6, 16, 19);
const cx = makeFakeContext() as unknown as Context;
const crowd = crowdInput(now, 12);
const build = (): ActivityView =>
  buildActivity({ ...crowd, nowMs: now, range: '24h', lastVisitMs: now - 9 * HOUR });
const view = build();
const folded = view.agentLanes.at(-1);
if (folded === undefined) throw new Error('twelve agents have lanes');

const openLanes = (state: InstanceType<typeof EventsScreenState>, shown = view) =>
  state.content(shown, []).rows.flatMap((row) => (row.kind === 'agent-lane' ? [row.lane.key] : []));

const moreRow = (state: InstanceType<typeof EventsScreenState>, shown: ActivityView) =>
  state.content(shown, []).rows.find((row) => row.kind === 'more');

describe('views/events/activity/screen-state', () => {
  test('opens with Latest, 24 hours, and six lanes', () => {
    const state = new EventsScreenState();
    expect([state.screen, state.range]).toEqual(['latest', '24h']);
    expect(openLanes(state)).toEqual(view.agentLanes.slice(0, OPEN_LANES).map((lane) => lane.key));
    state.isExpanded = true;
    expect(openLanes(state)).toHaveLength(12);
  });

  test('evidence on a folded lane opens that lane too', () => {
    const state = new EventsScreenState();
    state.toggleEvidence({ kind: 'lane', laneKey: folded.key });
    const open = openLanes(state);
    expect(open).toHaveLength(OPEN_LANES + 1);
    expect(open.at(-1)).toBe(folded.key);
    const { highlighted, entries } = state.content(view, []);
    expect(highlighted?.has(folded.key)).toBe(true);
    expect(entries.entries.every((entry) => 'laneKey' in entry)).toBe(true);
  });

  test('every agent that waits is open, also when there are more than six', () => {
    const waiting = view.agentLanes.map((lane, index) =>
      index < 8 && lane.now.present
        ? { ...lane, now: { ...lane.now, status: 'blocked' as const } }
        : lane,
    );
    const state = new EventsScreenState();
    const shown = { ...view, agentLanes: waiting };
    expect(openLanes(state, shown)).toEqual(waiting.slice(0, 8).map((lane) => lane.key));
    expect(moreRow(state, shown)).toEqual({ kind: 'more', hidden: 4, hiddenPresent: 4 });
    state.isExpanded = true;
    expect(moreRow(state, shown)).toEqual({ kind: 'more', hidden: 0, hiddenPresent: 0 });
    // Nothing could be folded away, so nothing offers it.
    expect(moreRow(state, { ...view, agentLanes: waiting.slice(0, 8) })).toBeUndefined();
  });

  test('only lanes that are really hidden are counted, and those still there among them', () => {
    const lanes = view.agentLanes.map((lane, index) =>
      index < 9 ? lane : { ...lane, now: { present: false } as const },
    );
    const shown = { ...view, agentLanes: lanes };
    const state = new EventsScreenState();
    expect(moreRow(state, shown)).toEqual({ kind: 'more', hidden: 6, hiddenPresent: 3 });
    const choose = (index: number) =>
      state.toggleEvidence({ kind: 'lane', laneKey: lanes[index]?.key ?? 'none' });
    choose(7);
    expect(moreRow(state, shown)).toEqual({ kind: 'more', hidden: 5, hiddenPresent: 2 });
    choose(11);
    expect(moreRow(state, shown)).toEqual({ kind: 'more', hidden: 5, hiddenPresent: 3 });
  });

  test('the same evidence again takes it away, and other evidence replaces it', () => {
    const state = new EventsScreenState();
    state.toggleEvidence({ kind: 'merged' });
    state.toggleEvidence({ kind: 'closed' });
    expect(state.evidence).toEqual({ kind: 'closed' });
    state.toggleEvidence({ kind: 'closed' });
    expect(state.evidence).toBeNull();
    expect(state.clearEvidence()).toBe(false);
  });

  test('an unchanged view draws from the same arrays', () => {
    const state = new EventsScreenState();
    const first = state.content(view, []);
    const second = state.content(view, []);
    expect(second.rows).toBe(first.rows);
    expect(second.laneIds).toBe(first.laneIds);
    expect(second.axis).toBe(first.axis);
    expect(state.content(view, [{ kind: 'records-off' }]).rows).not.toBe(first.rows);
  });

  test('the old choice stays drawn until the new one is prepared, and is revealed then', () => {
    const state = new EventsScreenState();
    state.content(view, []);
    expect(state.hold(cx)).toBeNull();
    state.toggleEvidence({ kind: 'finished-turns' });
    const steps = state.hold(cx);
    if (steps === null) throw new Error('a new choice has work to do');
    const newer = build();
    expect(state.viewToDraw(newer)).toBe(view);
    expect(state.content(view, []).evidence).toBeNull();
    expect(state.takeReveal()).toBe(false);
    runSteps(steps);
    state.release();
    expect(state.viewToDraw(newer)).toBe(newer);
    expect(state.content(newer, []).evidence).toEqual({ kind: 'finished-turns' });
    expect([state.takeReveal(), state.takeReveal()]).toEqual([true, false]);
  });

  test('a choice made in a pause is prepared as well', () => {
    const state = new EventsScreenState();
    state.content(view, []);
    state.toggleEvidence({ kind: 'merged' });
    const steps = state.hold(cx);
    if (steps === null) throw new Error('a new choice has work to do');
    steps.next();
    state.isExpanded = true;
    let pauses = 0;
    while (!steps.next().done) pauses += 1;
    // Both times every open lane is worked on: first with six open lanes, then with all twelve.
    expect(pauses).toBeGreaterThan(OPEN_LANES + 12);
  });

  test('lanes are prepared for the width beside an open panel as well', () => {
    const state = new EventsScreenState();
    const widths: number[] = [];
    const size = (width: number) => ({
      id: 'lanes',
      headWidth: 100,
      tailWidth: 0,
      laneHeight: 48,
      get width() {
        widths.push(width);
        return width;
      },
    });
    const kit: ChartFrame['kit'] = {};
    const chartFrame = { kit, pictures: undefined, size: size(900), otherSize: size(560) };
    state.chartFrame = chartFrame;
    runSteps(state.prepare(view, cx));
    // The width in use comes last, so it is the one that is kept when room is short.
    expect(widths.indexOf(560)).toBeLessThan(widths.indexOf(900));
    expect(new Set(widths)).toEqual(new Set([560, 900]));
    state.content(view, []);
    state.chartFrame = { ...chartFrame, otherSize: null };
    widths.length = 0;
    runSteps(state.prepareOtherSize(cx));
    expect(widths).toEqual([]);
  });
});
