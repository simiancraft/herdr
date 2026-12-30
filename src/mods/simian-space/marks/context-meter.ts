import type { NativeElement } from 'gpui-kit';
import { formatTokens } from '../model/format/agent.ts';
import { contextBand } from '../model/select/scan.ts';
import { type ProgressTone, segmentedProgress } from '../ui/progress.ts';
import type { UiTokens } from '../ui/tokens.ts';

/** Segmented context capacity indicator; explicitly renders unknown when capacity is missing. */
export function contextMeter(
  t: UiTokens,
  used: number | null,
  capacity: number | null,
  compact = false,
): NativeElement {
  const band = contextBand(used, capacity);
  const known = band !== 'unknown' && used !== null && capacity !== null;
  const ratio = known ? Math.min(1, Math.max(0, used / capacity)) : 0;
  const segments = compact ? 6 : 10;
  const filled = known ? Math.round(ratio * segments) : 0;
  const tone: ProgressTone =
    band === 'unknown' ? 'muted' : band === 'full' ? 'full' : band === 'warm' ? 'cyan' : 'success';
  const label = known ? `${formatTokens(used)} / ${formatTokens(capacity)}` : 'Unknown';

  return segmentedProgress(t, {
    segments,
    filled,
    tone,
    size: compact ? 'sm' : 'md',
    label: 'CTX',
    valueLabel: label,
    known,
  });
}
