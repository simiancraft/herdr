/**
 * Pure entry point for Activity: what happened over the chosen range, and what happened while
 * you were away. Reads no clock and no file; every input is passed in.
 * Imports ONLY from `model/`.
 */

import { buildRecordTimelines } from '../history/aggregate.ts';
import { buildAgentLanes } from './agent-lanes.ts';
import { collectAgentSources } from './agent-sources.ts';
import { buildActivityAxis } from './axis.ts';
import { coverageOf, coveredMs } from './coverage.ts';
import { buildEntries } from './entries.ts';
import { buildFactoryLane, collectFactorySources } from './factory-lanes.ts';
import { activityPeriod, buildTiles } from './tiles.ts';
import type { ActivityInput, ActivityView } from './types.ts';

/**
 * Builds the axis, lanes, tiles, and entries in one pass over the days. Linear in the number of
 * changes, turns, spans, and moments, apart from sorting the turns read afterwards and the
 * entries.
 */
export function buildActivity(input: ActivityInput): ActivityView {
  const { nowMs } = input;
  const axis = buildActivityAxis(input.range, nowMs, input.lastVisitMs);
  const timelines = buildRecordTimelines(input.days, nowMs);
  const agents = collectAgentSources(timelines, input.days, input.agents, nowMs);
  const factories = collectFactorySources(input.factories);
  const period = activityPeriod(axis, input.lastVisitMs, nowMs);
  const entriesFromMs = Math.min(axis.fromMs, period.fromMs);
  return {
    axis,
    coverage: coverageOf(coveredMs(timelines.spans, axis.fromMs, axis.toMs), nowMs - axis.fromMs),
    agentLanes: buildAgentLanes(agents, timelines.spans, axis.fromMs, axis.toMs),
    factoryLanes: factories.map((factory) => buildFactoryLane(factory, axis.fromMs, axis.toMs)),
    tiles: buildTiles(agents, timelines.spans, factories, period, nowMs),
    entries: buildEntries(agents, factories, entriesFromMs, nowMs, nowMs),
  };
}
