/**
 * Which of the latest events the foot bar shows: as many as there is room for with their names.
 * The bar is drawn with the widths named here, so a control that grows takes its room from them.
 */

import { formatEventTitle } from '../../model/format/event.ts';
import { formatClock } from '../../model/format/time.ts';
import type { ShellModePresentation } from '../../model/mode.ts';
import { recentEventsAsc, type SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type { TimelineEvent } from '../../model/types.ts';
import { CONTROL, ICON_SIZE, RULE, SPACE, TEXT_SIZE, textWidth } from '../../ui/tokens.ts';

interface FooterEventsInput {
  readonly index: SnapshotIndex;
  readonly replayEventId: string | null;
  readonly modePresentation: ShellModePresentation;
  /** The foot bar names every event when it is not given. */
  readonly windowWidth?: number | undefined;
}

interface FooterEvents {
  /** Oldest to newest; the newest is always among them. */
  readonly events: readonly TimelineEvent[];
  /** Width for a name; a longer one is cut. 0 where there is room for a sign alone. */
  readonly nameMaxWidth: number;
}

export const FOOTER = {
  padX: SPACE.s14,
  gap: SPACE.s12,
  badgeGap: SPACE.s8,
  eventGap: SPACE.s6,
  controlGap: SPACE.s6,
  motionWidth: 64,
  clockPadLeft: SPACE.s4,
} as const;

const NAME_MAX_W = 140;
/** A name is cut to no less than this, about eight characters. */
const NAME_MIN_W = 56;
const LIMIT = 6;
/** An event without its name: the margins of its button, the sign, and the gap behind it. */
const SIGN_W = 2 * SPACE.s8 + ICON_SIZE.xs + SPACE.s6 + 2 * RULE.hairline;

export function footerEvents(input: FooterEventsInput): FooterEvents {
  const { eventsDesc } = input.index;
  const room = (input.windowWidth ?? Number.POSITIVE_INFINITY) - controlsWidth(input);
  let used = 0;
  let count = 0;
  for (const event of eventsDesc.slice(0, LIMIT)) {
    used += SIGN_W + nameWidth(event) + (count > 0 ? FOOTER.eventGap : 0);
    if (used > room) break;
    count += 1;
  }
  const nameRoom = Math.floor(Math.min(NAME_MAX_W, room - SIGN_W));
  return {
    events: recentEventsAsc(eventsDesc, Math.max(1, count)),
    nameMaxWidth: count > 0 ? NAME_MAX_W : nameRoom >= NAME_MIN_W ? nameRoom : 0,
  };
}

/** What is observed: the mode, or the opened event with its time. */
export function footerBadgeLabel(input: FooterEventsInput): string {
  const { index, replayEventId, modePresentation } = input;
  if (replayEventId === null) return modePresentation.modeBadgeLabel;
  const atMs = index.eventById.get(replayEventId)?.atMs ?? null;
  return atMs === null ? 'INSPECTING EVENT' : `INSPECTING EVENT · ${formatClock(atMs)}`;
}

/** Everything in the bar but its events. */
function controlsWidth(input: FooterEventsInput): number {
  const wayBack =
    input.replayEventId === null
      ? 0
      : FOOTER.badgeGap + iconWordWidth(input.modePresentation.returnFromEventLabel);
  const clock = FOOTER.clockPadLeft + textWidth(formatClock(0), TEXT_SIZE.compact);
  const controls = FOOTER.motionWidth + clock + CONTROL.iconButtonSize + 2 * FOOTER.controlGap;
  const margins = 2 * (FOOTER.padX + FOOTER.gap);
  return margins + iconWordWidth(footerBadgeLabel(input)) + wayBack + controls;
}

/** A badge or a small button: margins, icon, gap, word, and frame. */
function iconWordWidth(word: string): number {
  return (
    2 * (SPACE.s8 + RULE.hairline) + ICON_SIZE.sm + SPACE.s5 + textWidth(word, TEXT_SIZE.compact)
  );
}

function nameWidth(event: TimelineEvent): number {
  return Math.min(NAME_MAX_W, textWidth(formatEventTitle(event), TEXT_SIZE.compact));
}
