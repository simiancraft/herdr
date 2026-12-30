import { h_flex, v_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { applyKeyboardFocusMark } from './focus.ts';
import { tailLine } from './text.ts';
import type { UiTokens } from './tokens.ts';
import { SPACE, TEXT_SIZE } from './tokens.ts';

export type LabelValueVariant = 'row' | 'metric';
export type LabelValueDensity = 'default' | 'compact' | 'plain';

export type LabelValueTone =
  | 'default'
  | 'neutral'
  | 'muted'
  | 'primary'
  | 'cyan'
  | 'link'
  | 'success'
  | 'warning'
  | 'info'
  | 'danger'
  | 'amber';

export type LabelValueTruncate = 'end' | 'start';

export interface LabelValueOptions {
  variant?: LabelValueVariant | undefined;
  density?: LabelValueDensity | undefined;
  label: string;
  value?: string | undefined;
  valueZone?: NativeElement | undefined;
  glyph?: string | undefined;
  accent?: Color | undefined;
  secondary?: string | null | undefined;
  tone?: LabelValueTone | undefined;
  muted?: boolean | undefined;
  semibold?: boolean | undefined;
  truncate?: LabelValueTruncate | undefined;
  id?: string | undefined;
  tooltip?: string | undefined;
  focused?: boolean | undefined;
  onClick?: ((cx: Context) => void) | undefined;
}

const LABEL_VALUE_TONE_COLOR: Record<LabelValueTone, (t: UiTokens) => Color> = {
  default: (t) => t.textMuted,
  neutral: (t) => t.text,
  muted: (t) => t.textDim,
  primary: (t) => t.text,
  cyan: (t) => t.cyan,
  link: (t) => t.link,
  success: (t) => t.working,
  warning: (t) => t.blocked,
  info: (t) => t.done,
  danger: (t) => t.error,
  amber: (t) => t.decision,
};

const METRIC_TONE_COLORS: Record<LabelValueTone, (t: UiTokens) => { glyph: Color; value: Color }> =
  {
    default: (t) => ({ glyph: t.textDim, value: t.text }),
    neutral: (t) => ({ glyph: t.textDim, value: t.text }),
    muted: (t) => ({ glyph: t.textDim, value: t.textDim }),
    primary: (t) => ({ glyph: t.text, value: t.text }),
    cyan: (t) => ({ glyph: t.cyan, value: t.cyan }),
    link: (t) => ({ glyph: t.link, value: t.link }),
    success: (t) => ({ glyph: t.working, value: t.working }),
    warning: (t) => ({ glyph: t.blocked, value: t.blocked }),
    info: (t) => ({ glyph: t.done, value: t.done }),
    danger: (t) => ({ glyph: t.error, value: t.error }),
    amber: (t) => ({ glyph: t.decision, value: t.decision }),
  };

const BUILD_VALUE_TEXT: Record<
  LabelValueTruncate,
  (t: UiTokens, value: string, color: Color) => NativeElement
> = {
  end: (_t, value, color) => div().text_color(color).truncate().child(value),
  start: (t, value, color) => tailLine(t, value, { color }),
};

/**
 * Aligned label/value primitive supporting key-value metadata rows (`variant: 'row'`)
 * and compact glyph-value-label metric readouts (`variant: 'metric'`).
 */
export function labelValue(t: UiTokens, options: LabelValueOptions): NativeElement {
  if (options.variant === 'metric') {
    return renderMetricReadout(t, options);
  }
  return renderMetadataRow(t, options);
}

function renderMetadataRow(t: UiTokens, options: LabelValueOptions): NativeElement {
  const density: LabelValueDensity = options.density ?? 'default';
  const tone: LabelValueTone = options.tone ?? (options.muted === true ? 'muted' : 'default');
  const valueColor = options.accent ?? LABEL_VALUE_TONE_COLOR[tone](t);

  if (density !== 'default') {
    return renderCompactMetadataRow(t, options, density, valueColor);
  }

  const truncate = options.truncate ?? 'end';
  const valueEl =
    options.valueZone ?? BUILD_VALUE_TEXT[truncate](t, options.value ?? '', valueColor);

  return h_flex()
    .when(Boolean(options.id), (el) => el.id(options.id ?? ''))
    .when(Boolean(options.tooltip), (el) => el.tooltip(options.tooltip ?? ''))
    .w_full()
    .justify_between()
    .gap(SPACE.s12)
    .text_size(TEXT_SIZE.body)
    .child(div().flex_none().text_color(t.textDim).child(options.label))
    .child(valueEl);
}

function renderCompactMetadataRow(
  t: UiTokens,
  options: LabelValueOptions,
  density: 'compact' | 'plain',
  valueColor: Color,
): NativeElement {
  const row = h_flex();
  if (options.id !== undefined) row.id(options.id);
  row.justify_between();
  if (density === 'compact') row.gap(SPACE.s6);
  if (options.tooltip !== undefined && options.tooltip.length > 0) row.tooltip(options.tooltip);

  if (options.onClick !== undefined) {
    const onClick = options.onClick;
    row
      .cursor_pointer()
      .hover((s) => s.bg(t.hoverBg))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        onClick(cx);
      });
  }

  const labelEl =
    density === 'compact'
      ? div().flex_none().text_color(t.textDim).child(options.label)
      : div().text_color(t.textDim).child(options.label);

  let valueEl: NativeElement;
  if (options.valueZone !== undefined) {
    valueEl = options.valueZone;
  } else if (density === 'compact') {
    valueEl = BUILD_VALUE_TEXT[options.truncate ?? 'end'](t, options.value ?? '', valueColor);
  } else {
    const plainVal = div();
    if (options.semibold === true) plainVal.font_semibold();
    valueEl = plainVal.text_color(valueColor).child(options.value ?? '');
  }

  row.child(labelEl).child(valueEl);
  return options.focused !== undefined
    ? applyKeyboardFocusMark(row, t, options.focused, 'button')
    : row;
}

function renderMetricReadout(t: UiTokens, options: LabelValueOptions): NativeElement {
  const toneColors = METRIC_TONE_COLORS[options.tone ?? 'neutral'](t);
  const glyphColor = options.accent ?? toneColors.glyph;
  const valueColor = options.accent ?? toneColors.value;

  const row = h_flex()
    .items_center()
    .gap(SPACE.s4)
    .text_size(TEXT_SIZE.body)
    .child(
      div()
        .text_color(glyphColor)
        .child(options.glyph ?? ''),
    )
    .child(
      div()
        .font_semibold()
        .text_color(valueColor)
        .child(options.value ?? ''),
    )
    .child(div().text_size(TEXT_SIZE.caption).text_color(t.textDim).child(options.label));

  const secondary = options.secondary ?? null;
  if (secondary !== null) {
    return v_flex()
      .when(Boolean(options.id), (el) => el.id(options.id ?? ''))
      .when(Boolean(options.tooltip), (el) => el.tooltip(options.tooltip ?? ''))
      .gap(SPACE.s1)
      .child(row)
      .child(div().text_size(TEXT_SIZE.mini).text_color(t.textDim).child(secondary));
  }

  return row
    .when(Boolean(options.id), (el) => el.id(options.id ?? ''))
    .when(Boolean(options.tooltip), (el) => el.tooltip(options.tooltip ?? ''));
}
