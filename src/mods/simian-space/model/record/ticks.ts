import { formatClock } from '../format/time.ts';
import { HOUR_MS } from '../system/day.ts';
import type { RecordStretch, RecordWindow } from './record-window.ts';

interface Tick {
  readonly value: number;
  readonly label: string;
}

const STEPS_H = [1, 2, 3, 6, 12, 24, 48, 96, 168] as const;
/** A character of a label, and the space between two labels. */
const CHAR_W = 6.7;
const SPACE_W = 14;
/** A label takes at least this much, so that short ones do not crowd. */
const LABEL_W = 60;

/**
 * Labels at whole local hours, as close as `plotWidth` allows; midnight carries the day. `endLabel`
 * names the right end. The chart drops labels that do not fit, and not evenly, so the step is one
 * with which all of them do.
 */
export function recordTicks(
  fromMs: number,
  toMs: number,
  plotWidth: number,
  endLabel: string | null,
): readonly Tick[] {
  const end: readonly Tick[] = endLabel === null ? [] : [{ value: toMs, label: endLabel }];
  const width = Math.max(1, plotWidth);
  let ticks = end;
  for (const step of STEPS_H) {
    ticks = [...hourTicks(fromMs, toMs, width, step, endLabel), ...end];
    const longest = ticks.reduce((most, { label }) => Math.max(most, label.length), 0);
    const room = Math.max(LABEL_W, longest * CHAR_W + SPACE_W);
    if (ticks.length <= Math.max(2, Math.floor(width / room))) break;
  }
  return ticks;
}

/** What the right end of a window is: now, the end of a record, or only an hour of it. */
export function endLabelOf({ until }: RecordStretch, { kind }: RecordWindow): string | null {
  if (kind === 'earlier') return null;
  return until === null ? 'Now' : `Until ${until}`;
}

// The hours of one step, without one that the label of the end would cover.
function hourTicks(
  fromMs: number,
  toMs: number,
  plotWidth: number,
  step: number,
  endLabel: string | null,
): readonly Tick[] {
  const at = new Date(fromMs);
  at.setMinutes(0, 0, 0);
  const out: Tick[] = [];
  for (;;) {
    at.setHours(at.getHours() + 1);
    const value = at.getTime();
    const hour = at.getHours();
    const label = hour === 0 ? dayLabel(at) : formatClock(value);
    const end = endLabel === null ? 0 : ((endLabel.length + label.length) / 2) * CHAR_W + SPACE_W;
    if (value >= toMs - (end / plotWidth) * (toMs - fromMs)) return out;
    if (step < 24 ? hour % step !== 0 : hour !== 0) continue;
    if (step > 24 && Math.round((value - fromMs) / HOUR_MS / 24) % (step / 24) !== 0) continue;
    out.push({ value, label });
  }
}

function dayLabel(at: Date): string {
  return `${at.getMonth() + 1}/${at.getDate()}`;
}
