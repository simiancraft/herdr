import { v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { SPACE } from '../../ui/tokens.ts';

export interface AgentsTabLayoutProps {
  readonly margin?: number;
  /** Leaves the right margin to the scroll bar of the body. */
  readonly bar?: boolean;
  readonly headerZone: NativeElement;
  readonly stripZone?: NativeElement | null;
  readonly bodyZone: NativeElement;
}

/** The space left and right of the Agents screen. */
export function agentsMargin(canvasWidth: number): number {
  return canvasWidth < 306 ? SPACE.s8 : SPACE.s24;
}

/** Pure zone arranger for the Agents screen: eyebrow header above the roster card body. */
export function agentsTabLayout(props: AgentsTabLayoutProps): NativeElement {
  const margin = props.margin ?? SPACE.s24;
  const root = v_flex().w_full().flex_1().min_h(SPACE.s0);
  if (props.bar) root.pl(margin).pt(SPACE.s20).pb(SPACE.s8);
  else root.px(margin).py(SPACE.s20);
  root
    .gap(SPACE.s14)
    .child(props.bar ? div().flex_none().pr(margin).child(props.headerZone) : props.headerZone);
  if (props.stripZone) root.child(props.stripZone);
  return root.child(props.bodyZone);
}
