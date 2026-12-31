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
import { formatClock } from '../../model/format/time.ts';
import { contextShare, totalRate } from '../../model/format/usage.ts';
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

/** The carousel, the list, and the focus controller all see the same projection.
 * Equal keys retain the original priority order. Unknown values stay at the end. */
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
        this.revealFirst = true;
        this.revision++;
        handle?.scroll_to_item(0, 'top');
      }
      this.range = control;
      return;
    }
    if (control === 'list' || control === 'combined' || control === 'tiles') {
      this.layout = control;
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
    this.revealFirst = true;
    this.revision++;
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
    this.pendingOrder = false;
    if (!this.revealFirst && this.anchor && !index.bodyById.has(this.anchor))
      this.followSelection();
    if (this.order === 'priority') {
      if (this.revealFirst) this.reveal(index.orderedBodies[0]?.id);
      return index;
    }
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
    if (rows.every((row) => row.value === null)) {
      this.pendingOrder = true;
      if (this.revealFirst) this.reveal(undefined);
      return index;
    }
    rows.sort(({ value: a }, { value: b }) => {
      if (a === b) return 0;
      if (a === null) return 1;
      if (b === null) return -1;
      return (a < b ? -1 : 1) * sign;
    });
    if (this.revealFirst) this.reveal(rows[0]?.body.id);
    return { ...index, orderedBodies: rows.map((row) => row.body) };
  }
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
