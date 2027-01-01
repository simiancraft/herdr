import type { NativeElement } from 'gpui-kit';
import { statusBadge } from '../../../marks/status-badge.ts';
import { formatAgeLabel, formatShortAge } from '../../../model/format/time.ts';
import type { Body } from '../../../model/types.ts';
import type { UiTokens } from '../../../ui/tokens.ts';

/** The state and how long it has lasted; the word alone where its start is not known. */
export function renderStateBadge(
  t: UiTokens,
  { status, sinceMs, sinceSource }: Pick<Body, 'status' | 'sinceMs' | 'sinceSource'>,
  opts: {
    readonly compactCard: boolean;
    readonly hostUnavailable: boolean;
    readonly nowMs: number;
  },
): NativeElement {
  const lastKnown = opts.hostUnavailable;
  if (sinceMs === null) return statusBadge(t, status, { compact: true, lastKnown });
  const age = formatAgeLabel(sinceMs, opts.nowMs, sinceSource);
  const short = opts.compactCard ? formatShortAge(sinceMs, opts.nowMs, sinceSource) : null;
  return statusBadge(t, status, {
    compact: true,
    lastKnown,
    suffix: short ?? age,
    tooltip: `In this state: ${age}`,
  });
}
