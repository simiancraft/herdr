import type { NativeElement } from 'gpui-kit';
import type { BlockedKind } from '../model/types.ts';
import { badge } from '../ui/badge.ts';
import type { UiTokens } from '../ui/tokens.ts';

/** Blocked request kind tag (permission, question, or auth). */
export function requestKindBadge(t: UiTokens, kind: BlockedKind): NativeElement {
  return badge(t, {
    tone: 'warning',
    variant: 'outline',
    size: 'xs',
    label: kind.toUpperCase(),
  });
}
