import { h_flex, v_flex } from 'gpui-base';
import type { Color, Context, NativeElement, Role } from 'gpui-kit';
import { div } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { HEADING_FONT, OPACITY, RULE, SPACE, TEXT_SIZE } from './tokens.ts';

export type ListItemKind =
  | 'compact'
  | 'row'
  | 'inset'
  | 'tight'
  | 'inline'
  | 'text'
  | 'default'
  | 'stacked'
  | 'compact-stacked'
  | 'lane'
  | 'card'
  | 'cells'
  | 'strip';

export type ListItemTone =
  'neutral' | 'muted' | 'link' | 'warning' | 'error' | 'gold' | 'violet' | 'rose' | 'slate';

export type ListItemSurface = 'card' | 'panel' | 'plain' | 'tinted';
export type ListItemTextTone = 'primary' | 'muted' | 'dim';
export type ListItemHoverTextTone = 'accent';
export type ListItemAccentBar = boolean | 'reserve';

export interface ListItemOptions {
  readonly id?: string | undefined;
  readonly kind?: ListItemKind | undefined;
  readonly tone?: ListItemTone | undefined;
  readonly surface?: ListItemSurface | undefined;
  readonly accentBar?: ListItemAccentBar | undefined;
  readonly divider?: boolean | undefined;
  readonly fullWidth?: boolean | undefined;
  readonly fillHeight?: boolean | undefined;
  readonly paddingX?: number | undefined;
  readonly marginTop?: number | undefined;
  readonly gap?: number | null | undefined;
  readonly selected?: boolean | undefined;
  readonly dimmed?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly ariaRole?: Role | undefined;
  readonly height?: number | undefined;
  readonly textSize?: number | undefined;
  readonly textTone?: ListItemTextTone | undefined;
  readonly hoverTextTone?: ListItemHoverTextTone | undefined;
  readonly interactive?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly onClick?: ((cx: Context) => void) | undefined;
  readonly leadingZone?: NativeElement | null | undefined;
  readonly cellZones?: readonly NativeElement[] | undefined;
  readonly titleZone: NativeElement | string;
  readonly subtitleZone?: NativeElement | null | undefined;
  readonly metaZone?: NativeElement | null | undefined;
  readonly trailingZone?: NativeElement | null | undefined;
  readonly actionZone?: NativeElement | null | undefined;
}

/**
 * Domain-free list item primitive supporting compact single-line rows, default two-line
 * metadata rows, stacked rows, multi-cell rows, and card rows. Independent visual axes compose
 * via closed tables, and click isolation guarantees actions inside `trailingZone` or `actionZone`
 * never activate the surrounding row.
 */
export function listItem(t: UiTokens, options: ListItemOptions): NativeElement {
  const tone: ListItemTone = options.tone ?? 'neutral';
  const spec = KIND_SPEC[options.kind ?? 'default'];
  const palette = TONE_PALETTE[tone](t);
  const selected = options.selected === true;
  const dimmed = options.dimmed === true;
  const disabled = options.disabled === true;
  const hasClick = !disabled && options.onClick !== undefined;
  const isInteractive =
    !disabled && (options.onClick !== undefined || options.interactive === true);

  let root = spec.root();
  if (options.id !== undefined && options.id.length > 0) root = root.id(options.id);
  if (options.fullWidth !== false) root = root.w_full();
  if (options.marginTop !== undefined) root = root.mt(options.marginTop);
  root = spec.applyLayout(root, options, options.fillHeight === true);

  const restingBg = selected ? t.cyanFill : SURFACE_BG[options.surface ?? 'card'](t, palette);
  if (restingBg !== null) root = root.bg(restingBg);
  if (options.textSize !== undefined) root = root.text_size(options.textSize);
  if (options.textTone !== undefined) root = root.text_color(TEXT_TONE_COLOR[options.textTone](t));
  if (options.divider === true) root = root.border_b(RULE.hairline).border_color(t.hairline);

  const accentColor = resolveAccentBarColor(t, tone, palette, options.accentBar, selected);
  if (accentColor !== null) root = root.border_l(RULE.accent).border_color(accentColor);
  if (spec.applyType !== undefined) root = spec.applyType(root, t);

  const opacity = OPACITY_BY_STATE[disabled ? 'disabled' : dimmed ? 'dimmed' : 'normal'];
  if (opacity !== null) root = root.opacity(opacity);
  if (options.tooltip !== undefined && options.tooltip.length > 0) {
    root = root.tooltip(options.tooltip);
  }

  if (isInteractive) {
    const hoverText =
      options.hoverTextTone !== undefined ? HOVER_TEXT_TONE_COLOR[options.hoverTextTone](t) : null;
    root = root.cursor_pointer().hover((style) => {
      const next = selected ? style.bg(t.cyanFill) : style.bg(t.hoverBg);
      return hoverText !== null ? next.text_color(hoverText) : next;
    });
  }

  if (hasClick && options.onClick !== undefined) {
    const onRowClick = options.onClick;
    root = onPressClick(
      root,
      options.id ?? `list-item:${options.kind}:${options.tooltip ?? ''}`,
      (_event, cx) => onRowClick(cx),
    );
  }

  root = spec.mount(root, options, hasClick);
  return applyKeyboardFocusMark(root, t, options.focused === true, options.ariaRole ?? 'list_item');
}

type LayoutApplier = (el: NativeElement, opts: ListItemOptions, fill: boolean) => NativeElement;
type ZoneMounter = (root: NativeElement, opts: ListItemOptions, isolate: boolean) => NativeElement;

interface KindSpec {
  readonly root: () => NativeElement;
  readonly applyLayout: LayoutApplier;
  readonly applyType?: (el: NativeElement, t: UiTokens) => NativeElement;
  readonly mount: ZoneMounter;
}

interface TonePalette {
  readonly accent: Color;
  readonly fill: Color;
}

type OpacityState = 'normal' | 'dimmed' | 'disabled';
type AccentMode = 'none' | 'reserve' | 'active';

const KIND_SPEC: Record<ListItemKind, KindSpec> = {
  compact: kindSpec(h_flex, rowGap(SPACE.s8, SPACE.s7, SPACE.s8), inlineRow(SPACE.s6)),
  row: kindSpec(h_flex, rowGap(SPACE.s8, SPACE.s8, SPACE.s0), inlineRow(SPACE.s6)),
  inset: kindSpec(h_flex, rowJustify(SPACE.s8, SPACE.s7, SPACE.s8), inlineRow(SPACE.s6)),
  tight: kindSpec(h_flex, rowJustify(SPACE.s8, SPACE.s6, SPACE.s8), inlineRow(SPACE.s6)),
  inline: {
    root: h_flex,
    applyLayout: rowItems(SPACE.s4, SPACE.s8),
    applyType: (el) => el.text_size(TEXT_SIZE.compact),
    mount: inlineRow(SPACE.s5),
  },
  text: {
    root: div,
    applyLayout: boxLayout(SPACE.s8, SPACE.s6),
    applyType: (el, t) => el.text_size(TEXT_SIZE.body).text_color(t.textMuted),
    mount: (root, opts) => root.child(opts.titleZone),
  },
  default: kindSpec(h_flex, rowGap(SPACE.s10, SPACE.s8, SPACE.s10), mountDefaultRow),
  stacked: kindSpec(v_flex, colLayout(SPACE.s8, SPACE.s7, SPACE.s4), mountDirectColumn),
  'compact-stacked': kindSpec(v_flex, colLayout(SPACE.s8, SPACE.s6, SPACE.s2), mountDirectColumn),
  lane: kindSpec(v_flex, colLayout(SPACE.s9, SPACE.s0, SPACE.s3), mountDirectColumn),
  card: kindSpec(v_flex, colLayout(SPACE.s11, SPACE.s11, SPACE.s6), mountCardRow),
  cells: kindSpec(h_flex, rowGapItems(SPACE.s12, SPACE.s12), mountCells),
  strip: kindSpec(h_flex, applyStripLayout, mountStrip),
};

const TONE_PALETTE: Record<ListItemTone, (t: UiTokens) => TonePalette> = {
  neutral: (t) => ({ accent: t.borderStrong, fill: t.cardBg }),
  muted: (t) => ({ accent: t.hairline, fill: t.cardBg }),
  link: (t) => ({ accent: t.link, fill: t.cardBg }),
  warning: (t) => ({ accent: t.blocked, fill: t.blockedFill }),
  error: (t) => ({ accent: t.error, fill: t.errorFill }),
  gold: (t) => ({ accent: t.familyHighlight, fill: t.familyFill }),
  violet: (t) => ({ accent: t.discrepancy, fill: t.discrepancyFill }),
  rose: (t) => ({ accent: t.cardFlag, fill: t.cardFlagFill }),
  slate: (t) => ({ accent: t.paused, fill: t.pausedFill }),
};

const SURFACE_BG: Record<ListItemSurface, (t: UiTokens, palette: TonePalette) => Color | null> = {
  card: (t) => t.cardBg,
  panel: (t) => t.panelBg,
  plain: () => null,
  tinted: (_t, palette) => palette.fill,
};

const TEXT_TONE_COLOR: Record<ListItemTextTone, (t: UiTokens) => Color> = {
  primary: (t) => t.text,
  muted: (t) => t.textMuted,
  dim: (t) => t.textDim,
};

const HOVER_TEXT_TONE_COLOR: Record<ListItemHoverTextTone, (t: UiTokens) => Color> = {
  accent: (t) => t.cyan,
};

const OPACITY_BY_STATE: Record<OpacityState, number | null> = {
  normal: null,
  dimmed: OPACITY.mutedRow,
  disabled: OPACITY.disabledIcon,
};

function kindSpec(
  root: () => NativeElement,
  applyLayout: LayoutApplier,
  mount: ZoneMounter,
): KindSpec {
  return { root, applyLayout, mount };
}

function applyHeightAndPad(
  el: NativeElement,
  opts: ListItemOptions,
  fill: boolean,
  padX: number,
  padY: number,
  centerOnHeight = false,
): NativeElement {
  let next = el;
  if (opts.height !== undefined) {
    next = next.h(opts.height).flex_none();
    if (centerOnHeight) next = next.justify_center();
  } else if (fill) {
    next = next.flex_1().justify_center();
  }
  next = next.px(opts.paddingX ?? padX);
  return opts.height === undefined && !fill && padY > SPACE.s0 ? next.py(padY) : next;
}

function applyGap(el: NativeElement, opts: ListItemOptions, defaultGap: number): NativeElement {
  const gap = opts.gap === undefined ? defaultGap : opts.gap;
  return gap !== null && gap > SPACE.s0 ? el.gap(gap) : el;
}

function rowGap(padX: number, padY: number, gap: number): LayoutApplier {
  return (el, opts, fill) =>
    applyGap(applyHeightAndPad(el, opts, fill, padX, padY), opts, gap)
      .justify_between()
      .items_center();
}

function rowJustify(padX: number, padY: number, gap: number): LayoutApplier {
  return (el, opts, fill) =>
    applyGap(
      applyHeightAndPad(el, opts, fill, padX, padY).justify_between().items_center(),
      opts,
      gap,
    );
}

function rowItems(padX: number, gap: number): LayoutApplier {
  return (el, opts, fill) =>
    applyGap(
      applyHeightAndPad(el, opts, fill, padX, SPACE.s0).items_center().justify_between(),
      opts,
      gap,
    );
}

function rowGapItems(padX: number, gap: number): LayoutApplier {
  return (el, opts, fill) =>
    applyGap(applyHeightAndPad(el, opts, fill, padX, SPACE.s0), opts, gap).items_center();
}

function applyStripLayout(el: NativeElement, opts: ListItemOptions, fill: boolean): NativeElement {
  const sized =
    opts.height !== undefined ? el.h(opts.height) : fill ? el.flex_1().justify_center() : el;
  return applyGap(sized.items_center(), opts, SPACE.s7).px(opts.paddingX ?? SPACE.s7);
}

function boxLayout(padX: number, padY: number): LayoutApplier {
  return (el, opts, fill) =>
    applyGap(applyHeightAndPad(el, opts, fill, padX, padY), opts, SPACE.s0);
}

function colLayout(padX: number, padY: number, gap: number): LayoutApplier {
  return (el, opts, fill) =>
    applyGap(applyHeightAndPad(el, opts, fill, padX, padY, true), opts, gap);
}

function resolveAccentBarColor(
  t: UiTokens,
  tone: ListItemTone,
  palette: TonePalette,
  accentBar: ListItemAccentBar | undefined,
  selected: boolean,
): Color | null {
  const mode: AccentMode =
    accentBar === true ? 'active' : accentBar === 'reserve' ? 'reserve' : 'none';
  if (selected) return mode === 'active' && tone !== 'neutral' ? palette.accent : t.cyan;
  const unselected: Record<AccentMode, Color | null> = {
    none: null,
    reserve: t.transparent,
    active: palette.accent,
  };
  return unselected[mode];
}

function stopProp(_event: unknown, cx: Context): void {
  cx.stop_propagation();
}

function isolateZoneClick(zone: NativeElement, isolate: boolean): NativeElement {
  const wrapper = h_flex().flex_none().items_center().child(zone);
  return isolate ? wrapper.on_click(stopProp) : wrapper;
}

function inlineRow(headerGap: number): ZoneMounter {
  return (root, opts, isolate) => {
    const leading = opts.leadingZone ?? null;
    const subtitle = opts.subtitleZone?.font_family(HEADING_FONT) ?? null;
    let next: NativeElement;
    if (leading === null && subtitle === null) {
      next = root.child(opts.titleZone);
    } else {
      let left = h_flex().flex_1().min_w(SPACE.s0).items_center().gap(headerGap);
      if (leading !== null) left = left.child(leading);
      left = left.child(opts.titleZone);
      if (subtitle !== null) left = left.child(subtitle);
      next = root.child(left);
    }
    return appendRowTrailing(next, headerGap, opts, isolate);
  };
}

function mountDefaultRow(
  root: NativeElement,
  opts: ListItemOptions,
  isolate: boolean,
): NativeElement {
  const leading = opts.leadingZone ?? null;
  const subtitle = opts.subtitleZone?.font_family(HEADING_FONT) ?? null;
  let stack = v_flex().flex_1().min_w(SPACE.s0).gap(SPACE.s2).child(opts.titleZone);
  if (subtitle !== null) stack = stack.child(subtitle);
  let left = h_flex().flex_1().min_w(SPACE.s0).items_center().gap(SPACE.s6);
  if (leading !== null) left = left.child(leading);
  return appendRowTrailing(root.child(left.child(stack)), SPACE.s6, opts, isolate);
}

function mountDirectColumn(
  root: NativeElement,
  opts: ListItemOptions,
  isolate: boolean,
): NativeElement {
  const meta = opts.metaZone ?? null;
  const subtitle = opts.subtitleZone?.font_family(HEADING_FONT) ?? null;
  const trailing = opts.trailingZone ?? null;
  const action = opts.actionZone ?? null;
  let next = root.child(opts.titleZone);
  if (meta !== null) next = next.child(meta);
  if (subtitle !== null) next = next.child(subtitle);
  if (trailing !== null) next = next.child(isolateZoneClick(trailing, isolate));
  if (action !== null) next = next.child(isolateZoneClick(action, isolate));
  return next;
}

function mountCardRow(root: NativeElement, opts: ListItemOptions, isolate: boolean): NativeElement {
  const leading = opts.leadingZone ?? null;
  const subtitle = opts.subtitleZone?.font_family(HEADING_FONT) ?? null;
  const meta = opts.metaZone ?? null;
  const trailing = opts.trailingZone ?? null;
  const action = opts.actionZone ?? null;

  let headerLeft = h_flex().flex_1().min_w(SPACE.s0).items_center().gap(SPACE.s8);
  if (leading !== null) headerLeft = headerLeft.child(leading);
  let headerRow = h_flex()
    .w_full()
    .items_center()
    .justify_between()
    .gap(SPACE.s8)
    .child(headerLeft.child(opts.titleZone));
  if (trailing !== null) headerRow = headerRow.child(isolateZoneClick(trailing, isolate));

  let next = root.child(headerRow);
  if (meta !== null) next = next.child(meta);
  if (subtitle !== null) next = next.child(subtitle);
  if (action !== null) {
    const actionRow = h_flex().w_full().items_center().pt(SPACE.s2).child(action);
    next = next.child(isolate ? actionRow.on_click(stopProp) : actionRow);
  }
  return next;
}

function mountCells(root: NativeElement, opts: ListItemOptions): NativeElement {
  let next = root.child(opts.titleZone);
  if (opts.cellZones !== undefined) {
    for (const cell of opts.cellZones) next = next.child(cell);
  }
  return next;
}

function mountStrip(root: NativeElement, opts: ListItemOptions): NativeElement {
  let next = root.child(opts.titleZone);
  if (opts.metaZone !== undefined) {
    const meta = opts.metaZone;
    next = next.when(meta !== null, (el) => (meta !== null ? el.child(meta) : el));
  }
  if (opts.cellZones !== undefined) {
    for (const cell of opts.cellZones) next = next.child(cell);
  }
  return next;
}

function appendRowTrailing(
  root: NativeElement,
  headerGap: number,
  opts: ListItemOptions,
  isolate: boolean,
): NativeElement {
  const meta = opts.metaZone ?? null;
  const trailing = opts.trailingZone ?? null;
  const action = opts.actionZone ?? null;
  if (meta === null && trailing === null && action === null) return root;
  if (meta !== null && trailing === null && action === null) return root.child(meta);

  let right = h_flex().flex_none().items_center().gap(headerGap);
  if (meta !== null) right = right.child(meta);
  if (trailing !== null) right = right.child(isolateZoneClick(trailing, isolate));
  if (action !== null) right = right.child(isolateZoneClick(action, isolate));
  return root.child(right);
}
