/**
 * Pure entry point for Activity: what happened over the chosen range, and what happened while
 * you were away. Reads no clock and no file; every input is passed in.
 * Imports ONLY from `model/`.
 */

import { recordTimelineSteps } from '../history/aggregate.ts';
import { runSteps, type Steps } from '../steps.ts';
import { agentLaneSteps } from './agent-lanes.ts';
import { agentSourceSteps } from './agent-sources.ts';
import { buildActivityAxis } from './axis.ts';
import { coverageOf, coveredMs } from './coverage.ts';
import { entrySteps } from './entries.ts';
import { buildFactoryLane, collectFactorySources } from './factory-lanes.ts';
import { activityPeriod, buildTiles } from './tiles.ts';
import type { ActivityInput, ActivityView } from './types.ts';

/**
 * Builds the axis, lanes, tiles, and entries in one pass over the days. Linear in the number of
 * changes, turns, spans, and moments, apart from sorting the turns read afterwards and the
 * entries of each hour.
 */
export function buildActivity(input: ActivityInput): ActivityView {
  return runSteps(activitySteps(input));
}

/** `buildActivity` in small pieces: it pauses after each day, agent, and hour of entries. */
export function* activitySteps(input: ActivityInput): Steps<ActivityView> {
  const { nowMs } = input;
  const axis = buildActivityAxis(input.range, nowMs, input.lastVisitMs);
  const timelines = yield* recordTimelineSteps(input.days, nowMs);
  const { spans } = timelines;
  const agents = yield* agentSourceSteps(timelines, input.days, input.agents, nowMs);
  const factories = collectFactorySources(input.factories);
  const factoryLanes = factories.map((factory) =>
    buildFactoryLane(factory, axis.fromMs, axis.toMs),
  );
  yield;
  const agentLanes = yield* agentLaneSteps(agents, spans, axis.fromMs, axis.toMs);
  const period = activityPeriod(axis, input.lastVisitMs, nowMs);
  const tiles = buildTiles(agents, spans, factories, period, nowMs);
  yield;
  const entriesFromMs = Math.min(axis.fromMs, period.fromMs);
  const entries = yield* entrySteps(agents, factories, entriesFromMs, nowMs, nowMs);
  return {
    axis,
    coverage: coverageOf(coveredMs(spans, axis.fromMs, axis.toMs), nowMs - axis.fromMs),
    agentLanes,
    factoryLanes,
    tiles,
    entries,
  };
}
