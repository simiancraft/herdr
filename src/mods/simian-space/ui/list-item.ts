import { h_flex, v_flex } from 'gpui-base';
import type { Color, Context, NativeElement, Role } from 'gpui-kit';
import { div } from 'gpui-kit';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { OPACITY, RULE, SPACE, TEXT_SIZE } from './tokens.ts';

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
  | 'neutral'
  | 'muted'
  | 'cyan'
  | 'link'
  | 'success'
  | 'warning'
  | 'info'
  | 'danger'
  | 'amber'
  | 'gold'
  | 'violet'
  | 'rose'
  | 'slate';

export type ListItemSurface = 'card' | 'panel' | 'plain' | 'tinted';

export type ListItemTextTone = 'primary' | 'muted' | 'dim';

export type ListItemHoverTextTone = 'accent';

export type ListItemAccentBar = boolean | 'reserve';

export interface ListItemOptions {
  /** Stable element id for selection, tooltips, and focus targeting. */
  readonly id?: string | undefined;
  /** Row layout density: `'compact'`, `'row'`, `'default'`, `'stacked'`, `'compact-stacked'`, `'lane'`, `'card'`, or `'cells'`. Defaults to `'default'`. */
  readonly kind?: ListItemKind | undefined;
  /** Semantic accent tone used for the left accent bar and tinted surface. Defaults to `'neutral'`. */
  readonly tone?: ListItemTone | undefined;
  /** Resting surface style: `'card'` elevated fill, `'plain'` transparent row, or `'tinted'` tone fill. Defaults to `'card'`. */
  readonly surface?: ListItemSurface | undefined;
  /** Left accent bar: `true` draws the tone accent, `'reserve'` keeps a transparent gutter when unselected. */
  readonly accentBar?: ListItemAccentBar | undefined;
  /** Draws a hairline bottom border on the row when true. */
  readonly divider?: boolean | undefined;
  /** Sets `.w_full()` on the row when true. Defaults to `true`. */
  readonly fullWidth?: boolean | undefined;
  /** Expands vertically with `flex_1().justify_center()` inside a fixed-height outer slot. */
  readonly fillHeight?: boolean | undefined;
  /** Overrides the kind's default horizontal padding. */
  readonly paddingX?: number | undefined;
  /** Optional top margin in pixels when rows sit directly in a stacked section. */
  readonly marginTop?: number | undefined;
  /** Overrides the kind's default gap (`null` omits `.gap()`). */
  readonly gap?: number | null | undefined;
  /** Marks the row as actively selected with cyan fill and accent while preserving explicit non-neutral alert bars. */
  readonly selected?: boolean | undefined;
  /** Reduces row opacity for de-emphasized rows without disabling interaction. */
  readonly dimmed?: boolean | undefined;
  /** Suppresses pointer cursor, hover styling, and click activation while keeping tooltips readable. */
  readonly disabled?: boolean | undefined;
  /** Attaches the inset keyboard focus mark and active-descendant announcement. */
  readonly focused?: boolean | undefined;
  /** Accessibility role announced when keyboard-focused. Defaults to `'list_item'`. */
  readonly ariaRole?: Role | undefined;
  /** Definite row height in pixels (for virtualized or fixed-height rows). */
  readonly height?: number | undefined;
  /** Optional root text size token applied directly to the row container. */
  readonly textSize?: number | undefined;
  /** Optional root text tone applied directly to the row container. */
  readonly textTone?: ListItemTextTone | undefined;
  /** Optional text highlight tone applied inside the interactive hover state. */
  readonly hoverTextTone?: ListItemHoverTextTone | undefined;
  /** Enables pointer cursor and hover styling without attaching an `on_click` handler (for rows inside `virtualList`). */
  readonly interactive?: boolean | undefined;
  /** Tooltip text attached to the row, including when disabled to explain why. */
  readonly tooltip?: string | undefined;
  /** Row activation handler; propagation is stopped automatically and inner actions in `trailingZone` / `actionZone` never trigger it. */
  readonly onClick?: ((cx: Context) => void) | undefined;
  /** Leading glyph, icon, code tag, or status badge positioned before the title. */
  readonly leadingZone?: NativeElement | null | undefined;
  /** Additional sibling cell elements mounted directly on `'cells'` rows after `titleZone`. */
  readonly cellZones?: readonly NativeElement[] | undefined;
  /** Primary title element or plain text string for the row. */
  readonly titleZone: NativeElement | string;
  /** Secondary line or body copy; sits inline in `'compact'`, under the title in `'default'`, and below metadata in `'card'`. */
  readonly subtitleZone?: NativeElement | null | undefined;
  /** Passive metadata slot (timestamps, counts, location lines, or click-through indicators). */
  readonly metaZone?: NativeElement | null | undefined;
  /** Right-aligned slot; isolates click propagation when the row has `onClick` so nested controls never activate the row. */
  readonly trailingZone?: NativeElement | null | undefined;
  /** Action strip slot (inline on row kinds, footer on `'card'`); isolates click propagation so inner buttons never activate the row. */
  readonly actionZone?: NativeElement | null | undefined;
}

type RowOrder = 'gap-justify-items' | 'justify-items-gap' | 'items-justify-gap' | 'gap-items';

interface KindLayoutSpec {
  readonly layout: 'row' | 'column' | 'box';
  readonly padX: number;
  readonly padY: number;
  readonly gap: number;
  readonly headerGap: number;
  readonly contentGap: number;
  readonly justifyBetween?: boolean | undefined;
  readonly omitFlexNoneOnHeight?: boolean | undefined;
  readonly alignBeforeSpacing?: boolean | undefined;
  readonly rowOrder?: RowOrder | undefined;
  readonly textSize?: number | undefined;
  readonly textTone?: 'muted' | undefined;
}

interface TonePalette {
  readonly accent: Color;
  readonly fill: Color;
}

type OpacityState = 'normal' | 'dimmed' | 'disabled';
type AccentMode = 'none' | 'reserve' | 'active';

/**
 * Domain-free list item primitive supporting compact single-line rows, default two-line
 * metadata rows, stacked rows, multi-cell rows, and card rows. Independent visual axes compose
 * via closed tables, and click isolation guarantees actions inside `trailingZone` or `actionZone`
 * never activate the surrounding row.
 */
export function listItem(t: UiTokens, options: ListItemOptions): NativeElement {
  const kind: ListItemKind = options.kind ?? 'default';
  const tone: ListItemTone = options.tone ?? 'neutral';
  const surface: ListItemSurface = options.surface ?? 'card';
  const fullWidth = options.fullWidth !== false;
  const fillHeight = options.fillHeight === true;
  const selected = options.selected === true;
  const dimmed = options.dimmed === true;
  const disabled = options.disabled === true;
  const focused = options.focused === true;
  const ariaRole: Role = options.ariaRole ?? 'list_item';
  const spec = KIND_SPEC[kind];
  const palette = TONE_PALETTE[tone](t);

  const hasClickHandler = !disabled && options.onClick !== undefined;
  const isInteractive =
    !disabled && (options.onClick !== undefined || options.interactive === true);

  const baseRoot = spec.layout === 'column' ? v_flex() : spec.layout === 'box' ? div() : h_flex();

  if (options.id !== undefined && options.id.length > 0) {
    baseRoot.id(options.id);
  }

  if (fullWidth) {
    baseRoot.w_full();
  }

  if (options.marginTop !== undefined) {
    baseRoot.mt(options.marginTop);
  }

  let root: NativeElement = baseRoot;

  if (options.height !== undefined) {
    root = root.h(options.height);
    if (spec.omitFlexNoneOnHeight !== true) {
      root = root.flex_none();
    }
    if (spec.layout === 'column') {
      root = root.justify_center();
    }
  } else if (fillHeight) {
    root = root.flex_1().justify_center();
  }

  root = applyBoxSpacingAndAlignment(root, spec, options, fillHeight);

  const restingBg = selected ? t.cyanFill : SURFACE_BG[surface](t, palette);
  if (restingBg !== null) {
    root = root.bg(restingBg);
  }

  if (options.textSize !== undefined) {
    root = root.text_size(options.textSize);
  }

  if (options.textTone !== undefined) {
    root = root.text_color(TEXT_TONE_COLOR[options.textTone](t));
  }

  if (options.divider === true) {
    root = root.border_b(RULE.hairline).border_color(t.hairline);
  }

  const accentColor = resolveAccentBarColor(t, tone, palette, options.accentBar, selected);
  if (accentColor !== null) {
    root = root.border_l(RULE.accent).border_color(accentColor);
  }

  if (spec.textSize !== undefined) {
    root = root.text_size(spec.textSize);
  }
  if (spec.textTone === 'muted') {
    root = root.text_color(t.textMuted);
  }

  const opacityState: OpacityState = disabled ? 'disabled' : dimmed ? 'dimmed' : 'normal';
  const opacity = OPACITY_BY_STATE[opacityState];
  if (opacity !== null) {
    root = root.opacity(opacity);
  }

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

  if (hasClickHandler && options.onClick !== undefined) {
    const onRowClick = options.onClick;
    root = root.on_click((_event, cx) => {
      cx.stop_propagation();
      onRowClick(cx);
    });
  }

  root = ZONE_MOUNTER[kind](root, spec, options, hasClickHandler);

  return applyKeyboardFocusMark(root, t, focused, ariaRole);
}

const KIND_SPEC: Record<ListItemKind, KindLayoutSpec> = {
  compact: {
    layout: 'row',
    padX: SPACE.s8,
    padY: SPACE.s7,
    gap: SPACE.s8,
    headerGap: SPACE.s6,
    contentGap: SPACE.s0,
  },
  row: {
    layout: 'row',
    padX: SPACE.s8,
    padY: SPACE.s8,
    gap: SPACE.s0,
    headerGap: SPACE.s6,
    contentGap: SPACE.s2,
  },
  inset: {
    layout: 'row',
    padX: SPACE.s8,
    padY: SPACE.s7,
    gap: SPACE.s8,
    headerGap: SPACE.s6,
    contentGap: SPACE.s0,
    rowOrder: 'justify-items-gap',
  },
  tight: {
    layout: 'row',
    padX: SPACE.s8,
    padY: SPACE.s6,
    gap: SPACE.s8,
    headerGap: SPACE.s6,
    contentGap: SPACE.s0,
    rowOrder: 'justify-items-gap',
  },
  inline: {
    layout: 'row',
    padX: SPACE.s4,
    padY: SPACE.s0,
    gap: SPACE.s8,
    headerGap: SPACE.s5,
    contentGap: SPACE.s0,
    rowOrder: 'items-justify-gap',
    textSize: TEXT_SIZE.compact,
  },
  text: {
    layout: 'box',
    padX: SPACE.s8,
    padY: SPACE.s6,
    gap: SPACE.s0,
    headerGap: SPACE.s0,
    contentGap: SPACE.s0,
    textSize: TEXT_SIZE.body,
    textTone: 'muted',
  },
  default: {
    layout: 'row',
    padX: SPACE.s10,
    padY: SPACE.s8,
    gap: SPACE.s10,
    headerGap: SPACE.s6,
    contentGap: SPACE.s2,
  },
  stacked: {
    layout: 'column',
    padX: SPACE.s8,
    padY: SPACE.s7,
    gap: SPACE.s4,
    headerGap: SPACE.s6,
    contentGap: SPACE.s2,
  },
  'compact-stacked': {
    layout: 'column',
    padX: SPACE.s8,
    padY: SPACE.s6,
    gap: SPACE.s2,
    headerGap: SPACE.s6,
    contentGap: SPACE.s2,
  },
  lane: {
    layout: 'column',
    padX: SPACE.s9,
    padY: SPACE.s0,
    gap: SPACE.s3,
    headerGap: SPACE.s6,
    contentGap: SPACE.s2,
  },
  card: {
    layout: 'column',
    padX: SPACE.s11,
    padY: SPACE.s11,
    gap: SPACE.s6,
    headerGap: SPACE.s8,
    contentGap: SPACE.s3,
  },
  cells: {
    layout: 'row',
    padX: SPACE.s12,
    padY: SPACE.s0,
    gap: SPACE.s12,
    headerGap: SPACE.s6,
    contentGap: SPACE.s0,
    rowOrder: 'gap-items',
  },
  strip: {
    layout: 'row',
    padX: SPACE.s7,
    padY: SPACE.s0,
    gap: SPACE.s7,
    headerGap: SPACE.s6,
    contentGap: SPACE.s0,
    justifyBetween: false,
    omitFlexNoneOnHeight: true,
    alignBeforeSpacing: true,
  },
};

const TONE_PALETTE: Record<ListItemTone, (t: UiTokens) => TonePalette> = {
  neutral: (t) => ({ accent: t.borderStrong, fill: t.cardBg }),
  muted: (t) => ({ accent: t.hairline, fill: t.cardBg }),
  cyan: (t) => ({ accent: t.cyan, fill: t.cyanFill }),
  link: (t) => ({ accent: t.link, fill: t.cardBg }),
  success: (t) => ({ accent: t.working, fill: t.workingFill }),
  warning: (t) => ({ accent: t.blocked, fill: t.blockedFill }),
  info: (t) => ({ accent: t.done, fill: t.doneFill }),
  danger: (t) => ({ accent: t.error, fill: t.errorFill }),
  amber: (t) => ({ accent: t.decision, fill: t.decisionFill }),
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

function applyBoxSpacingAndAlignment(
  el: NativeElement,
  spec: KindLayoutSpec,
  options: ListItemOptions,
  fillHeight: boolean,
): NativeElement {
  const resolvedGap = options.gap === undefined ? spec.gap : options.gap;
  if (spec.alignBeforeSpacing === true) {
    let next = el.items_center();
    if (resolvedGap !== null && resolvedGap > SPACE.s0) {
      next = next.gap(resolvedGap);
    }
    return next.px(options.paddingX ?? spec.padX);
  }
  let root = el.px(options.paddingX ?? spec.padX);
  if (options.height === undefined && !fillHeight && spec.padY > SPACE.s0) {
    root = root.py(spec.padY);
  }
  if (spec.layout !== 'row') {
    if (resolvedGap !== null && resolvedGap > SPACE.s0) root = root.gap(resolvedGap);
    return root;
  }
  const order: RowOrder =
    spec.rowOrder ?? (spec.justifyBetween === false ? 'gap-items' : 'gap-justify-items');
  if (order === 'justify-items-gap') {
    root = root.justify_between().items_center();
    if (resolvedGap !== null && resolvedGap > SPACE.s0) root = root.gap(resolvedGap);
    return root;
  }
  if (order === 'items-justify-gap') {
    root = root.items_center().justify_between();
    if (resolvedGap !== null && resolvedGap > SPACE.s0) root = root.gap(resolvedGap);
    return root;
  }
  if (resolvedGap !== null && resolvedGap > SPACE.s0) root = root.gap(resolvedGap);
  return order === 'gap-items' ? root.items_center() : root.justify_between().items_center();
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

  if (selected) {
    if (mode === 'active' && tone !== 'neutral') {
      return palette.accent;
    }
    return t.cyan;
  }

  const unselectedByMode: Record<AccentMode, Color | null> = {
    none: null,
    reserve: t.transparent,
    active: palette.accent,
  };
  return unselectedByMode[mode];
}

function isolateZoneClick(zone: NativeElement, isolate: boolean): NativeElement {
  const wrapper = h_flex().flex_none().items_center().child(zone);
  if (!isolate) {
    return wrapper;
  }
  return wrapper.on_click((_event, cx) => {
    cx.stop_propagation();
  });
}

type ZoneMounter = (
  root: NativeElement,
  spec: KindLayoutSpec,
  options: ListItemOptions,
  isolateInnerClicks: boolean,
) => NativeElement;

function mountInlineRow(
  root: NativeElement,
  spec: KindLayoutSpec,
  options: ListItemOptions,
  isolateInnerClicks: boolean,
): NativeElement {
  const leading = options.leadingZone ?? null;
  const subtitle = options.subtitleZone ?? null;
  let next: NativeElement;
  if (leading === null && subtitle === null) {
    next = root.child(options.titleZone);
  } else {
    let leftCluster = h_flex().flex_1().min_w(SPACE.s0).items_center().gap(spec.headerGap);
    if (leading !== null) {
      leftCluster = leftCluster.child(leading);
    }
    leftCluster = leftCluster.child(options.titleZone);
    if (subtitle !== null) {
      leftCluster = leftCluster.child(subtitle);
    }
    next = root.child(leftCluster);
  }
  return appendRowTrailing(next, spec, options, isolateInnerClicks);
}

function mountDirectColumn(
  root: NativeElement,
  _spec: KindLayoutSpec,
  options: ListItemOptions,
  isolateInnerClicks: boolean,
): NativeElement {
  let next = root.child(options.titleZone);
  if (options.metaZone !== undefined && options.metaZone !== null) {
    next = next.child(options.metaZone);
  }
  if (options.subtitleZone !== undefined && options.subtitleZone !== null) {
    next = next.child(options.subtitleZone);
  }
  if (options.trailingZone !== undefined && options.trailingZone !== null) {
    next = next.child(isolateZoneClick(options.trailingZone, isolateInnerClicks));
  }
  if (options.actionZone !== undefined && options.actionZone !== null) {
    next = next.child(isolateZoneClick(options.actionZone, isolateInnerClicks));
  }
  return next;
}

const ZONE_MOUNTER: Record<ListItemKind, ZoneMounter> = {
  compact: mountInlineRow,
  row: mountInlineRow,
  inset: mountInlineRow,
  tight: mountInlineRow,
  inline: mountInlineRow,
  text: (root, _spec, options) => root.child(options.titleZone),
  default: (root, spec, options, isolateInnerClicks) => {
    const leading = options.leadingZone ?? null;
    const subtitle = options.subtitleZone ?? null;
    let textStack = v_flex().flex_1().min_w(SPACE.s0).gap(spec.contentGap).child(options.titleZone);
    if (subtitle !== null) {
      textStack = textStack.child(subtitle);
    }
    let leftCluster = h_flex().flex_1().min_w(SPACE.s0).items_center().gap(spec.headerGap);
    if (leading !== null) {
      leftCluster = leftCluster.child(leading);
    }
    leftCluster = leftCluster.child(textStack);
    return appendRowTrailing(root.child(leftCluster), spec, options, isolateInnerClicks);
  },
  stacked: mountDirectColumn,
  'compact-stacked': mountDirectColumn,
  lane: mountDirectColumn,
  card: (root, spec, options, isolateInnerClicks) => {
    const leading = options.leadingZone ?? null;
    const subtitle = options.subtitleZone ?? null;
    const meta = options.metaZone ?? null;
    const trailing = options.trailingZone ?? null;
    const action = options.actionZone ?? null;

    let headerLeft = h_flex().flex_1().min_w(SPACE.s0).items_center().gap(spec.headerGap);
    if (leading !== null) {
      headerLeft = headerLeft.child(leading);
    }
    headerLeft = headerLeft.child(options.titleZone);

    let headerRow = h_flex()
      .w_full()
      .items_center()
      .justify_between()
      .gap(spec.headerGap)
      .child(headerLeft);
    if (trailing !== null) {
      headerRow = headerRow.child(isolateZoneClick(trailing, isolateInnerClicks));
    }

    let next = root.child(headerRow);
    if (meta !== null) {
      next = next.child(meta);
    }
    if (subtitle !== null) {
      next = next.child(subtitle);
    }
    if (action !== null) {
      let actionRow = h_flex().w_full().items_center().pt(SPACE.s2).child(action);
      if (isolateInnerClicks) {
        actionRow = actionRow.on_click((_event, cx) => {
          cx.stop_propagation();
        });
      }
      next = next.child(actionRow);
    }
    return next;
  },
  cells: mountCells,
  strip: mountStrip,
};

function mountCells(
  root: NativeElement,
  _spec: KindLayoutSpec,
  options: ListItemOptions,
): NativeElement {
  let next = root.child(options.titleZone);
  if (options.cellZones !== undefined) {
    for (const cell of options.cellZones) {
      next = next.child(cell);
    }
  }
  return next;
}

function mountStrip(
  root: NativeElement,
  _spec: KindLayoutSpec,
  options: ListItemOptions,
): NativeElement {
  let next = root.child(options.titleZone);
  if (options.metaZone !== undefined) {
    const meta = options.metaZone;
    next = next.when(meta !== null, (el) => (meta !== null ? el.child(meta) : el));
  }
  if (options.cellZones !== undefined) {
    for (const cell of options.cellZones) {
      next = next.child(cell);
    }
  }
  return next;
}

function appendRowTrailing(
  root: NativeElement,
  spec: KindLayoutSpec,
  options: ListItemOptions,
  isolateInnerClicks: boolean,
): NativeElement {
  const meta = options.metaZone ?? null;
  const trailing = options.trailingZone ?? null;
  const action = options.actionZone ?? null;

  if (meta === null && trailing === null && action === null) {
    return root;
  }

  if (meta !== null && trailing === null && action === null) {
    return root.child(meta);
  }

  let rightCluster = h_flex().flex_none().items_center().gap(spec.headerGap);
  if (meta !== null) {
    rightCluster = rightCluster.child(meta);
  }
  if (trailing !== null) {
    rightCluster = rightCluster.child(isolateZoneClick(trailing, isolateInnerClicks));
  }
  if (action !== null) {
    rightCluster = rightCluster.child(isolateZoneClick(action, isolateInnerClicks));
  }
  return root.child(rightCluster);
}
