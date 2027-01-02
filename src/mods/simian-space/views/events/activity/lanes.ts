/** Turns the activity of agents and factories into lanes of the kit's lane chart. */

import type {
  LaneMoment,
  LaneReading,
  LaneStretch,
  LaneStretchTone,
} from '../../../../../lib/simian-herdr-ui/behaviors/lane-geometry.ts';
import type {
  LaneChartAxis,
  LaneChartLane,
} from '../../../../../lib/simian-herdr-ui/components/lane-chart/lane-chart.ts';
import type {
  ActivityView,
  AgentLane,
  AgentStretch,
  FactoryLane,
} from '../../../model/activity/types.ts';
import {
  formatAgentTail,
  formatFactoryGap,
  formatFactoryTail,
  formatMarks,
  formatRepositoryMoment,
  formatStretchReading,
  formatStretchState,
  formatTurnMoment,
} from '../../../model/format/activity.ts';

const FACTORY_LANE_PREFIX = 'factory:';

export function chartAxis(view: ActivityView): LaneChartAxis {
  const { fromMs, toMs, ticks, midnights, lastVisit } = view.axis;
  const days = new Map(midnights.map((midnight) => [midnight.atMs, midnight.label]));
  return {
    fromMs,
    toMs,
    ticks: ticks.map((tick) => ({ atMs: tick.atMs, label: days.get(tick.atMs) ?? tick.label })),
    midnights: midnights.map((midnight) => midnight.atMs),
    lastVisitMs: lastVisit.kind === 'in-range' ? lastVisit.atMs : null,
  };
}

export function agentChartLane(lane: AgentLane): LaneChartLane {
  const { value, detail } = formatAgentTail(lane);
  return {
    id: lane.key,
    label: `${lane.label}, ${value}, ${detail}`,
    stretches: lane.stretches.map(agentStretch),
    moments: lane.moments.map((moment) => ({
      id: moment.key,
      shape: moment.source === 'observed' ? 'dot' : 'ring',
      atMs: moment.atMs,
      label: formatTurnMoment(moment.source),
    })),
    attention: lane.now.present && lane.now.waiting !== null,
  };
}

export function factoryChartLane(lane: FactoryLane, view: ActivityView): LaneChartLane {
  const { fromMs, toMs } = view.axis;
  const { value, detail } = formatFactoryTail(lane, view.axis);
  const shared = { id: lane.key, label: `${lane.name}, ${value}, ${detail}` };
  const { times } = lane;
  if (!times.known) {
    const label = formatFactoryGap(times.reason);
    return { ...shared, stretches: [unknownStretch(label, fromMs, toMs)], moments: [] };
  }
  const stretches: LaneStretch[] = [];
  const oldestMs = times.moments[0]?.atMs ?? times.readAtMs;
  if (times.atLeast && oldestMs > fromMs) {
    stretches.push(unknownStretch(formatFactoryGap('left-out'), fromMs, oldestMs));
  }
  const readMs = Math.max(fromMs, times.readAtMs);
  if (readMs < toMs) {
    stretches.push(unknownStretch(formatFactoryGap('after-read'), readMs, toMs));
  }
  return {
    ...shared,
    stretches,
    moments: times.moments.map(
      (moment): LaneMoment => ({
        id: moment.key,
        atMs: moment.atMs,
        label: formatRepositoryMoment(moment),
        ...(moment.kind === 'merged-pull-request'
          ? { shape: 'diamond' }
          : { shape: 'dot', tone: 'neutral' }),
      }),
    ),
  };
}

/** Says what lies under the pointer; `laneId` tells turns from merges. */
export function formatLaneReading(reading: LaneReading, nowMs: number): string {
  if (reading.kind === 'stretch') return formatStretchReading(reading.stretch, nowMs);
  const { moments } = reading.mark;
  const isTurns = moments[0]?.id.startsWith(FACTORY_LANE_PREFIX) !== true;
  return formatMarks(moments, isTurns ? 'turns finished' : 'merged or closed', nowMs);
}

interface StretchLook {
  readonly tone: LaneStretchTone;
  readonly label: string;
}

/** One look per state, since a lane of two weeks has a thousand stretches. */
const looks = new Map<string, StretchLook>();

function agentStretch(stretch: AgentStretch): LaneStretch {
  const key = stretch.state === 'unobserved' ? stretch.reason : stretch.status;
  let look = looks.get(key);
  if (look === undefined) {
    look = { tone: stretchTone(stretch), label: formatStretchState(stretch) };
    looks.set(key, look);
  }
  const { fromMs, toMs } = stretch;
  return { id: fromMs, tone: look.tone, label: look.label, fromMs, toMs };
}

function stretchTone(stretch: AgentStretch): LaneStretchTone {
  switch (stretch.state) {
    case 'working':
      return 'solid';
    case 'waiting':
      return 'alert';
    case 'idle':
      return 'thin';
    case 'unobserved':
      return stretch.reason === 'gone' || stretch.reason === 'not-seen' ? 'absent' : 'hatched';
  }
}

function unknownStretch(label: string, fromMs: number, toMs: number): LaneStretch {
  return { id: fromMs, tone: 'hatched', label, fromMs, toMs };
}
