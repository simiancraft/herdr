import { h_flex, v_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { OPACITY, RULE, SPACE, TEXT_SIZE } from './tokens.ts';

export type AccordionTone = 'neutral' | 'muted' | 'cyan' | 'amber' | 'gold' | 'violet';
export type AccordionSurface = 'dense' | 'panel' | 'card' | 'transparent';
export type AccordionIndicator = 'chevron' | 'none';

export interface AccordionFrame {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface AccordionOptions {
  id?: string | undefined;
  headerId: string;
  expanded: boolean;
  tone?: AccordionTone | undefined;
  surface?: AccordionSurface | undefined;
  indicator?: AccordionIndicator | undefined;
  bordered?: boolean | undefined;
  frame?: AccordionFrame | undefined;
  headerHeight?: number | undefined;
  headerZone: NativeElement;
  trailingZone?: NativeElement | null | undefined;
  trailingZones?: readonly NativeElement[] | undefined;
  contentZone?: NativeElement | null | undefined;
  tooltip?: string | undefined;
  disabled?: boolean | undefined;
  focused?: boolean | undefined;
  onToggle: (cx: Context) => void;
}

/**
 * Collapsible disclosure section with a clickable header, isolated trailing actions,
 * and a body zone mounted only while expanded.
 */
export function accordion(t: UiTokens, options: AccordionOptions): NativeElement {
  const tone: AccordionTone = options.tone ?? 'neutral';
  const surface: AccordionSurface = options.surface ?? 'dense';
  const indicator: AccordionIndicator = options.indicator ?? 'chevron';
  const bordered = options.bordered ?? true;
  const disabled = options.disabled === true;
  const focused = options.focused === true;
  const contentZone = options.contentZone ?? null;
  const trailingZone = options.trailingZone ?? null;
  const trailingZones = options.trailingZones ?? null;
  const showContent = options.expanded && contentZone !== null;

  let root = v_flex();
  if (options.frame !== undefined) {
    root = root
      .absolute()
      .left(options.frame.left)
      .top(options.frame.top)
      .w(options.frame.width)
      .h(options.frame.height)
      .overflow_hidden();
  } else {
    root = root.w_full();
  }
  root = root.bg(ACCORDION_SURFACE_BG[surface](t));
  if (options.id !== undefined) {
    root = root.id(options.id);
  }
  if (bordered) {
    root = root
      .border(RULE.hairline)
      .border_color(disabled ? t.hairline : ACCORDION_TONE_BORDER[tone](t));
  }

  let header = h_flex().id(options.headerId).w_full();
  if (options.headerHeight !== undefined) {
    header = header.h(options.headerHeight).flex_none().px(SPACE.s10);
  } else {
    header = header.flex_none().px(SPACE.s10).py(SPACE.s6);
  }
  header = header.gap(SPACE.s6).items_center().justify_between();

  if (disabled) {
    if (showContent) {
      header = header.border_b(RULE.hairline).border_color(t.hairline);
    }
    if (options.tooltip !== undefined && options.tooltip.length > 0) {
      header = header.tooltip(options.tooltip);
    }
    header = header.disabled(true).opacity(OPACITY.disabledIcon);
  } else {
    header = header.cursor_pointer();
    if (options.tooltip !== undefined && options.tooltip.length > 0) {
      header = header.tooltip(options.tooltip);
    }
    if (showContent) {
      header = header.border_b(RULE.hairline).border_color(t.hairline);
    }
    header = onPressClick(
      header.hover((s) => s.bg(t.hoverBg)),
      options.headerId,
      (_event, cx) => options.onToggle(cx),
    );
  }

  const leading = h_flex().items_center().gap(SPACE.s6).min_w(SPACE.s0);
  if (indicator === 'chevron') {
    leading.child(
      div()
        .flex_none()
        .text_size(TEXT_SIZE.caption)
        .text_color(t.textDim)
        .child(ACCORDION_CHEVRON[options.expanded ? 'expanded' : 'collapsed']),
    );
  }
  leading.child(options.headerZone);
  header = header.child(leading);

  if (trailingZones !== null && trailingZones.length > 0) {
    header = header.child(
      h_flex()
        .items_center()
        .gap(SPACE.s6)
        .flex_none()
        .children([...trailingZones]),
    );
  } else if (trailingZone !== null) {
    header = header.child(
      h_flex()
        .flex_none()
        .items_center()
        .gap(SPACE.s6)
        .on_mouse_down('left', stopPropagation)
        .on_click(stopPropagation)
        .child(trailingZone),
    );
  }

  root = root.child(applyKeyboardFocusMark(header, t, focused, 'button'));

  if (showContent && contentZone !== null) {
    root = root.child(contentZone);
  }

  return root;
}

type ExpandState = 'expanded' | 'collapsed';

const ACCORDION_TONE_BORDER: Record<AccordionTone, (t: UiTokens) => Color> = {
  neutral: (t) => t.borderStrong,
  muted: (t) => t.hairline,
  cyan: (t) => t.cyan,
  amber: (t) => t.decision,
  gold: (t) => t.familyHighlight,
  violet: (t) => t.discrepancy,
};

const ACCORDION_SURFACE_BG: Record<AccordionSurface, (t: UiTokens) => Color> = {
  dense: (t) => t.panelDenseBg,
  panel: (t) => t.panelBg,
  card: (t) => t.cardBg,
  transparent: (t) => t.transparent,
};

const ACCORDION_CHEVRON: Record<ExpandState, string> = {
  expanded: '▾',
  collapsed: '▸',
};

function stopPropagation(_event: unknown, cx: Context): void {
  cx.stop_propagation();
}
