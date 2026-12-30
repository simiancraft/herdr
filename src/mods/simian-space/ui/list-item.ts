import { h_flex, v_flex } from 'gpui-base';
import type { Color, Context, NativeElement, Role } from 'gpui-kit';
import { applyKeyboardFocusMark } from './focus.ts';
import type { UiTokens } from './tokens.ts';
import { OPACITY, RULE, SPACE } from './tokens.ts';

export type ListItemKind = 'compact' | 'default' | 'card';

export type ListItemTone =
  | 'neutral'
  | 'cyan'
  | 'working'
  | 'blocked'
  | 'done'
  | 'error'
  | 'decision'
  | 'family'
  | 'discrepancy'
  | 'flag'
  | 'paused';

export type ListItemSurface = 'card' | 'plain' | 'tinted';

export type ListItemAccentBar = boolean | 'reserve';

export interface ListItemOptions {
  /** Stable element id for selection, tooltips, and focus targeting. */
  readonly id?: string | undefined;
  /** Row layout density: `'compact'` single-line, `'default'` two-line metadata row, or `'card'` stacked card row. Defaults to `'default'`. */
  readonly kind?: ListItemKind | undefined;
  /** Semantic accent tone used for the left accent bar and tinted surface. Defaults to `'neutral'`. */
  readonly tone?: ListItemTone | undefined;
  /** Resting surface style: `'card'` elevated fill, `'plain'` transparent row, or `'tinted'` tone fill. Defaults to `'card'`. */
  readonly surface?: ListItemSurface | undefined;
  /** Left accent bar: `true` draws the tone accent, `'reserve'` keeps a transparent gutter when unselected. */
  readonly accentBar?: ListItemAccentBar | undefined;
  /** Draws a hairline bottom border on the row when true. */
  readonly divider?: boolean | undefined;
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
  /** Enables pointer cursor and hover styling without attaching an `on_click` handler (for rows inside `virtualList`). */
  readonly interactive?: boolean | undefined;
  /** Tooltip text attached to the row, including when disabled to explain why. */
  readonly tooltip?: string | undefined;
  /** Row activation handler; propagation is stopped automatically and inner actions in `trailingZone` / `actionZone` never trigger it. */
  readonly onClick?: ((cx: Context) => void) | undefined;
  /** Leading glyph, icon, code tag, or status badge positioned before the title. */
  readonly leadingZone?: NativeElement | null | undefined;
  /** Primary title element for the row. */
  readonly titleZone: NativeElement;
  /** Secondary line or body copy; sits inline in `'compact'`, under the title in `'default'`, and below metadata in `'card'`. */
  readonly subtitleZone?: NativeElement | null | undefined;
  /** Passive metadata slot (timestamps, counts, location lines, or click-through indicators). */
  readonly metaZone?: NativeElement | null | undefined;
  /** Right-aligned slot; isolates click propagation when the row has `onClick` so nested controls never activate the row. */
  readonly trailingZone?: NativeElement | null | undefined;
  /** Action strip slot (inline on `'compact'`/`'default'`, footer on `'card'`); isolates click propagation so inner buttons never activate the row. */
  readonly actionZone?: NativeElement | null | undefined;
}

interface KindLayoutSpec {
  readonly layout: 'row' | 'column';
  readonly padX: number;
  readonly padY: number;
  readonly gap: number;
  readonly headerGap: number;
  readonly contentGap: number;
}

interface TonePalette {
  readonly accent: Color;
  readonly fill: Color;
}

type OpacityState = 'normal' | 'dimmed' | 'disabled';
type AccentMode = 'none' | 'reserve' | 'active';

const KIND_SPEC: Record<ListItemKind, KindLayoutSpec> = {
  compact: {
    layout: 'row',
    padX: SPACE.s8,
    padY: SPACE.s7,
    gap: SPACE.s8,
    headerGap: SPACE.s6,
    contentGap: SPACE.s0,
  },
  default: {
    layout: 'row',
    padX: SPACE.s10,
    padY: SPACE.s8,
    gap: SPACE.s10,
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
};

const TONE_PALETTE: Record<ListItemTone, (t: UiTokens) => TonePalette> = {
  neutral: (t) => ({ accent: t.borderStrong, fill: t.cardBg }),
  cyan: (t) => ({ accent: t.cyan, fill: t.cyanFill }),
  working: (t) => ({ accent: t.working, fill: t.workingFill }),
  blocked: (t) => ({ accent: t.blocked, fill: t.blockedFill }),
  done: (t) => ({ accent: t.done, fill: t.doneFill }),
  error: (t) => ({ accent: t.error, fill: t.errorFill }),
  decision: (t) => ({ accent: t.decision, fill: t.decisionFill }),
  family: (t) => ({ accent: t.familyHighlight, fill: t.familyFill }),
  discrepancy: (t) => ({ accent: t.discrepancy, fill: t.discrepancyFill }),
  flag: (t) => ({ accent: t.cardFlag, fill: t.cardFlagFill }),
  paused: (t) => ({ accent: t.paused, fill: t.pausedFill }),
};

const SURFACE_BG: Record<ListItemSurface, (t: UiTokens, palette: TonePalette) => Color | null> = {
  card: (t) => t.cardBg,
  plain: () => null,
  tinted: (_t, palette) => palette.fill,
};

const OPACITY_BY_STATE: Record<OpacityState, number | null> = {
  normal: null,
  dimmed: OPACITY.mutedRow,
  disabled: OPACITY.disabledIcon,
};

/**
 * Domain-free list item primitive supporting compact single-line rows, default two-line
 * metadata rows, and stacked card rows. Independent visual axes compose via closed tables,
 * and click isolation guarantees actions inside `trailingZone` or `actionZone` never
 * activate the surrounding row.
 */
export function listItem(t: UiTokens, options: ListItemOptions): NativeElement {
  const kind: ListItemKind = options.kind ?? 'default';
  const tone: ListItemTone = options.tone ?? 'neutral';
  const surface: ListItemSurface = options.surface ?? 'card';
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

  let root = spec.layout === 'column' ? v_flex() : h_flex();
  root = root.w_full().px(spec.padX).gap(spec.gap);

  if (options.id !== undefined && options.id.length > 0) {
    root = root.id(options.id);
  }

  if (options.height !== undefined) {
    root = root.h(options.height).flex_none();
    if (spec.layout === 'column') {
      root = root.justify_center();
    }
  } else {
    root = root.py(spec.padY);
  }

  if (spec.layout === 'row') {
    root = root.items_center().justify_between();
  }

  const restingBg = selected ? t.cyanFill : SURFACE_BG[surface](t, palette);
  if (restingBg !== null) {
    root = root.bg(restingBg);
  }

  if (options.divider === true) {
    root = root.border_b(RULE.hairline).border_color(t.hairline);
  }

  const accentColor = resolveAccentBarColor(t, tone, palette, options.accentBar, selected);
  if (accentColor !== null) {
    root = root.border_l(RULE.accent).border_color(accentColor);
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
    root = root
      .cursor_pointer()
      .hover((style) => (selected ? style.bg(t.cyanFill) : style.bg(t.hoverBg)));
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

const ZONE_MOUNTER: Record<ListItemKind, ZoneMounter> = {
  compact: (root, spec, options, isolateInnerClicks) => {
    const leading = options.leadingZone ?? null;
    const subtitle = options.subtitleZone ?? null;
    let leftCluster = h_flex().flex_1().min_w(SPACE.s0).items_center().gap(spec.headerGap);
    if (leading !== null) {
      leftCluster = leftCluster.child(leading);
    }
    leftCluster = leftCluster.child(options.titleZone);
    if (subtitle !== null) {
      leftCluster = leftCluster.child(subtitle);
    }
    return appendRowTrailing(root.child(leftCluster), spec, options, isolateInnerClicks);
  },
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
};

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
