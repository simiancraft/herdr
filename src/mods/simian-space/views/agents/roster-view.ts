import { type AgentIdentity, agentIdentity } from '../../model/body/agent-worlds.ts';
import {
  type AgentControl,
  type AgentLayout as Layout,
  type AgentOrder as Order,
  orderKeys,
} from '../../model/focus/roster-controls.ts';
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
  activate(
    control: AgentControl,
    handle: { scroll_to_item: (idx: number, strategy: 'top') => void } | null,
  ) {
    if (control === 'list' || control === 'combined' || control === 'tiles') {
      this.layout = control;
      return;
    }
    this.sort(
      control === 'next'
        ? (orderKeys[(orderKeys.indexOf(this.order) + 1) % orderKeys.length] ?? 'priority')
        : control === 'reverse'
          ? this.order
          : control,
    );
    handle?.scroll_to_item(0, 'top');
  }
  sort(key: Order): void {
    this.descending = key !== 'priority' && this.order === key && !this.descending;
    this.order = key;
  }
  project(
    index: SnapshotIndex,
    identity: (body: Body) => AgentIdentity = agentIdentity,
  ): SnapshotIndex {
    if (this.order === 'priority') return index;
    const sign = this.descending ? -1 : 1;
    const rows = index.orderedBodies.map((body) => ({
      body,
      value: sortValue(body, this.order, identity),
    }));
    rows.sort(({ value: a }, { value: b }) => {
      if (a === b) return 0;
      if (a === null) return 1;
      if (b === null) return -1;
      return (a < b ? -1 : 1) * sign;
    });
    return { ...index, orderedBodies: rows.map((row) => row.body) };
  }
}

function sortValue(body: Body, key: Order, identity: (body: Body) => AgentIdentity): string | null {
  switch (key) {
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
