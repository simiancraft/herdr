import type { AgentPlace, EndedAgent } from '../../model/agent-places.ts';
import { type AgentIdentity, agentIdentity } from '../../model/body/agent-worlds.ts';
import { demoFlow } from '../../model/flow/demo.ts';
import {
  type FlowRange,
  type FlowSummary,
  flowSummary,
  STEP_MS,
} from '../../model/flow/summary.ts';
import {
  type AgentControl,
  type AgentLayout as Layout,
  type AgentOrder as Order,
  orderKeys,
} from '../../model/focus/roster-controls.ts';
import { bodyWords } from '../../model/format/agent.ts';
import { formatClock } from '../../model/format/time.ts';
import { contextShare, totalRate } from '../../model/format/usage.ts';
import { type HeldOrder, keepPlaces, outOfDate } from '../../model/held-order.ts';
import { type Need, needsOf, nextNeed } from '../../model/next-need.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type { AgentStatus, Body } from '../../model/types.ts';

const statusRank: Record<AgentStatus, number> = {
  blocked: 0,
  error: 1,
  working: 2,
  done: 3,
  idle: 4,
  unknown: 5,
};

/**
 * The tiles, the carousel, the list, and the focus controller all see the same projection.
 * Equal keys retain the original priority order. Unknown values stay at the end.
 *
 * The order holds while someone looks: only `orderAnew` and `leave` end it, so a new state or a
 * new number never moves an agent.
 */
export class AgentRosterView {
  layout: Layout = 'combined';
  order: Order = 'priority';
  descending = false;
  range: FlowRange = '30m';
  private shownRange: FlowRange | null = null;
  showHistory = true;
  pendingOrder = false;
  /** Counts explicit sorts and data changes, so the tiles know when to start at the top. */
  revision = 0;
  /** Counts looks away and changes of the layout, so an area knows its offset may mean nothing. */
  visit = 0;
  /** The held order is no longer what sorting now would give. Stays so until the next order. */
  outdated = false;
  /** The state of the first agent when the order was set, which names its direction. */
  firstStatus: AgentStatus | undefined;
  private held: HeldOrder | null = null;
  private readonly lastKnown = new Map<string, EndedAgent>();
  private lastNeed: Need | null = null;
  private revealFirst = false;
  private anchor: string | null = null;
  private lastTarget: string | null = null;

  // Keep one identity in view after an explicit sort. Live reordering does not
  // issue another reveal or replace the inspector selection.
  stripAnchor(target: string | null) {
    if (this.revealFirst) {
      this.lastTarget = target;
      this.revealFirst = false;
    }
    if (target !== this.lastTarget) this.anchor = null;
    return this.anchor;
  }
  followSelection() {
    this.anchor = null;
    this.revealFirst = false;
  }
  /** Nobody looks at Agents: the next look sets the order anew. */
  leave() {
    this.newVisit();
    this.lastNeed = null;
  }
  get left(): boolean {
    return this.held === null;
  }
  /** Goes through those that need a person, from the selected agent or the last one shown. */
  nextNeed(index: SnapshotIndex, selected: string | null): string | null {
    const needs = needsOf(index);
    const here = needs.find((need) => need.id === selected);
    const last = this.lastNeed?.id === selected ? this.lastNeed : (here ?? this.lastNeed);
    this.lastNeed = nextNeed(needs, last);
    return this.lastNeed?.id ?? null;
  }
  private newVisit() {
    this.held = null;
    this.visit++;
  }
  private orderAnew() {
    this.held = null;
    this.revealFirst = true;
    this.revision++;
  }
  private reveal(id: string | undefined) {
    this.anchor = id ?? null;
  }

  private enabled = true;
  private demo = false;
  private timestamp = 0;
  private cache = new Map<string, FlowSummary>();
  private readonly liveSummary?:
    | ((body: Body, range: FlowRange, now: number) => FlowSummary)
    | undefined;
  constructor(live?: (body: Body, range: FlowRange, now: number) => FlowSummary) {
    this.liveSummary = live;
  }
  private since = '';
  recordingStarted(now: number) {
    if (!this.since) this.since = formatClock(now);
  }
  get recordingNote() {
    return this.demo
      ? 'Recorded while Simian Space was open.'
      : this.since
        ? `Recording since ${this.since}`
        : 'Awaiting first sample';
  }
  observe(demo: boolean, now: number) {
    if (this.demo !== demo) {
      this.shownRange = null;
      this.revision++;
      this.followSelection();
      this.leave();
    }
    const timestamp = Math.floor(now / STEP_MS) * STEP_MS;
    if (timestamp !== this.timestamp || this.demo !== demo) this.cache.clear();
    this.timestamp = timestamp;
    this.demo = demo;
  }
  flow(body: Body, range = this.range) {
    if (!this.demo)
      return (
        this.liveSummary?.(body, range, this.timestamp) ?? flowSummary(range, this.timestamp, [])
      );
    const key = range + body.id;
    const data = this.cache.get(key) ?? demoFlow(body.id, range, this.timestamp);
    this.cache.set(key, data);
    return data;
  }
  sortCursor: Order | null = null;
  /**
   * Called when a press opened or closed the Sort list. Herdr gives the keyboard to the pressed
   * button, but this screen reads the keys of its button and its list itself.
   */
  onSortPressed: (() => void) | null = null;
  sortKey(key: string, handle: Parameters<AgentRosterView['activate']>[1]) {
    if (!this.sortCursor) return false;
    const keys = orderKeys(this.enabled);
    const index = keys.indexOf(this.sortCursor);
    switch (key.toLowerCase()) {
      case 'escape':
        this.sortCursor = null;
        break;
      case 'enter':
      case 'space':
      case ' ':
        this.activate(this.sortCursor, handle);
        break;
      case 'down':
      case 'arrowdown':
        this.sortCursor = keys[(index + 1) % keys.length] ?? 'priority';
        break;
      case 'up':
      case 'arrowup':
        this.sortCursor = keys[(index + keys.length - 1) % keys.length] ?? 'priority';
        break;
      case 'home':
        this.sortCursor = 'priority';
        break;
      case 'end':
        this.sortCursor = keys.at(-1) ?? 'priority';
        break;
      default:
        return false;
    }
    return true;
  }
  activate(
    control: AgentControl,
    handle: { scroll_to_item: (idx: number, strategy: 'top') => void } | null,
  ) {
    if (control === 'next') {
      this.sortCursor = this.sortCursor ? null : this.order;
      return;
    }
    this.sortCursor = null;
    if (control === '30m' || control === '24h' || control === '14d') {
      if (this.range !== control && (this.order === 'turns' || this.order === 'waiting')) {
        this.orderAnew();
        handle?.scroll_to_item(0, 'top');
      }
      this.range = control;
      return;
    }
    if (control === 'list' || control === 'combined' || control === 'tiles') {
      if (this.layout !== control) this.newVisit();
      this.layout = control;
      return;
    }
    if (control === 'resort') {
      this.orderAnew();
      handle?.scroll_to_item(0, 'top');
      return;
    }
    if (control === 'full') {
      this.sort('context');
      this.descending = true;
      handle?.scroll_to_item(0, 'top');
      return;
    }
    this.sort(control === 'reverse' ? this.order : control);
    handle?.scroll_to_item(0, 'top');
  }
  sort(key: Order): void {
    this.orderAnew();
    this.descending =
      this.order === key
        ? key !== 'priority' && !this.descending
        : key === 'turns' || key === 'waiting' || key === 'tokens' || key === 'context';
    this.order = key;
  }
  project(
    index: SnapshotIndex,
    identity: (body: Body) => AgentIdentity = agentIdentity,
  ): SnapshotIndex {
    this.enabled = index.usage === 'on';
    if (!this.enabled && (this.order === 'tokens' || this.order === 'context'))
      this.sort('priority');
    if (this.shownRange !== this.range) {
      this.shownRange = this.range;
      this.showHistory = this.demo || !this.liveSummary;
    }
    if (!this.showHistory)
      this.showHistory = index.orderedBodies.some((body) => {
        const data = this.flow(body);
        return data.finishedTurns !== null || !!data.readFailure;
      });
    const { bodies, pending } = this.sorted(index, identity);
    const held = this.hold(bodies, pending);
    if (this.revealFirst) this.reveal(pending ? undefined : held.ids[0]);
    else if (this.anchor && held.ids[0] !== this.anchor) this.followSelection();
    if (!outOfDate(held, index.orderedBodies.map(idOf))) return index;
    const places = held.ids.map((id): AgentPlace => {
      const body = index.bodyById.get(id);
      return body
        ? { id, body }
        : { id, body: null, ended: this.lastKnown.get(id) ?? { name: id, rootPlanetId: id } };
    });
    return { ...index, places, orderedBodies: places.flatMap(({ body }) => body ?? []) };
  }
  /** Sets the order when there is none yet, or when a sort waited for its first data. */
  private hold(bodies: readonly Body[], pending: boolean): HeldOrder {
    const ids = bodies.map(idOf);
    let held = this.held;
    if (!held?.ids.length || (this.pendingOrder && !pending)) {
      held = { scope: 'agents', ids };
      this.pendingOrder = pending;
      this.outdated = false;
      this.firstStatus = bodies[0]?.status;
      this.lastKnown.clear();
    } else {
      held = keepPlaces(held, ids);
      this.outdated ||= outOfDate(held, ids);
    }
    this.held = held;
    for (const body of bodies)
      this.lastKnown.set(body.id, { name: bodyWords(body), rootPlanetId: body.rootPlanetId });
    return held;
  }
  /** What sorting now would give; pending while no agent has a value to sort by. */
  private sorted(
    index: SnapshotIndex,
    identity: (body: Body) => AgentIdentity,
  ): { bodies: readonly Body[]; pending: boolean } {
    if (this.order === 'priority') return { bodies: index.orderedBodies, pending: false };
    const sign = this.descending ? -1 : 1;
    const rows = index.orderedBodies.map((body) => ({
      body,
      value:
        this.order === 'turns'
          ? this.flow(body).finishedTurns
          : this.order === 'waiting'
            ? this.flow(body).waitingSeconds
            : sortValue(body, this.order, identity),
    }));
    if (rows.every((row) => row.value === null))
      return { bodies: index.orderedBodies, pending: true };
    rows.sort(({ value: a }, { value: b }) => {
      if (a === b) return 0;
      if (a === null) return 1;
      if (b === null) return -1;
      return (a < b ? -1 : 1) * sign;
    });
    return { bodies: rows.map((row) => row.body), pending: false };
  }
}

function idOf(body: Body): string {
  return body.id;
}

function sortValue(
  body: Body,
  key: Exclude<Order, 'turns' | 'waiting'>,
  identity: (body: Body) => AgentIdentity,
): string | number | null {
  switch (key) {
    case 'tokens':
      return totalRate(body);
    case 'context':
      return contextShare(body);
    case 'priority':
      return null;
    case 'status':
      return body.status === 'unknown' ? null : String(statusRank[body.status]);
    case 'type':
      return body.software?.trim().toLowerCase() || null;
    case 'model':
      return body.modelName?.trim().toLowerCase() || null;
    case 'provider': {
      const provider = identity(body);
      return provider.provider === 'unknown' ? null : provider.providerLabel.toLowerCase();
    }
  }
}
