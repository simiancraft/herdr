import { placesOf } from '../agent-places.ts';
import { agentRowHeight, STACKED_CARD_BELOW_W } from '../agent-row-space.ts';
import { agentStripSpace } from '../agent-strip-space.ts';
import { tileGrid } from '../agent-tiles.ts';
import type { AgentLayout } from './roster-controls.ts';
/**
 * Pure focus stop builders for list surfaces (Agents priority roster).
 * Imports ONLY from `model/` (zero `io/` or `ui/` imports).
 */

import {
  bodyWords,
  describeBodyLocation,
  formatAgentNowCell,
  formatSoftwareLine,
} from '../format/agent.ts';
import type { SnapshotIndex } from '../select/snapshot-index.ts';
import type { FocusMember, FocusStop } from './types.ts';

const AGENTS_COMPACT_BREAKPOINT_W = 1030;

/** Builds the single vertical `FocusStop` for the Agents priority roster (or null when empty). */
export function buildAgentsRosterStop(
  index: SnapshotIndex,
  canvasWidth: number,
  canvasHeight: number,
  layout: AgentLayout = 'combined',
): FocusStop | null {
  const places = placesOf(index);
  if (places.length === 0) return null;

  const grid = layout === 'tiles' ? tileGrid(canvasWidth, canvasHeight) : null;
  const compact = canvasWidth < AGENTS_COMPACT_BREAKPOINT_W;
  const rowHeight = agentRowHeight(
    compact ? 'card' : 'row',
    canvasWidth < STACKED_CARD_BELOW_W,
    index.usage !== 'off',
  );
  // Reserve headroom for the focus hint strip so PageUp / PageDown never skip past visible rows.
  const listHeight = Math.max(
    160,
    canvasHeight -
      (layout === 'combined' ? agentStripSpace(canvasWidth, canvasHeight) : 0) -
      (compact ? 164 : 184) -
      (canvasWidth < 710 ? 60 : 30),
  );
  const pageSize = Math.max(1, Math.floor(listHeight / rowHeight));

  const members: FocusMember[] = places.map((place, idx) => {
    const spot = grid
      ? { grid: { col: idx % grid.columns, row: Math.floor(idx / grid.columns) } }
      : { scrollIndex: idx };
    const { id, body } = place;
    const target = { kind: 'body', bodyId: id } as const;
    // An ended agent stays a stop without an action, so the focus never jumps to another one.
    if (body === null)
      return { id, target, disabled: true, hint: `${place.ended.name} · Ended`, ...spot };
    const placedSystem = index.systemById.get(body.systemId) ?? null;
    const loc = describeBodyLocation(body, placedSystem);
    const nowCell = formatAgentNowCell(body);
    const hintParts = [bodyWords(body), loc.inline, formatSoftwareLine(body)];
    if (!nowCell.muted && nowCell.text.length > 0) {
      hintParts.push(nowCell.text);
    }
    return { id, target, hint: hintParts.join(' · '), ...spot };
  });

  return {
    id: 'canvas:agents-roster',
    orientation: grid ? 'grid' : 'vertical',
    members,
    pageSize: grid?.page ?? pageSize,
  };
}
