import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { messageLine } from '../../../model/format/request.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { TEXT_SIZE } from '../../../ui/tokens.ts';

/** Renders a nullable reported message with one consistent unknown or absent treatment. */
export function reportedMessage(
  t: UiTokens,
  value: string | null,
  fallback: string,
  options?: { size?: number; mutedTone?: 'muted' | 'dim' },
): NativeElement {
  const known = value !== null && value.trim().length > 0;
  const fallbackColor = options?.mutedTone === 'muted' ? t.textMuted : t.textDim;
  return div()
    .text_size(options?.size ?? TEXT_SIZE.subhead)
    .text_color(known ? t.text : fallbackColor)
    .child(messageLine(value, fallback));
}
