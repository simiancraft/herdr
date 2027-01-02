/**
 * Domain-free pressable button primitive with a discriminated `variant` union and
 * exhaustive closed tone and size tables.
 *
 * Tier-1 interaction boundary:
 * - `button` (`ui/button.ts`): stateless pressable actions, toolbar/icon triggers, inline drill
 *   actions, and navigation/jump chips (`onClick` actions without persistent boolean toggle state).
 * - `toggleChip` (`ui/toggle.ts`): stateful boolean pressed toggles (`active: boolean`) with an
 *   optional counter badge.
 * - `badge` (`ui/badge.ts`): non-action status/category tags (`subtle`, `outline`, `solid`, `soft`)
 *   and domain entity reference chips (`chip`, consumed by Tier-2 `marks/issue-chip.ts`).
 */

import { h_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { CONTROL, ICON_SIZE, OPACITY, RULE, SPACE, TEXT_SIZE } from './tokens.ts';

export type ButtonVariant =
  'standard' | 'bare-icon' | 'action' | 'compact' | 'inline' | 'chip' | 'link';
export type StandardButtonTone =
  | 'default'
  | 'accent'
  | 'attention'
  | 'danger'
  | 'quiet'
  | 'ghost'
  | 'ghost-clear'
  | 'surface'
  | 'dense'
  | 'muted'
  | 'subtle';
export type StandardButtonSize =
  'xs' | 'pill' | 'pip' | 'compact' | 'sm' | 'md' | 'toolbar' | 'toolbar-plain' | 'banner' | 'icon';
export type StandardButtonLayout = 'auto' | 'fill' | 'intrinsic' | 'none';
export type CompactButtonTone =
  'default' | 'danger' | 'gold' | 'quiet' | 'ghost' | 'muted' | 'panel-dim';
export type CompactButtonSize = 'mini' | 'tag' | 'xs' | 'sm' | 'md';
export type ChipButtonTone = 'default' | 'attention' | 'quiet' | 'ghost' | 'dense';
export type ChipButtonSize = 'xs' | 'pill' | 'sm' | 'md';
export type LinkButtonTone = 'default' | 'violet' | 'muted';
export type LinkButtonSize = 'xs' | 'sm' | 'md';

interface BaseButtonOptions {
  id: string;
  disabled?: boolean | undefined;
  focused?: boolean | undefined;
  tooltip?: string | undefined;
  onClick?: ((cx: Context) => void) | undefined;
  /** For a button that moves: called at the press, before the click. */
  onMouseDown?: (() => void) | undefined;
}
export interface StandardButtonOptions extends BaseButtonOptions {
  variant?: 'standard' | undefined;
  label?: string | undefined;
  icon?: string | undefined;
  iconTone?: 'inherit' | 'success' | undefined;
  leadingZone?: NativeElement | null | undefined;
  trailingZone?: NativeElement | null | undefined;
  tone?: StandardButtonTone | undefined;
  size?: StandardButtonSize | undefined;
  layout?: StandardButtonLayout | undefined;
  align?: 'center' | 'start' | undefined;
  selected?: boolean | undefined;
}
export interface BareIconButtonOptions extends BaseButtonOptions {
  variant: 'bare-icon';
  icon: string;
}
export interface ActionButtonOptions extends BaseButtonOptions {
  variant: 'action';
  label?: string | undefined;
  labelColor?: Color | undefined;
  icon?: string | undefined;
  leadingZone?: NativeElement | null | undefined;
  layout?: 'fill' | 'block' | undefined;
  active?: boolean | undefined;
  danger?: boolean | undefined;
}
export interface CompactButtonOptions extends BaseButtonOptions {
  variant: 'compact';
  label: string;
  icon?: string | undefined;
  /** Leaves out the label, which stays the button's name for assistive technology. */
  iconOnly?: boolean | undefined;
  tone?: CompactButtonTone | undefined;
  size?: CompactButtonSize | undefined;
  layout?: 'auto' | 'intrinsic' | undefined;
  selected?: boolean | undefined;
  stopMouseDown?: boolean | undefined;
}
export interface InlineButtonOptions extends BaseButtonOptions {
  variant: 'inline';
  icon?: string | undefined;
  label?: string | undefined;
}
export interface ChipButtonOptions extends BaseButtonOptions {
  variant: 'chip';
  label: string;
  tone?: ChipButtonTone | undefined;
  size?: ChipButtonSize | undefined;
  selected?: boolean | undefined;
}
export interface LinkButtonOptions extends BaseButtonOptions {
  variant: 'link';
  label: string;
  icon?: string | undefined;
  tone?: LinkButtonTone | undefined;
  size?: LinkButtonSize | undefined;
  selected?: boolean | undefined;
}
export type ButtonOptions =
  | StandardButtonOptions
  | BareIconButtonOptions
  | ActionButtonOptions
  | CompactButtonOptions
  | InlineButtonOptions
  | ChipButtonOptions
  | LinkButtonOptions;

/** Renders a pressable button for the selected `variant` via closed tone and size tables. */
export function button(t: UiTokens, options: ButtonOptions): NativeElement {
  switch (options.variant) {
    case undefined:
    case 'standard':
      return renderStandard(t, options);
    case 'bare-icon':
      return renderBareIcon(t, options);
    case 'action':
      return renderAction(t, options);
    case 'compact':
      return renderCompact(t, options);
    case 'inline':
      return renderInline(t, options);
    case 'chip':
      return renderChip(t, options);
    case 'link':
      return renderLink(t, options);
  }
}

function renderStandard(t: UiTokens, o: StandardButtonOptions): NativeElement {
  const tone = o.tone ?? 'default';
  const [palBg, palBorder, palText, hBorder, hText, medium, ext] = STANDARD_TONES[tone](t);
  const [w, h, px, py, gap, textSize, iconSize, inlineBox] = STANDARD_SIZES[o.size ?? 'md'];
  const sel = o.selected === true;
  const dis = o.disabled === true;
  const solid = ext?.solid === true;
  const selBg = solid ? (palBg ?? t.cyanFill) : t.cyanFill;
  const selAccent = solid ? palText : t.cyan;
  const bg = dis
    ? ext?.dis !== undefined
      ? ext.dis
      : palBg
        ? t.panelBg
        : null
    : sel
      ? selBg
      : palBg;
  const border = dis ? (palBorder ? t.hairline : null) : sel ? selAccent : palBorder;
  const text = dis ? t.textDim : sel ? selAccent : palText;
  const inlineDiv =
    inlineBox &&
    o.icon === undefined &&
    o.leadingZone === undefined &&
    o.trailingZone === undefined;

  const el = (inlineDiv ? div() : h_flex()).id(o.id);
  LAYOUTS[o.layout ?? 'auto'](el);
  if (w !== null) el.w(w);
  if (h !== null) el.h(h);
  if (px > S.s0) el.px(px);
  if (py !== null) el.py(py);
  if (gap > S.s0) el.gap(gap);
  if (!inlineDiv) {
    el.items_center();
    if (o.align !== 'start') el.justify_center();
  }
  if (tone === 'ghost-clear' && !dis) {
    el.when(sel, (n) => n.bg(selBg).border(RULE.hairline).border_color(selAccent)).when(!sel, (n) =>
      n.border(RULE.hairline).border_color(palBorder ?? selAccent),
    );
  } else {
    if (bg !== null) el.bg(bg);
    if (border !== null) el.border(RULE.hairline).border_color(border);
  }
  el.text_size(textSize);
  if (medium) el.font_medium();
  el.text_color(text);

  const hoverBg = sel || solid ? selBg : t.hoverBg;
  const hoverBorder = sel ? (ext?.selHb !== undefined ? ext.selHb : selAccent) : hBorder;
  const hoverText = sel ? null : hText;
  attachInteraction(el, o, false, OPACITY.disabled, true, (s) => {
    s.bg(hoverBg);
    if (hoverBorder !== null) s.border_color(hoverBorder);
    if (hoverText !== null) s.text_color(hoverText);
    return s;
  });
  if (o.icon !== undefined) {
    const ic = dis ? text : o.iconTone === 'success' ? t.working : text;
    el.child(svg(o.icon).size(iconSize).flex_none().text_color(ic));
  }
  if (o.leadingZone) el.child(o.leadingZone);
  if (o.label) el.child(o.label);
  if (o.trailingZone) el.child(o.trailingZone);
  return applyKeyboardFocusMark(el, t, o.focused === true, 'button');
}

function renderBareIcon(t: UiTokens, o: BareIconButtonOptions): NativeElement {
  const s = C.iconButtonSize;
  const el = h_flex().id(o.id).w(s).h(s).items_center().justify_center();
  attachInteraction(el, o, false, OPACITY.disabled, true, (node) => node.bg(t.hoverBg));
  const color = o.disabled ? t.textDim : t.textMuted;
  el.child(svg(o.icon).size(I.md).flex_none().text_color(color));
  return applyKeyboardFocusMark(el, t, o.focused === true, 'button');
}

function renderAction(t: UiTokens, o: ActionButtonOptions): NativeElement {
  const slot: 'text' | 'icon' = o.icon !== undefined ? 'icon' : 'text';
  const [h, px, disOp] = ACTION_SLOTS[slot];
  const state = o.disabled ? 'disabled' : o.active ? 'active' : o.danger ? 'danger' : 'default';
  const [bg, border, baseText, hover] = ACTION_VISUALS[state](t, slot);
  const text = state === 'disabled' ? baseText : (o.labelColor ?? baseText);
  const el = h_flex().id(o.id);
  if (o.layout === 'block') el.w_full();
  else el.flex_1();
  el.h(h).px(px).gap(S.s5).items_center().justify_center().bg(bg).border(RULE.hairline);
  el.border_color(border).text_size(T.body).font_medium().text_color(text);
  attachInteraction(el, o, false, disOp, true, hover);
  if (o.icon !== undefined) el.child(svg(o.icon).size(I.md).flex_none().text_color(text));
  if (o.leadingZone) el.child(o.leadingZone);
  if (o.label) el.child(o.label);
  return applyKeyboardFocusMark(el, t, o.focused === true, 'button');
}

function renderCompact(t: UiTokens, o: CompactButtonOptions): NativeElement {
  const tone = o.tone ?? 'default';
  const [palBg, palBorder, palText, medium, keepSel, selBg] = COMPACT_TONES[tone](t);
  const [px, py, textSize] = COMPACT_SIZES[o.size ?? 'sm'];
  const sel = o.selected === true;
  const dis = o.disabled === true;
  const bg = palBg === null ? null : dis ? t.panelBg : sel && selBg ? selBg : palBg;

  const el = (o.icon === undefined ? div() : h_flex().items_center().gap(S.s4)).id(o.id);
  LAYOUTS[o.layout ?? 'auto'](el);
  el.px(px).py(py);
  if (bg !== null) el.bg(bg);
  el.border(RULE.hairline)
    .border_color(dis ? t.hairline : sel ? (keepSel ? palBorder : t.cyan) : palBorder)
    .text_size(textSize);
  if (medium) el.font_medium();
  el.text_color(dis ? t.textDim : sel ? (keepSel ? palText : t.cyan) : palText);
  attachInteraction(el, o, o.stopMouseDown === true, null, true, COMPACT_HOVERS[tone](t));
  if (o.icon !== undefined) {
    const color = dis ? t.textDim : sel ? (keepSel ? palText : t.cyan) : palText;
    el.child(svg(o.icon).size(I.xs).flex_none().text_color(color));
  }
  if (o.icon !== undefined && o.iconOnly === true) el.accessibility_label(o.label);
  else if (o.label) el.child(o.label);
  return applyKeyboardFocusMark(el, t, o.focused === true, 'button');
}

function renderInline(t: UiTokens, o: InlineButtonOptions): NativeElement {
  const el = h_flex().id(o.id).items_center().justify_center().py(S.s5).px(S.s9).gap(S.s6);
  if (!o.disabled && o.onClick !== undefined) el.cursor_pointer();
  el.text_color(o.disabled ? t.textDim : t.text);
  attachInteraction(el, o, false, OPACITY.disabled, false, (s) =>
    s.bg(t.cyanFill).text_color(t.cyan),
  );
  if (o.icon !== undefined) el.child(svg(o.icon).size(I.lg));
  if (o.label) el.child(div().text_size(T.lead).child(o.label));
  return applyKeyboardFocusMark(el, t, o.focused === true, 'button');
}

function renderChip(t: UiTokens, o: ChipButtonOptions): NativeElement {
  const [palBg, palBorder, palText, hoverBg] = CHIP_TONES[o.tone ?? 'default'](t);
  const [flex, px, py, h, flexCenter, gap, textSize, pointer] = CHIP_SIZES[o.size ?? 'sm'];
  const sel = o.selected === true;
  const dis = o.disabled === true;
  const bg = dis ? (palBg ? t.panelBg : null) : sel ? t.cyanFill : palBg;

  const el = (flex ? h_flex() : div()).id(o.id).px(px);
  if (py !== null) el.py(py);
  if (h !== null) el.h(h);
  if (flexCenter) el.flex().items_center();
  if (gap > S.s0) el.gap(gap);
  if (bg !== null) el.bg(bg);
  el.border(RULE.hairline)
    .border_color(dis ? t.hairline : sel ? t.cyan : palBorder)
    .text_size(textSize)
    .text_color(dis ? t.textDim : sel ? t.cyan : palText);
  attachInteraction(el, o, false, OPACITY.disabled, pointer, (s) =>
    s.border_color(t.cyan).bg(hoverBg),
  );
  if (o.label) el.child(o.label);
  return applyKeyboardFocusMark(el, t, o.focused === true, 'button');
}

function renderLink(t: UiTokens, o: LinkButtonOptions): NativeElement {
  const text = o.disabled ? t.textDim : o.selected ? t.cyan : LINK_TONES[o.tone ?? 'default'](t);
  const el = (o.icon === undefined ? div() : h_flex().items_start().gap(S.s4))
    .id(o.id)
    .text_size(LINK_SIZES[o.size ?? 'md'])
    .font_medium()
    .text_color(text);
  attachInteraction(el, o, false, OPACITY.disabled, true, (s) => s.text_color(t.text));
  // The icon stays in the first line of a label that wraps.
  if (o.icon !== undefined)
    el.child(svg(o.icon).size(I.sm).flex_none().mt(S.s2).text_color(text)).child(
      div().min_w(S.s0).child(o.label),
    );
  else if (o.label) el.child(o.label);
  return applyKeyboardFocusMark(el, t, o.focused === true, 'button');
}

function attachInteraction(
  el: NativeElement,
  o: BaseButtonOptions,
  stopMouseDown: boolean,
  disabledOpacity: number | null,
  pointer: boolean,
  hover: HoverFn,
): void {
  if (o.tooltip !== undefined && o.tooltip.trim().length > 0) el.tooltip(o.tooltip);
  if (o.disabled !== true && o.onClick !== undefined) {
    const onClick = o.onClick;
    if (pointer) el.cursor_pointer();
    el.hover(hover);
    onPressClick(el, o.id, (_e, cx) => onClick(cx), {
      stopMouseDown,
      onMouseDown: o.onMouseDown,
    });
  } else if (o.disabled === true && disabledOpacity !== null) {
    el.opacity(disabledOpacity);
  }
}

const C = CONTROL;
const I = ICON_SIZE;
const S = SPACE;
const T = TEXT_SIZE;
type OC = Color | null;
type ON = number | null;
type HoverFn = (s: NativeElement) => NativeElement;
type StdExt = { solid?: boolean; selHb?: OC; dis?: OC };
type StdRow = readonly [OC, OC, Color, OC, OC, boolean, StdExt?];
type StdSize = readonly [ON, ON, number, ON, number, number, number, boolean];
type CmpRow = readonly [OC, Color, Color, boolean, boolean, OC];
type ChipSize = readonly [boolean, number, ON, ON, boolean, number, number, boolean];

const STANDARD_TONES: Readonly<Record<StandardButtonTone, (t: UiTokens) => StdRow>> = {
  default: (t) => [t.cardBg, t.borderStrong, t.text, t.cyan, null, true],
  accent: (t) => [t.cyanFill, t.cyan, t.cyan, t.cyan, null, true, { solid: true }],
  attention: (t) => [t.blockedFill, t.blocked, t.blocked, t.blocked, null, true, { solid: true }],
  danger: (t) => [t.errorFill, t.error, t.error, t.error, null, true, { solid: true }],
  quiet: (t) => [t.transparent, t.hairline, t.textMuted, t.borderStrong, t.text, true],
  ghost: (t) => [null, t.hairline, t.text, t.borderStrong, null, false],
  'ghost-clear': (t) => [null, t.transparent, t.textMuted, null, t.text, false, { selHb: null }],
  surface: (t) => [t.panelBg, t.borderStrong, t.text, t.cyan, t.cyan, false],
  dense: (t) => [t.panelDenseBg, t.borderStrong, t.text, t.text, null, true],
  muted: (t) => [t.cardBg, t.borderStrong, t.textMuted, t.cyan, t.text, false, { dis: t.cardBg }],
  subtle: (t) => [t.cardBg, null, t.textMuted, null, t.text, false],
};
const STANDARD_SIZES: Readonly<Record<StandardButtonSize, StdSize>> = {
  xs: [null, null, S.s5, S.s1, S.s4, T.tag, I.xs, false],
  pill: [null, null, S.s8, S.s2, S.s0, T.compact, I.sm, true],
  pip: [null, C.buttonSmH, S.s8, null, S.s6, T.compact, I.sm, false],
  compact: [null, C.buttonSmH, S.s9, null, S.s5, T.body, I.sm, false],
  sm: [null, C.buttonSmH, S.s8, null, S.s5, T.compact, I.sm, false],
  md: [null, C.actionButtonH, S.s8, null, S.s5, T.body, I.md, false],
  toolbar: [null, C.buttonH, S.s8, null, S.s5, T.body, I.md, false],
  'toolbar-plain': [null, C.buttonH, S.s0, null, S.s0, T.body, I.md, false],
  banner: [null, null, S.s8, S.s6, S.s6, T.body, I.md, false],
  icon: [C.iconButtonSize, C.iconButtonSize, S.s0, null, S.s0, T.body, I.md, false],
};
const LAYOUTS: Readonly<Record<StandardButtonLayout, (el: NativeElement) => NativeElement>> = {
  auto: (el) => el.flex_none(),
  fill: (el) => el.flex_1(),
  intrinsic: (el) => el,
  none: (el) => el,
};
const ACTION_SLOTS: Readonly<Record<'text' | 'icon', readonly [number, number, number]>> = {
  text: [C.actionButtonH, S.s8, OPACITY.disabledText],
  icon: [C.actionButtonIconH, S.s6, OPACITY.disabledIcon],
};
const ACTION_VISUALS: Readonly<
  Record<
    'disabled' | 'active' | 'danger' | 'default',
    (t: UiTokens, slot: 'text' | 'icon') => readonly [Color, Color, Color, HoverFn]
  >
> = {
  disabled: (t) => [t.panelBg, t.hairline, t.textDim, (s) => s],
  active: (t) => [t.cyanFill, t.cyan, t.cyan, (s) => s.bg(t.cyanFill)],
  danger: (t, slot) => [
    slot === 'icon' ? t.blockedFill : t.cardBg,
    t.blocked,
    t.blocked,
    (s) => s.bg(slot === 'icon' ? t.blockedFill : t.hoverBg).border_color(t.blocked),
  ],
  default: (t, slot) => [
    t.cardBg,
    slot === 'icon' ? t.hairline : t.borderStrong,
    t.text,
    (s) => s.bg(t.hoverBg).border_color(slot === 'icon' ? t.borderStrong : t.cyan),
  ],
};
const COMPACT_TONES: Readonly<Record<CompactButtonTone, (t: UiTokens) => CmpRow>> = {
  default: (t) => [t.panelDenseBg, t.hairline, t.textMuted, false, false, null],
  danger: (t) => [t.panelDenseBg, t.error, t.text, true, true, null],
  gold: (t) => [t.panelDenseBg, t.familyHighlight, t.text, false, true, null],
  quiet: (t) => [t.panelBg, t.hairline, t.textMuted, false, false, null],
  ghost: (t) => [null, t.hairline, t.textMuted, false, false, null],
  muted: (t) => [t.cardBg, t.hairline, t.textDim, false, false, null],
  'panel-dim': (t) => [t.panelBg, t.hairline, t.textDim, true, false, t.cyanFill],
};
const COMPACT_HOVERS: Readonly<Record<CompactButtonTone, (t: UiTokens) => HoverFn>> = {
  default: (t) => (s) => s.bg(t.hoverBg).text_color(t.text),
  danger: (t) => (s) => s.bg(t.hoverBg),
  gold: (t) => (s) => s.bg(t.hoverBg),
  quiet: (t) => (s) => s.border_color(t.borderStrong).bg(t.hoverBg).text_color(t.text),
  ghost: (t) => (s) => s.border_color(t.borderStrong).text_color(t.text),
  muted: (t) => (s) => s.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text),
  'panel-dim': (t) => (s) => s.border_color(t.cyan).text_color(t.cyan).bg(t.cyanFill),
};
const COMPACT_SIZES: Readonly<Record<CompactButtonSize, readonly [number, number, number]>> = {
  mini: [S.s5, S.s1, T.mini],
  tag: [S.s5, S.s1, T.tag],
  xs: [S.s8, S.s2, T.caption],
  sm: [S.s8, S.s3, T.caption],
  md: [S.s8, S.s3, T.compact],
};
const CHIP_TONES: Readonly<
  Record<ChipButtonTone, (t: UiTokens) => readonly [OC, Color, Color, Color]>
> = {
  default: (t) => [t.cardBg, t.hairline, t.link, t.hoverBg],
  attention: (t) => [t.cardBg, t.blocked, t.link, t.hoverBg],
  quiet: (t) => [t.panelBg, t.borderStrong, t.cyanMuted, t.cyanFill],
  ghost: (t) => [null, t.borderStrong, t.cyanMuted, t.cyanFill],
  dense: (t) => [t.panelDenseBg, t.hairline, t.link, t.hoverBg],
};
const CHIP_SIZES: Readonly<Record<ChipButtonSize, ChipSize>> = {
  xs: [false, S.s6, S.s2, null, false, S.s0, T.caption, false],
  pill: [false, S.s5, null, C.chipH, true, S.s0, T.caption, true],
  sm: [false, S.s7, S.s2, null, false, S.s0, T.caption, true],
  md: [true, S.s10, S.s5, null, false, S.s6, T.body, true],
};
const LINK_TONES: Readonly<Record<LinkButtonTone, (t: UiTokens) => Color>> = {
  default: (t) => t.link,
  violet: (t) => t.discrepancy,
  muted: (t) => t.textMuted,
};
const LINK_SIZES: Readonly<Record<LinkButtonSize, number>> = {
  xs: T.caption,
  sm: T.compact,
  md: T.body,
};
