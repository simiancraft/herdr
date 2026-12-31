/**
 * Headless `label-value` primitive and GPUI adapter renderer.
 *
 * Displays a telemetry or fact key-value row in `inline` or `stacked` layout
 * with leading glyph, caption, truncating value with tooltip, unit, and spinner.
 */

import { div, type NativeElement, svg } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  type RenderPartOptions,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitTone } from '../../skins/contract.ts';

type LabelValueLayout = 'inline' | 'stacked';

interface LabelValueOptions extends PrimitiveBaseOptions {
  readonly label?: string | undefined;
  readonly value?: string | number | null | undefined;
  readonly unit?: string | undefined;
  readonly missing?: boolean | undefined;
  readonly missingText?: string | undefined;
  readonly layout?: LabelValueLayout | undefined;
  readonly variant?: LabelValueLayout | undefined;
  readonly ariaLabel?: string | undefined;
  readonly hasGlyph?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly disabled?: boolean | undefined;
}

interface LabelValueStoreState {
  readonly label: string;
  readonly value: string | number | null;
  readonly displayValue: string;
  readonly unit: string;
  readonly missing: boolean;
  readonly fullValueText: string;
  readonly layout: LabelValueLayout;
  readonly name: string;
  readonly hasGlyph: boolean;
  readonly pending: boolean;
  readonly disabled: boolean;
}

type LabelValuePartState = Pick<
  LabelValueStoreState,
  'layout' | 'missing' | 'pending' | 'disabled'
>;

interface LabelValueRenderOptions extends Omit<LabelValueOptions, 'id' | 'hasGlyph'> {
  readonly id: string;
  readonly glyphText?: string | undefined;
  readonly glyphIcon?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly tooltip?: string | undefined;
  readonly instance?: LabelValuePrimitiveInstance | undefined;
}

export const labelValuePrimitive = definePrimitive({
  name: 'label-value',
  options: {
    label: 'string',
    value: 'value',
    unit: 'string',
    missing: 'boolean',
    missingText: 'string',
    layout: 'string',
    variant: 'string',
    ariaLabel: 'string',
    hasGlyph: 'boolean',
    pending: 'boolean',
    disabled: 'boolean',
  },
  controlled: [],
  state: buildLabelValueState,
  sync: buildLabelValueState,
  api: (ctx) => ({
    getValue: () => ctx.store.get().value,
    getDisplayValue: () => ctx.store.get().displayValue,
    getFullValueText: () => ctx.store.get().fullValueText,
    getLayout: () => ctx.store.get().layout,
    isMissing: () => ctx.store.get().missing,
    isPending: () => ctx.store.get().pending,
    setValue: (next: string | number | null) =>
      ctx.store.set(
        buildLabelValueState({ ...ctx.options(), value: next, missing: next === null }),
      ),
    setLayout: (next: LabelValueLayout) =>
      ctx.store.set(buildLabelValueState({ ...ctx.options(), layout: next })),
  }),
  slots: (slot) => {
    const part = slot<BaseSlotProps, LabelValuePartState>;
    return {
      root: part({
        role: 'group',
        state: projectPartState,
        attrs: (s) => ({
          ...(s.name ? { 'aria-label': s.name } : {}),
          ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
          ...(s.disabled ? { 'data-disabled': '' } : {}),
          ...(s.missing ? { 'data-missing': '' } : {}),
          'data-layout': s.layout,
        }),
      }),
      labelGroup: part({
        present: (s) => s.hasGlyph || s.label.length > 0,
        state: projectPartState,
      }),
      glyph: part({ role: 'presentation', present: (s) => s.hasGlyph, state: projectPartState }),
      caption: part({ role: 'term', present: (s) => s.label.length > 0, state: projectPartState }),
      valueGroup: part({
        state: projectPartState,
        attrs: (s) => ({ 'data-layout': s.layout, ...(s.missing ? { 'data-missing': '' } : {}) }),
      }),
      value: part({
        role: 'definition',
        state: projectPartState,
        attrs: (s) => ({
          ...(s.missing ? { 'data-missing': '' } : {}),
          ...(s.pending ? { 'data-pending': '' } : {}),
        }),
      }),
      unit: part({ present: (s) => !s.missing && s.unit.length > 0, state: projectPartState }),
      spinner: part({ role: 'presentation', present: (s) => s.pending, state: projectPartState }),
    };
  },
});

type LabelValuePrimitiveInstance = ReturnType<typeof labelValuePrimitive.create>;

/** Renders a `label-value` component into a GPUI `NativeElement` using the active skin. */
export function renderLabelValue(
  context: KitRenderContext | undefined,
  options: LabelValueRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const hasGlyph = options.glyphIcon !== undefined || options.glyphText !== undefined;
  const instance = mountPrimitive(
    labelValuePrimitive,
    { ...options, hasGlyph },
    env,
    options.instance,
  );
  const s = instance.getState();
  const density: KitDensity = options.density ?? env.density ?? 'regular';
  const shared = { instance, context, variant: s.layout, tone: options.tone, density };
  const partEl = (
    name: Parameters<typeof instance.part>[0],
    extra?: Omit<RenderPartOptions, 'instance' | 'part' | 'context'>,
  ) => renderPart({ ...shared, part: instance.part(name), ...extra });
  const glyphSize = env.tokens.density[density].glyph;
  const glyphNode =
    options.glyphIcon !== undefined ? svg(options.glyphIcon).size(glyphSize) : options.glyphText;
  return (
    partEl('root', {
      container: s.layout === 'stacked' ? 'column' : 'row',
      tooltip: options.tooltip,
      children: [
        partEl('labelGroup', {
          container: 'row',
          children: [
            partEl('glyph', {
              container: 'row',
              children: glyphNode !== undefined ? [glyphNode] : [],
            }),
            partEl('caption', { children: s.label ? [s.label] : [] }),
          ],
        }),
        partEl('valueGroup', {
          container: 'row',
          children: [
            partEl('spinner', { container: 'row', pendingIndicator: true }),
            partEl('value', {
              tooltip: options.tooltip ?? s.fullValueText,
              styleOverride: s.missing ? { textColor: env.tokens.colors.unknown } : undefined,
              children: [s.displayValue],
            }),
            partEl('unit', { children: s.unit ? [s.unit] : [] }),
          ],
        }),
      ],
    }) ?? div().id(options.id)
  );
}

function buildLabelValueState(options: LabelValueOptions): LabelValueStoreState {
  const label = options.label?.trim() ?? '';
  const unit = options.unit?.trim() ?? '';
  const raw = options.value;
  const valid = typeof raw === 'number' ? Number.isFinite(raw) : Boolean(raw?.trim());
  const missing = options.missing === true || !valid;
  const displayValue = missing ? options.missingText?.trim() || 'Not reported' : String(raw);
  const fullValueText =
    missing || !unit ? displayValue : unit === '%' ? `${displayValue}%` : `${displayValue} ${unit}`;
  const layout: LabelValueLayout = options.layout ?? options.variant ?? 'inline';
  const name = options.ariaLabel?.trim() || (label ? `${label}: ${fullValueText}` : fullValueText);
  return {
    label,
    value: missing ? null : (raw ?? null),
    displayValue,
    unit,
    missing,
    fullValueText,
    layout,
    name,
    hasGlyph: options.hasGlyph === true,
    pending: options.pending === true,
    disabled: options.disabled === true,
  };
}

function projectPartState(s: LabelValueStoreState): LabelValuePartState {
  return { layout: s.layout, missing: s.missing, pending: s.pending, disabled: s.disabled };
}
