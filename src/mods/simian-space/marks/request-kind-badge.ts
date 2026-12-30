import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { BlockedKind } from '../model/types.ts';
import type { UiTokens } from '../ui/tokens.ts';

/** Blocked request kind tag (permission / question / auth). */
export function blockedKindBadge(t: UiTokens, kind: BlockedKind): NativeElement {
  return div()
    .px(6)
    .py(1)
    .border(1)
    .border_color(t.blocked)
    .text_size(10.5)
    .font_semibold()
    .text_color(t.blocked)
    .child(kind.toUpperCase());
}
