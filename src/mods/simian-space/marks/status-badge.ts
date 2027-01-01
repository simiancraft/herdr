import type { NativeElement } from 'gpui-kit';
import { formatBodyStatusBadgeText } from '../model/format/agent.ts';
import { STATUS_PRESENTATION } from '../model/presentation.ts';
import type { AgentStatus } from '../model/types.ts';
import { type BadgeTone, badge } from '../ui/badge.ts';
import type { UiTokens } from '../ui/tokens.ts';

const STATUS_BADGE_TONE: Record<AgentStatus, BadgeTone> = {
  working: 'success',
  blocked: 'warning',
  done: 'info',
  idle: 'idle',
  error: 'danger',
  unknown: 'dim',
};

/** Status badge that always pairs color with a distinct icon and a word; Unknown is the word alone. */
export function statusBadge(
  t: UiTokens,
  status: AgentStatus,
  options?: { compact?: boolean; suffix?: string; tooltip?: string; lastKnown?: boolean },
): NativeElement {
  const meta = STATUS_PRESENTATION[status];
  const text = formatBodyStatusBadgeText(meta.label, options);

  return badge(t, {
    tone: STATUS_BADGE_TONE[status],
    variant: 'subtle',
    size: options?.compact ? 'sm' : 'md',
    icon: meta.icon ?? undefined,
    label: text.primary,
    secondaryLabel: text.secondary ?? undefined,
    tooltip: options?.tooltip,
  });
}
