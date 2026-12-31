/**
 * Headless `field` primitive and GPUI adapter renderer.
 *
 * Groups a consumer-supplied control zone with a composed `label`, optional
 * header metadata, wrapping help caption, and assertive validation error
 * message, deriving deterministic ARIA IDs for the control.
 */

import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitSize, KitTone } from '../../skins/contract.ts';
import { renderLabel } from '../label/label.ts';

type FieldSlot = 'root' | 'header' | 'meta' | 'control' | 'help' | 'error';
type FieldStoreState = ReturnType<typeof buildFieldState>;

interface FieldOptions extends PrimitiveBaseOptions {
  readonly label?: string | undefined;
  readonly controlId?: string | undefined;
  readonly required?: boolean | undefined;
  readonly requiredMark?: string | undefined;
  readonly optionalText?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly invalid?: boolean | undefined;
  readonly help?: string | undefined;
  readonly error?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly hasMeta?: boolean | undefined;
}

interface FieldRenderOptions extends Omit<FieldOptions, 'id' | 'strict' | 'hasMeta'> {
  readonly id: string;
  readonly controlZone?: NativeElement | null | undefined;
  readonly metaZone?: NativeElement | null | undefined;
  readonly pending?: boolean | undefined;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly tooltip?: string | undefined;
  readonly instance?: FieldPrimitiveInstance | undefined;
}

export const fieldPrimitive = definePrimitive({
  name: 'field',
  options: {
    label: 'string',
    controlId: 'string',
    required: 'boolean',
    requiredMark: 'string',
    optionalText: 'string',
    disabled: 'boolean',
    invalid: 'boolean',
    help: 'string',
    error: 'string',
    ariaLabel: 'string',
    hasMeta: 'boolean',
  },
  state: buildFieldState,
  sync: buildFieldState,
  api: (ctx) => ({
    getIds: () => ({
      labelId: `${ctx.id}-label`,
      controlId: ctx.store.get().controlId,
      helpId: `${ctx.id}-help`,
      errorId: `${ctx.id}-error`,
    }),
    getControlAria: () => buildFieldAria(ctx.id, ctx.store.get()),
    hasLabel: () => ctx.store.get().hasLabel,
    hasHelp: () => ctx.store.get().hasHelp,
    hasError: () => ctx.store.get().hasError,
    isRequired: () => ctx.store.get().required,
    isDisabled: () => ctx.store.get().disabled,
    isInvalid: () => ctx.store.get().invalid,
  }),
  slots: (slot) => {
    const state = (s: FieldStoreState) => s;
    const mk = (
      present?: (s: FieldStoreState) => boolean,
      attrs?: (s: FieldStoreState, ctx: { readonly id: string }) => Record<string, string>,
    ) => slot<BaseSlotProps, FieldStoreState>({ present, state, attrs });
    return {
      root: slot<BaseSlotProps, FieldStoreState>({
        role: 'group',
        state,
        attrs: (s, ctx) => ({
          ...(s.ariaLabel
            ? { 'aria-label': s.ariaLabel }
            : s.hasLabel
              ? { 'aria-labelledby': `${ctx.id}-label` }
              : {}),
          ...fieldDataAttrs(s),
        }),
      }),
      header: mk((s) => s.hasLabel || s.hasMeta),
      meta: mk((s) => s.hasMeta),
      control: mk(undefined, (s, ctx) => ({ id: `${ctx.id}-control-slot`, ...fieldDataAttrs(s) })),
      help: mk(
        (s) => s.hasHelp,
        (_s, ctx) => ({ id: `${ctx.id}-help` }),
      ),
      error: slot<BaseSlotProps, FieldStoreState>({
        role: 'alert',
        present: (s) => s.hasError,
        state,
        attrs: (_s, ctx) => ({ id: `${ctx.id}-error`, 'aria-live': 'assertive' }),
      }),
    };
  },
});

type FieldPrimitiveInstance = ReturnType<typeof fieldPrimitive.create>;

/** Computes deterministic ARIA link attributes for the control in `controlZone`. */
export function resolveFieldAriaProps(
  id: string,
  options: Omit<FieldOptions, 'id' | 'strict' | 'hasMeta'> = {},
) {
  return buildFieldAria(id, buildFieldState({ ...options, id }));
}

/** Renders a `field` component into a GPUI `NativeElement` using the active skin. */
export function renderField(
  context: KitRenderContext | undefined,
  options: FieldRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const instance = mountPrimitive(
    fieldPrimitive,
    { ...options, hasMeta: options.metaZone != null },
    env,
    options.instance,
  );
  const s = instance.getState();
  const ids = instance.api.getIds();
  const { id, density, size, controlZone, metaZone, tooltip } = options;
  const base = { instance, context, density, size };
  const put = (
    name: FieldSlot,
    children: readonly (NativeElement | string | null | undefined)[],
    container?: 'row' | 'column',
    tone?: KitTone,
    tip?: string,
  ) => renderPart({ ...base, part: instance.part(name), container, tone, tooltip: tip, children });

  const labelEl = s.hasLabel
    ? renderLabel(context, {
        id: ids.labelId,
        text: s.label,
        forId: ids.controlId,
        required: s.required,
        requiredMark: options.requiredMark,
        disabled: s.disabled,
        pending: options.pending,
        density,
        size,
      })
    : null;
  const optionalEl =
    !s.required && s.optionalText
      ? div().id(`${id}-optional`).whitespace_nowrap().child(s.optionalText)
      : null;

  const helpEl = put('help', s.hasHelp ? [s.help] : []);
  helpEl?.whitespace_normal();
  const { space, fontWeight, colors } = env.tokens;
  const glyphColor = s.disabled ? colors.disabled : colors.danger;
  const errGlyph = div().id(`${id}-error-glyph`).flex_shrink(space.s0);
  const errText = div().id(`${id}-error-text`).flex_1().min_w(space.s0).whitespace_normal();
  const errorEl = put(
    'error',
    s.hasError
      ? [
          errGlyph.font_weight(fontWeight.bold).text_color(glyphColor).child('!'),
          errText.child(s.error),
        ]
      : [],
    'row',
    'danger',
  );
  errorEl?.whitespace_normal();

  const metaEl = put('meta', [optionalEl, metaZone], 'row');
  const headerEl = put('header', [labelEl, metaEl], 'row');
  const controlEl = put('control', controlZone ? [controlZone] : [], 'column');
  return (
    put('root', [headerEl, controlEl, helpEl, errorEl], 'column', undefined, tooltip) ??
    div().id(id)
  );
}

function buildFieldAria(id: string, s: FieldStoreState) {
  const described = [...(s.hasHelp ? [`${id}-help`] : []), ...(s.hasError ? [`${id}-error`] : [])];
  return {
    id: s.controlId,
    ariaLabelledBy: s.hasLabel ? `${id}-label` : undefined,
    ariaDescribedBy: described.length > 0 ? described.join(' ') : undefined,
    invalid: s.invalid,
    required: s.required,
    disabled: s.disabled,
  };
}

function buildFieldState(o: FieldOptions) {
  const label = o.label?.trim() ?? '';
  const optionalText = o.optionalText?.trim() ?? '';
  const help = o.help?.trim() ?? '';
  const error = o.error?.trim() ?? '';
  const required = o.required === true;
  const hasError = error.length > 0;
  return {
    label,
    controlId: o.controlId?.trim() || `${o.id ?? 'field'}-control`,
    optionalText,
    help,
    error,
    ariaLabel: o.ariaLabel?.trim() || undefined,
    hasLabel: label.length > 0,
    hasMeta: o.hasMeta === true || (!required && optionalText.length > 0),
    hasHelp: help.length > 0,
    hasError,
    required,
    disabled: o.disabled === true,
    invalid: o.invalid === true || hasError,
  };
}

function fieldDataAttrs(s: FieldStoreState): Record<string, string> {
  return {
    ...(s.invalid ? { 'data-invalid': '' } : {}),
    ...(s.disabled ? { 'data-disabled': '' } : {}),
    ...(s.required ? { 'data-required': '' } : {}),
  };
}
