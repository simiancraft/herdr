/**
 * Headless `meter` primitive and GPUI adapter renderer.
 *
 * Displays a scalar measurement in compact, inspector, or standalone layouts
 * across continuous or segmented scales. Distinguishes known zero values from
 * missing readings ("Not reported"), supports optional threshold markers, a
 * reference mark for the usual value, urgency marks, stale labels, and pending
 * states, and delegates styling to the active `KitSkin`.
 */

import { h_flex } from 'gpui-base';
import { type Color, div, type NativeElement, svg } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { measuredTrack } from '../../adapter/track-width.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitTone, SkinPartStyle } from '../../skins/contract.ts';
import type { KitTokens } from '../../skins/tokens.ts';

type MeterVariant = 'compact' | 'inspector' | 'standalone';
type MeterScale = 'continuous' | 'segmented';
type MeterSeries = 1 | 2 | 3 | 4 | 5 | 6;

interface MeterOptions extends PrimitiveBaseOptions {
  readonly value?: number | null | undefined;
  readonly min?: number | undefined;
  readonly max?: number | undefined;
  readonly variant?: MeterVariant | undefined;
  readonly scale?: MeterScale | undefined;
  readonly segmentCount?: number | undefined;
  readonly unit?: string | undefined;
  readonly valueLabel?: string | undefined;
  readonly label?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly hasGlyph?: boolean | undefined;
  readonly threshold?: number | undefined;
  /** A value to compare with, such as the usual one: a mark across the bar, named in the tooltip. */
  readonly reference?: { readonly value: number; readonly label: string } | undefined;
  readonly urgencyMark?: string | undefined;
  readonly staleLabel?: string | undefined;
  readonly pending?: boolean | undefined;
  readonly disabled?: boolean | undefined;
}

interface MeterStoreState {
  readonly value: number | null;
  readonly clamped: number | null;
  readonly min: number;
  readonly max: number;
  readonly ratio: number;
  readonly missing: boolean;
  readonly variant: MeterVariant;
  readonly scale: MeterScale;
  readonly segmentCount: number;
  readonly displayValue: string;
  readonly ariaValueText: string;
  readonly label: string;
  readonly name: string;
  readonly hasGlyph: boolean;
  readonly threshold: number | null;
  readonly thresholdRatio: number | null;
  /** `null` without a reference and for one outside the scale, which has no place on the bar. */
  readonly referenceRatio: number | null;
  readonly referenceText: string;
  readonly urgencyMark: string;
  readonly staleLabel: string;
  readonly pending: boolean;
  readonly disabled: boolean;
}

interface MeterPartState {
  readonly missing: boolean;
  readonly active: boolean;
  readonly pending: boolean;
  readonly disabled: boolean;
}

interface SegmentSlotProps extends BaseSlotProps {
  readonly value: number;
  readonly fillFraction: number;
}

interface MeterRenderOptions extends Omit<MeterOptions, 'id' | 'value' | 'hasGlyph'> {
  readonly id: string;
  readonly value: number | null;
  readonly glyphText?: string | undefined;
  readonly glyphIcon?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly series?: MeterSeries | undefined;
  readonly minLabel?: string | undefined;
  readonly maxLabel?: string | undefined;
  readonly density?: KitDensity | undefined;
  readonly tooltip?: string | undefined;
  readonly instance?: MeterPrimitiveInstance | undefined;
}

export const meterPrimitive = definePrimitive({
  name: 'meter',
  options: {
    value: 'value',
    min: 'number',
    max: 'number',
    variant: 'string',
    scale: 'string',
    segmentCount: 'number',
    unit: 'string',
    valueLabel: 'string',
    label: 'string',
    ariaLabel: 'string',
    hasGlyph: 'boolean',
    threshold: 'number',
    reference: 'value',
    urgencyMark: 'string',
    staleLabel: 'string',
    pending: 'boolean',
    disabled: 'boolean',
  },
  state: buildMeterState,
  controlled: ['value'],
  sync: buildMeterState,
  api: (context) => ({
    getValue: () => context.store.get().clamped,
    getRatio: () => context.store.get().ratio,
    isMissing: () => context.store.get().missing,
    setValue: (next: number | null) =>
      context.store.set(buildMeterState({ ...context.options(), value: next })),
  }),
  slots: (slot) => ({
    root: slot<BaseSlotProps, MeterPartState>({
      role: 'group',
      state: idleState,
      attrs: (s) => ({
        ...(s.name ? { 'aria-label': s.name } : {}),
        ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
        ...(s.disabled ? { 'data-disabled': '' } : {}),
        ...(s.missing ? { 'data-missing': '' } : {}),
        ...(s.staleLabel ? { 'data-stale': '' } : {}),
        'data-variant': s.variant,
        'data-scale': s.scale,
      }),
    }),
    glyph: slot<BaseSlotProps, MeterPartState>({
      role: 'img',
      present: (s) => s.hasGlyph,
      state: idleState,
      attrs: (s) => (s.name ? { 'aria-label': s.name } : {}),
    }),
    label: slot<BaseSlotProps, MeterPartState>({
      present: (s) => s.label.length > 0,
      state: idleState,
    }),
    track: slot<BaseSlotProps, MeterPartState>({
      role: 'meter',
      present: (s) => !s.missing,
      state: (s) => partState(s, !s.missing),
      attrs: (s) => ({
        'aria-valuenow': String(s.clamped ?? s.min),
        'aria-valuemin': String(s.min),
        'aria-valuemax': String(s.max),
        'aria-valuetext': s.ariaValueText,
        ...(s.name ? { 'aria-label': s.name } : {}),
        'data-scale': s.scale,
        'data-variant': s.variant,
        'data-percent': formatPercent(s.ratio),
      }),
    }),
    fill: slot<BaseSlotProps, MeterPartState>({
      role: 'presentation',
      present: (s) => !s.missing && s.scale === 'continuous',
      state: (s) => partState(s, s.ratio > 0),
      attrs: (s) => ({ 'data-percent': formatPercent(s.ratio) }),
    }),
    segment: slot<SegmentSlotProps, MeterPartState>({
      role: 'presentation',
      props: { value: 'number', fillFraction: 'number' },
      present: (s) => !s.missing && s.scale === 'segmented',
      state: (s, ctx) => partState(s, ctx.props.fillFraction >= 1),
      attrs: (_s, ctx) => ({
        'data-segment-index': String(ctx.props.value),
        'data-state':
          ctx.props.fillFraction >= 1 ? 'filled' : ctx.props.fillFraction > 0 ? 'partial' : 'empty',
      }),
    }),
    threshold: slot<BaseSlotProps, MeterPartState>({
      role: 'presentation',
      present: (s) => !s.missing && s.threshold !== null,
      state: (s) => partState(s, true),
      attrs: (s) => ({
        ...(s.threshold !== null ? { 'data-threshold': String(s.threshold) } : {}),
        ...(s.thresholdRatio !== null
          ? { 'data-threshold-percent': formatPercent(s.thresholdRatio) }
          : {}),
      }),
    }),
    reference: slot<BaseSlotProps, MeterPartState>({
      role: 'presentation',
      present: (s) => !s.missing && s.referenceRatio !== null,
      state: idleState,
      attrs: (s) => ({ 'data-reference': s.referenceText }),
    }),
    value: slot<BaseSlotProps, MeterPartState>({
      state: idleState,
      attrs: (s) => ({
        ...(s.missing ? { 'data-missing': '' } : {}),
        ...(s.staleLabel ? { 'data-stale': '' } : {}),
      }),
    }),
    status: slot<BaseSlotProps, MeterPartState>({
      present: (s) => s.urgencyMark.length > 0 || s.staleLabel.length > 0,
      state: (s) => partState(s, s.urgencyMark.length > 0),
      attrs: (s) => ({
        ...(s.urgencyMark ? { 'data-urgent': '' } : {}),
        ...(s.staleLabel ? { 'data-stale': '' } : {}),
      }),
    }),
    spinner: slot<BaseSlotProps, MeterPartState>({
      role: 'presentation',
      present: (s) => s.pending,
      state: idleState,
    }),
    missing: slot<BaseSlotProps, MeterPartState>({
      role: 'presentation',
      present: (s) => s.missing,
      state: idleState,
      attrs: (s) => ({ 'data-variant': s.variant }),
    }),
  }),
});

type MeterPrimitiveInstance = ReturnType<typeof meterPrimitive.create>;

/** Renders a `meter` component into a GPUI `NativeElement` using the active skin. */
export function renderMeter(
  context: KitRenderContext | undefined,
  options: MeterRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const t = env.tokens;
  const variant: MeterVariant = options.variant ?? 'inspector';
  const instance = mountPrimitive(
    meterPrimitive,
    {
      ...options,
      variant,
      hasGlyph: options.glyphIcon !== undefined || options.glyphText !== undefined,
    },
    env,
    options.instance,
  );
  const s = instance.getState();
  const seriesColor = resolveSeriesColor(t, options.series);
  const shared = { instance, context, variant, tone: options.tone, density: options.density };

  const glyphSize =
    variant === 'compact' || (options.density ?? env.density) === 'compact'
      ? t.density.compact.glyph
      : t.density.regular.glyph;
  const glyphNode =
    options.glyphIcon !== undefined ? svg(options.glyphIcon).size(glyphSize) : options.glyphText;
  const glyphEl = renderPart({
    ...shared,
    part: instance.part('glyph'),
    container: 'row',
    styleOverride: seriesColor ? { textColor: seriesColor } : undefined,
    children: glyphNode !== undefined ? [glyphNode] : [],
  });
  const labelEl = renderPart({
    ...shared,
    part: instance.part('label'),
    children: s.label ? [s.label] : [],
  });

  const trackChildren = buildTrackFill(
    instance,
    shared,
    s,
    t,
    seriesColor,
    options.tone,
    !env.reducedMotion && (env.host !== undefined || options.instance !== undefined),
  );
  const thresholdEl = renderPart({ ...shared, part: instance.part('threshold') });
  if (thresholdEl !== null && s.thresholdRatio !== null) {
    if (s.thresholdRatio >= 1) thresholdEl.right(t.space.s0);
    else thresholdEl.left(formatPercent(s.thresholdRatio));
    trackChildren.push(thresholdEl);
  }
  const referenceEl = renderPart({ ...shared, part: instance.part('reference') });
  if (referenceEl !== null && s.referenceRatio !== null) {
    trackChildren.push(referenceEl.left(formatPercent(s.referenceRatio)));
  }
  const tooltip = !s.referenceText
    ? options.tooltip
    : [options.tooltip, s.referenceText].filter(Boolean).join(' · ');
  const trackEl = renderPart({
    ...shared,
    part: instance.part('track'),
    container: 'row',
    styleOverride:
      s.scale === 'segmented'
        ? { bg: t.colors.transparent, borderWidth: t.stroke.none, gap: t.space.s2 }
        : undefined,
    children: trackChildren,
  });

  const missingEl = renderPart({ ...shared, part: instance.part('missing') });
  const valueEl = renderPart({
    ...shared,
    part: instance.part('value'),
    container: 'row',
    styleOverride: s.missing ? { textColor: t.colors.unknown } : undefined,
    children: [s.displayValue],
  });
  const statusText = [s.urgencyMark, s.staleLabel].filter(Boolean).join(' ');
  const statusEl = renderPart({
    ...shared,
    part: instance.part('status'),
    container: 'row',
    children: statusText ? [statusText] : [],
  });
  const spinnerEl = renderPart({
    ...shared,
    part: instance.part('spinner'),
    pendingIndicator: true,
  });

  if (variant === 'standalone') {
    const header = h_flex()
      .w_full()
      .items_center()
      .justify_between()
      .gap(t.space.s8)
      .children([
        h_flex().items_center().gap(t.space.s6).children(nonNull(glyphEl, labelEl)),
        h_flex()
          .items_center()
          .gap(t.space.s6)
          .children(nonNull(valueEl, statusEl, spinnerEl)),
      ]);
    const ends =
      options.minLabel !== undefined || options.maxLabel !== undefined
        ? h_flex()
            .w_full()
            .items_center()
            .justify_between()
            .text_size(t.fontSize.xs)
            .line_height(`${t.lineHeight.sm}px`)
            .text_color(t.colors.muted)
            .children([div().child(options.minLabel ?? ''), div().child(options.maxLabel ?? '')])
        : null;
    return (
      renderPart({
        ...shared,
        part: instance.part('root'),
        container: 'column',
        tooltip,
        children: [header, trackEl ?? missingEl, ends],
      }) ?? div().id(options.id)
    );
  }

  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'row',
      tooltip,
      children: [glyphEl, labelEl, trackEl ?? missingEl, valueEl, statusEl, spinnerEl],
    }) ?? div().id(options.id)
  );
}

function buildTrackFill(
  instance: MeterPrimitiveInstance,
  shared: {
    readonly instance: MeterPrimitiveInstance;
    readonly context: KitRenderContext | undefined;
    readonly variant: MeterVariant;
    readonly tone: KitTone | undefined;
    readonly density: KitDensity | undefined;
  },
  s: MeterStoreState,
  t: KitTokens,
  seriesColor: Color | undefined,
  tone: KitTone | undefined,
  measure: boolean,
): Array<NativeElement | null> {
  if (s.scale === 'segmented') {
    const partialColor = seriesColor ?? resolveToneColor(t, tone);
    return Array.from({ length: s.segmentCount }, (_u, index) => {
      const fillFraction = clamp(s.ratio * s.segmentCount - index, 0, 1);
      const partial =
        fillFraction > 0 && fillFraction < 1
          ? div().h_full().w(formatPercent(fillFraction)).bg(partialColor)
          : null;
      const segOverride: SkinPartStyle = {
        opacity: fillFraction > 0 ? t.opacity.full : t.opacity.muted,
        ...(fillFraction >= 1 && seriesColor ? { bg: seriesColor } : {}),
      };
      return renderPart({
        ...shared,
        part: instance.part('segment', { value: index, fillFraction }),
        styleOverride: segOverride,
        children: partial !== null ? [partial] : [],
      });
    });
  }
  const fillEl = renderPart({
    ...shared,
    part: instance.part('fill'),
    styleOverride: seriesColor ? { bg: seriesColor } : undefined,
  });
  if (fillEl !== null && measure) {
    return [
      measuredTrack(instance, instance.id, (width) => [
        fillEl.w(width === undefined ? formatPercent(s.ratio) : width * s.ratio),
      ]),
    ];
  }
  if (fillEl !== null) fillEl.w(formatPercent(s.ratio));
  return [fillEl];
}

function buildMeterState(options: MeterOptions): MeterStoreState {
  const min = toFinite(options.min, 0);
  const max = Math.max(min, toFinite(options.max, 100));
  const span = max > min ? max - min : 0;
  const value = toOptionalFinite(options.value);
  const clamped = value === null ? null : clamp(value, min, max);
  const ratio = clamped === null || span === 0 ? 0 : clamp((clamped - min) / span, 0, 1);
  const threshold = toOptionalFinite(options.threshold);
  const thresholdRatio =
    threshold === null || span === 0
      ? null
      : clamp((clamp(threshold, min, max) - min) / span, 0, 1);
  const unit = options.unit ?? '';
  const reference = toOptionalFinite(options.reference?.value);
  const referenceText =
    reference === null ? '' : `${options.reference?.label ?? ''} ${formatValue(reference, unit)}`;
  const staleLabel = options.staleLabel ?? '';
  const displayValue =
    options.valueLabel ?? (clamped === null ? 'Not reported' : formatValue(clamped, unit));
  const label = options.label ?? '';
  return {
    value,
    clamped,
    min,
    max,
    ratio,
    missing: value === null,
    variant: options.variant ?? 'inspector',
    scale: options.scale ?? 'continuous',
    segmentCount: Math.max(1, Math.round(toFinite(options.segmentCount, 5))),
    displayValue,
    ariaValueText: [displayValue, staleLabel, referenceText].filter(Boolean).join(', '),
    label,
    name: options.ariaLabel ?? label,
    hasGlyph: options.hasGlyph === true,
    threshold,
    thresholdRatio,
    referenceRatio:
      reference === null || span === 0 || reference < min || reference > max
        ? null
        : (reference - min) / span,
    referenceText,
    urgencyMark: options.urgencyMark ?? '',
    staleLabel,
    pending: options.pending === true,
    disabled: options.disabled === true,
  };
}

function idleState(s: MeterStoreState): MeterPartState {
  return partState(s, false);
}

function partState(s: MeterStoreState, active: boolean): MeterPartState {
  return { missing: s.missing, active, pending: s.pending, disabled: s.disabled };
}

function formatValue(value: number, unit: string): string {
  const num = String(Math.round(value * 100) / 100);
  if (!unit) return num;
  return unit === '%' ? `${num}%` : `${num} ${unit}`;
}

function formatPercent(ratio: number): `${number}%` {
  return `${Math.round(clamp(ratio, 0, 1) * 10000) / 100}%`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function toFinite(v: number | undefined, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function toOptionalFinite(v: number | null | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function nonNull(...nodes: Array<NativeElement | null>): NativeElement[] {
  return nodes.filter((n): n is NativeElement => n !== null);
}

function resolveSeriesColor(t: KitTokens, series: MeterSeries | undefined): Color | undefined {
  if (series === undefined) return undefined;
  return [
    t.colors.series1,
    t.colors.series2,
    t.colors.series3,
    t.colors.series4,
    t.colors.series5,
    t.colors.series6,
  ][series - 1];
}

function resolveToneColor(t: KitTokens, tone: KitTone | undefined): Color {
  const map: Readonly<Record<KitTone, Color>> = {
    neutral: t.colors.solid,
    accent: t.colors.accent,
    info: t.colors.info,
    success: t.colors.success,
    warning: t.colors.warning,
    danger: t.colors.danger,
  };
  return tone !== undefined ? map[tone] : t.colors.accent;
}
