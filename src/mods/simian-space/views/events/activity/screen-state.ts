/**
 * What the user chose on the Events screen, kept while the window lives: Latest or Activity,
 * the range, the open lanes, and the evidence that is shown. It also keeps what is derived from
 * the current view, so an unchanged view draws from the same arrays and the chart's paths stay.
 */

import type { Context } from 'gpui-kit';
import type { KitRenderContext } from '../../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import type { RetainedPictures } from '../../../../../lib/simian-herdr-ui/adapter/retained-pictures.ts';
import {
  type LaneChartAxis,
  type LaneChartLane,
  type LaneTrackOptions,
  prepareLane,
} from '../../../../../lib/simian-herdr-ui/components/lane-chart/lane-chart.ts';
import { isWaitingNow } from '../../../model/activity/agent-lanes.ts';
import {
  type ActivityEvidence,
  findEvidence,
  isSameEvidence,
  shownEntries,
} from '../../../model/activity/evidence.ts';
import type {
  ActivityRange,
  ActivityView,
  AgentLane,
  FactoryLane,
} from '../../../model/activity/types.ts';
import type { Steps } from '../../../model/steps.ts';
import { agentChartLane, chartAxis, factoryChartLane } from './lanes.ts';
import {
  type ActivityNotice,
  type EntryList,
  entryList,
  OPEN_LANES,
  type PageRow,
  pageRows,
} from './rows.ts';

/** Ends the showing of chosen evidence; it stands beside the entries. */
export const CLEAR_BUTTON_ID = 'activity-clear';

export type EventsScreen = 'latest' | 'activity';

type ChartSize = Omit<LaneTrackOptions, 'axis' | 'highlighted'>;

/** How the lane chart is drawn now, to prepare its next drawing for. */
export interface ChartFrame {
  readonly kit: KitRenderContext;
  readonly pictures: RetainedPictures | undefined;
  readonly size: ChartSize;
  /** The size it takes when the panel beside it opens or closes. */
  readonly otherSize: ChartSize | null;
}

interface Chart {
  readonly view: ActivityView;
  readonly axis: LaneChartAxis;
  readonly agents: ReadonlyMap<string, AgentLane>;
  readonly factories: ReadonlyMap<string, FactoryLane>;
}

/** What the chosen evidence comes to in one view. */
interface Found {
  readonly evidence: ActivityEvidence | null;
  readonly highlighted: ReadonlySet<string> | null;
  /** Marks of the evidence that are older than the time the lanes show. */
  readonly beforeRange: number;
  /** Lanes with something of the evidence on them. */
  readonly litLanes: ReadonlySet<AgentLane>;
  readonly entries: EntryList;
}

/** What a press can change about the lanes and entries of a view. */
interface Choice {
  readonly evidence: ActivityEvidence | null;
  readonly isExpanded: boolean;
}

interface Drawn {
  readonly view: ActivityView;
  readonly choice: Choice;
}

interface Shown {
  readonly laneIds: readonly string[];
  readonly rows: readonly PageRow[];
}

export type ActivityContent = Chart & Found & Shown;

export class EventsScreenState {
  screen: EventsScreen = 'latest';
  range: ActivityRange = '24h';
  isExpanded = false;
  evidence: ActivityEvidence | null = null;
  /** Set until the entries of newly chosen evidence are brought into view. */
  private isRevealing = false;
  chartFrame: ChartFrame | null = null;
  private readonly charts = new WeakMap<ActivityView, Chart>();
  private readonly found = new WeakMap<ActivityView, Map<ActivityEvidence | null, Found>>();
  private readonly chartLanes = new WeakMap<AgentLane | FactoryLane, LaneChartLane>();
  private shown: { readonly key: readonly unknown[]; readonly value: Shown } | null = null;
  private drawn: Drawn | null = null;
  /** What is still drawn while the work of a newer choice is being done. */
  private held: Drawn | null = null;

  /** Shows what a number was counted from; the same evidence again takes it away. */
  toggleEvidence(evidence: ActivityEvidence): void {
    this.evidence = isSameEvidence(this.evidence, evidence) ? null : evidence;
    this.isRevealing = this.evidence !== null;
  }

  /** True when there was evidence to take away. */
  clearEvidence(): boolean {
    const had = this.evidence !== null;
    this.evidence = null;
    this.isRevealing = false;
    return had;
  }

  /**
   * Keeps drawing what was last drawn when the user chose something else since. Returns the
   * work to do for the new choice, or null when there is none; `release` then shows it.
   */
  hold(cx: Context): Steps<void> | null {
    const { drawn } = this;
    if (drawn === null || this.isChosen(drawn.choice)) return null;
    this.held = drawn;
    return this.prepareNow(drawn.view, cx);
  }

  /** Work for later: the drawn view as it will be when the panel beside it opens or closes. */
  *prepareOtherSize(cx: Context): Steps<void> {
    const size = this.chartFrame?.otherSize ?? null;
    if (this.drawn === null || size === null) return;
    yield* this.prepareLanes(this.drawn.view, this.choice(), size, cx);
  }

  release(): void {
    this.held = null;
  }

  /** The view that is to be drawn: the newest one, or the one that is held. */
  viewToDraw(newest: ActivityView): ActivityView {
    return this.held?.view ?? newest;
  }

  content(view: ActivityView, notices: readonly ActivityNotice[]): ActivityContent {
    const choice = this.held?.choice ?? this.choice();
    this.drawn = { view, choice };
    const found = this.find(view, choice.evidence);
    const noticeKey = notices.map((notice) => JSON.stringify(notice)).join();
    const key = [found, choice.isExpanded, noticeKey];
    if (this.shown === null || !this.shown.key.every((part, index) => part === key[index])) {
      this.shown = { key, value: arrange(view, found, choice, notices) };
    }
    return { ...this.chartOf(view), ...found, ...this.shown.value };
  }

  /** True once after evidence was chosen, when its entries are drawn. */
  takeReveal(): boolean {
    if (!this.isRevealing || this.held !== null) return false;
    this.isRevealing = false;
    return true;
  }

  /**
   * Does the work of a view before its first drawing, one lane at a time; whoever runs it may
   * wait between any two. `cx` comes from a task or an event.
   */
  *prepare(view: ActivityView, cx: Context): Steps<void> {
    const size = this.chartFrame?.otherSize ?? null;
    if (size !== null) yield* this.prepareLanes(view, this.choice(), size, cx);
    yield* this.prepareNow(view, cx);
  }

  /** The chart's lane for `lane` of `view`; the same one as long as the view is the same. */
  chartLane(lane: AgentLane | FactoryLane, view: ActivityView): LaneChartLane {
    const kept = this.chartLanes.get(lane);
    if (kept !== undefined) return kept;
    const made = 'factoryId' in lane ? factoryChartLane(lane, view) : agentChartLane(lane);
    this.chartLanes.set(lane, made);
    return made;
  }

  private choice(): Choice {
    return { evidence: this.evidence, isExpanded: this.isExpanded };
  }

  private isChosen({ evidence, isExpanded }: Choice): boolean {
    return evidence === this.evidence && isExpanded === this.isExpanded;
  }

  private *prepareNow(view: ActivityView, cx: Context): Steps<void> {
    let choice: Choice;
    do {
      choice = this.choice();
      yield* this.prepareLanes(view, choice, this.chartFrame?.size ?? null, cx);
      // The user may have chosen something else in one of the pauses.
    } while (!this.isChosen(choice));
  }

  // Folded lanes are left alone: every object made here is one more for the runtime to look
  // through each time it collects garbage, and that stops the window.
  private *prepareLanes(
    view: ActivityView,
    choice: Choice,
    size: ChartSize | null,
    cx: Context,
  ): Steps<void> {
    const { highlighted, litLanes } = this.find(view, choice.evidence);
    const { axis } = this.chartOf(view);
    yield;
    const { chartFrame } = this;
    const batch = chartFrame?.pictures?.batch(cx);
    const agentLanes = openLanes(view, litLanes, choice.isExpanded);
    for (const lane of [...agentLanes, ...view.factoryLanes]) {
      const chartLane = this.chartLane(lane, view);
      if (chartFrame !== null && size !== null) {
        prepareLane(chartFrame.kit, chartLane, { ...size, axis, highlighted }, batch);
      }
      yield;
    }
  }

  private chartOf(view: ActivityView): Chart {
    const chart = this.charts.get(view) ?? buildChart(view);
    this.charts.set(view, chart);
    return chart;
  }

  private find(view: ActivityView, evidence: ActivityEvidence | null): Found {
    const kept = this.found.get(view) ?? new Map<ActivityEvidence | null, Found>();
    this.found.set(view, kept);
    const old = kept.get(evidence);
    if (old !== undefined) return old;
    const marks = evidence === null ? null : findEvidence(view, evidence);
    const highlighted = marks?.keys ?? null;
    const found = {
      evidence,
      highlighted,
      beforeRange: marks?.beforeRange ?? 0,
      litLanes: new Set(view.agentLanes.filter((lane) => holdsAny(lane, highlighted))),
      entries: entryList(shownEntries(view, evidence, highlighted), view.axis.toMs),
    };
    kept.set(evidence, found);
    return found;
  }
}

function buildChart(view: ActivityView): Chart {
  return {
    view,
    axis: chartAxis(view),
    agents: new Map(view.agentLanes.map((lane) => [lane.key, lane])),
    factories: new Map(view.factoryLanes.map((lane) => [lane.key, lane])),
  };
}

function holdsAny(lane: AgentLane, keys: ReadonlySet<string> | null): boolean {
  if (keys === null) return false;
  return keys.has(lane.key) || lane.moments.some((moment) => keys.has(moment.key));
}

// An agent that waits is never folded away. Evidence on a folded lane opens that lane, or its
// marks would be nowhere to be seen.
function openLanes(
  view: ActivityView,
  litLanes: ReadonlySet<AgentLane>,
  isExpanded: boolean,
): readonly AgentLane[] {
  return view.agentLanes.filter(
    (lane, index) => isExpanded || index < OPEN_LANES || isWaitingNow(lane) || litLanes.has(lane),
  );
}

function arrange(
  view: ActivityView,
  { litLanes, entries }: Found,
  { isExpanded }: Choice,
  notices: readonly ActivityNotice[],
): Shown {
  const folded = openLanes(view, litLanes, false);
  const agentLanes = isExpanded ? view.agentLanes : folded;
  const open = new Set(agentLanes);
  return {
    laneIds: [...agentLanes, ...view.factoryLanes].map((lane) => lane.key),
    rows: pageRows({
      notices,
      agentLanes,
      hiddenLanes: view.agentLanes.filter((lane) => !open.has(lane)),
      canFold: folded.length < agentLanes.length,
      factoryLanes: view.factoryLanes,
      hasEntries: entries.rowCount > 0,
    }),
  };
}
