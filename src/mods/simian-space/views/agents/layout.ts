import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { SPACE } from '../../ui/tokens.ts';

export interface AgentsTabLayoutProps {
  readonly narrow?: boolean;
  readonly headerZone: NativeElement;
  readonly stripZone?: NativeElement | null;
  readonly bodyZone: NativeElement;
}

/** Pure zone arranger for the Agents screen: eyebrow header above the roster card body. */
export function agentsTabLayout(props: AgentsTabLayoutProps): NativeElement {
  const root = v_flex()
    .w_full()
    .flex_1()
    .min_h(SPACE.s0)
    .px(props.narrow ? SPACE.s8 : SPACE.s24)
    .py(SPACE.s20)
    .gap(SPACE.s14)
    .child(props.headerZone);
  if (props.stripZone) root.child(props.stripZone);
  return root.child(props.bodyZone);
}
