import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { UiTokens } from './tokens.ts';

/** 1px horizontal hairline divider. */
export function hairlineH(t: UiTokens): NativeElement {
  return div().w_full().h(1).flex_none().bg(t.hairline);
}
