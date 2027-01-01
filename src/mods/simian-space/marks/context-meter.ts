import type { NativeElement } from 'gpui-kit';
import { formatTokens } from '../model/format/agent.ts';
import { contextBand } from '../model/select/scan.ts';
import { type ProgressTone, segmentedProgress } from '../ui/progress.ts';
import type { UiTokens } from '../ui/tokens.ts';

/** Segmented context capacity indicator; without a reported capacity the tokens alone, and no bar. */
export function contextMeter(
  t: UiTokens,
  used: number | null,
  capacity: number | null,
  compact = false,
  usage: 'off' | 'on' = 'on',
): NativeElement {
  const band = contextBand(used, capacity);
  const ratioKnown = band !== 'unknown' && used !== null && capacity !== null;
  const absoluteOnly =
    !ratioKnown && used !== null && Number.isFinite(used) && used >= 0 && capacity === null;
  const known = ratioKnown || absoluteOnly;
  const ratio = ratioKnown ? Math.min(1, Math.max(0, used / capacity)) : 0;
  const segments = compact ? 6 : 10;
  const filled = ratioKnown ? Math.round(ratio * segments) : 0;
  const tone: ProgressTone =
    band === 'unknown' ? 'muted' : band === 'full' ? 'full' : band === 'warm' ? 'cyan' : 'success';
  const label = ratioKnown
    ? `${formatTokens(used)} / ${formatTokens(capacity)}`
    : absoluteOnly
      ? `${formatTokens(used)}${compact ? '' : ' · size not known'}`
      : usage === 'off'
        ? 'Off'
        : 'Unknown';

  return segmentedProgress(t, {
    segments,
    filled,
    tone,
    size: compact ? 'sm' : 'md',
    label: 'CTX',
    valueLabel: label,
    known,
    hasBar: !absoluteOnly,
  });
}
