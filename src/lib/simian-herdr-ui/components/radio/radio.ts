/**
 * Headless `radio` group primitive and GPUI adapter renderer.
 *
 * Composes `createRovingFocus` (`behaviors/roving-focus.ts`) for single-tab-stop
 * roving focus across `role="radio"` items with `createChange` (`store.ts`) for
 * mutually exclusive selection, cancelable `ChangeDetails`, and guards.
 */

import { v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { idPart } from '../../behaviors/id-part.ts';
import { createRovingFocus, type RovingFocusBehavior } from '../../behaviors/roving-focus.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitTone } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';

type RadioOrientation = 'vertical' | 'horizontal';
export type RadioChangeReason = 'item-press' | 'list-navigation' | 'imperative';

interface RadioItemSlotProps extends BaseSlotProps {
  readonly value: string;
  readonly disabled?: boolean | undefined;
  readonly posInSet?: number | undefined;
  readonly setSize?: number | undefined;
  readonly hasDescription?: boolean | undefined;
}

interface RadioStoreState {
  readonly value: string;
  readonly orientation: RadioOrientation;
  readonly loop: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly required: boolean;
  readonly ariaLabel: string | undefined;
  readonly ariaLabelledBy: string | undefined;
  readonly focusedKey: string | null;
}

interface RadioItemPartState {
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly focused: boolean;
}

export interface RadioApi {
  readonly getValue: () => string;
  readonly isSelected: (itemValue: string) => boolean;
  readonly isItemDisabled: (itemValue: string, ownDisabled?: boolean) => boolean;
  readonly select: (
    itemValue: string,
    details?: ChangeDispatchOptions<RadioChangeReason>,
  ) => boolean;
  readonly focus: (itemValue?: string) => string | null;
  readonly roving: RovingFocusBehavior<RadioStoreState, RadioItemSlotProps>;
}

export type RadioController = ControllerHandle<RadioApi>;

export interface RadioOptions extends PrimitiveBaseOptions {
  readonly value?: string | undefined;
  readonly defaultValue?: string | undefined;
  readonly onValueChange?:
    | ((value: string, details: ChangeDetails<RadioChangeReason>) => void)
    | undefined;
  readonly orientation?: RadioOrientation | undefined;
  readonly loop?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly required?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly ariaLabelledBy?: string | undefined;
  readonly controller?: RadioController | undefined;
}

export interface RadioItemInput {
  readonly value: string;
  readonly label: string;
  readonly description?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
}

export interface RadioRenderOptions extends RadioOptions {
  readonly id: string;
  readonly items: readonly RadioItemInput[];
  readonly density?: KitDensity | undefined;
  readonly tone?: KitTone | undefined;
  readonly instance?: ReturnType<typeof radioPrimitive.create> | undefined;
}

const ITEM_PROPS = {
  value: 'string',
  disabled: 'boolean',
  posInSet: 'number',
  setSize: 'number',
  hasDescription: 'boolean',
} as const;

export const radioPrimitive = definePrimitive({
  name: 'radio',
  options: {
    value: 'string',
    defaultValue: 'string',
    onValueChange: 'callback',
    orientation: 'string',
    loop: 'boolean',
    disabled: 'boolean',
    readOnly: 'boolean',
    required: 'boolean',
    ariaLabel: 'string',
    ariaLabelledBy: 'string',
    controller: 'value',
  },
  state: (o: RadioOptions): RadioStoreState => ({
    value: o.value ?? o.defaultValue ?? '',
    ...syncFields(o),
    focusedKey: null,
  }),
  controlled: ['value'],
  sync: (o: RadioOptions): Partial<RadioStoreState> => ({
    ...(o.value !== undefined ? { value: o.value } : {}),
    ...syncFields(o),
  }),
  api: (context): RadioApi => {
    const change = createChange(context);
    const isItemDisabled = (v: string, own?: boolean): boolean =>
      own === true ||
      context.store.get().disabled ||
      context.partProps<RadioItemSlotProps>('item', v)?.disabled === true;
    const select = (v: string, details?: ChangeDispatchOptions<RadioChangeReason>): boolean => {
      const snap = context.store.get();
      if (snap.disabled || snap.readOnly || isItemDisabled(v)) return false;
      const changed = change('value', v, {
        reason: details?.reason ?? 'imperative',
        source: details?.source,
      });
      if (changed && context.store.get().value === v) roving.handleItemFocus(v);
      return changed;
    };
    const roving = createRovingFocus<RadioOptions, RadioStoreState, RadioItemSlotProps>(context, {
      slot: 'item',
      stateKey: 'focusedKey',
      tabStopMode: 'roving',
      orientation: () => 'both',
      loop: () => context.store.get().loop,
      disabled: ({ key, props }) => isItemDisabled(key, props.disabled),
      preferred: ({ key }) => context.store.get().value === key,
      onFocusMove: (nextKey) => {
        if (!context.store.get().readOnly)
          select(nextKey, { reason: 'list-navigation', source: 'keyboard' });
      },
    });
    return {
      getValue: () => context.store.get().value,
      isSelected: (v) => context.store.get().value === v,
      isItemDisabled,
      select,
      focus: (v) => roving.focus(v),
      roving,
    };
  },
  slots: (slot) => {
    const sub = { props: ITEM_PROPS, state: projectItemState } as const;
    return {
      root: slot<
        BaseSlotProps,
        Pick<RadioStoreState, 'value' | 'orientation' | 'disabled' | 'readOnly' | 'required'>
      >({
        role: 'radiogroup',
        keys: { none: 'Handled on focused roving radio items' },
        state: ({ value, orientation, disabled, readOnly, required }) => ({
          value,
          orientation,
          disabled,
          readOnly,
          required,
        }),
        attrs: (s) => ({
          'aria-orientation': s.orientation,
          ...(s.ariaLabel !== undefined ? { 'aria-label': s.ariaLabel } : {}),
          ...(s.ariaLabelledBy !== undefined ? { 'aria-labelledby': s.ariaLabelledBy } : {}),
          ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
          ...(s.readOnly ? { 'aria-readonly': 'true', 'data-readonly': '' } : {}),
          ...(s.required ? { 'aria-required': 'true', 'data-required': '' } : {}),
          'data-orientation': s.orientation,
        }),
      }),
      item: slot<RadioItemSlotProps, RadioItemPartState>({
        role: 'radio',
        focus: 'roving',
        ...sub,
        keys: ['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End'],
        on: {
          keyDown: (ev, { key, props, api }) => {
            if (!api.isItemDisabled(key, props.disabled)) api.roving.handleKeyDown(key, ev);
          },
          focus: ({ key, props, api }) => {
            if (!api.isItemDisabled(key, props.disabled)) api.roving.handleItemFocus(key);
          },
        },
        attrs: (s, { id, key, props, api }) => {
          const checked = s.value === key;
          const disabled = api.isItemDisabled(key, props.disabled);
          return {
            id: `${id}-item-${idPart(key)}`,
            tabindex: String(api.roving.tabIndexFor(s, key, disabled)),
            'aria-checked': checked ? 'true' : 'false',
            ...(props.posInSet !== undefined ? { 'aria-posinset': String(props.posInSet) } : {}),
            ...(props.setSize !== undefined ? { 'aria-setsize': String(props.setSize) } : {}),
            ...(disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
            ...(s.readOnly ? { 'data-readonly': '' } : {}),
            'data-state': checked ? 'checked' : 'unchecked',
          };
        },
        press: ({ key, props, api }, ev) => {
          if (!api.isItemDisabled(key, props.disabled)) {
            api.select(key, { reason: 'item-press', source: ev?.source });
          }
        },
      }),
      circle: slot<RadioItemSlotProps, RadioItemPartState>({
        role: 'presentation',
        ...sub,
        attrs: (s, { key }) => ({ 'data-state': s.value === key ? 'checked' : 'unchecked' }),
      }),
      dot: slot<RadioItemSlotProps, RadioItemPartState>({
        role: 'presentation',
        ...sub,
        attrs: (s, { key }) => ({ 'data-state': s.value === key ? 'checked' : 'unchecked' }),
      }),
      label: slot<RadioItemSlotProps, RadioItemPartState>(sub),
      description: slot<RadioItemSlotProps, RadioItemPartState>({
        ...sub,
        present: (_s, { props }) => props.hasDescription === true,
      }),
    };
  },
  agent: { actions: ['select', 'focus'] },
});

/** Creates an external imperative controller for a `radio` group instance. */
export function createRadioController(): RadioController {
  return createController<RadioApi>();
}

/** Renders a `radio` group component into a GPUI `NativeElement` using the active skin. */
export function renderRadio(
  context: KitRenderContext | undefined,
  options: RadioRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { items, density, tone, instance: explicitInstance, ...primitiveOpts } = options;
  const orientation: RadioOrientation = primitiveOpts.orientation ?? 'vertical';
  const instance = mountPrimitive(
    radioPrimitive,
    { ...primitiveOpts, orientation },
    env,
    explicitInstance,
  );
  const itemProps = items.map((item, idx) => ({
    value: item.value,
    disabled: item.disabled,
    posInSet: idx + 1,
    setSize: items.length,
    hasDescription: item.description !== undefined && item.description.length > 0,
  }));
  for (const props of itemProps) instance.part('item', props);

  const shared = { instance, context, variant: orientation, tone, density };
  const children = items.map((item, idx) => {
    const props = itemProps[idx];
    const dotEl = renderPart({
      ...shared,
      part: instance.part('dot', props),
      styleOverride: {
        opacity:
          instance.getState().value === item.value
            ? env.tokens.opacity.full
            : env.tokens.opacity.transparent,
        transitions: [
          { property: 'opacity', duration: env.tokens.motion.tintMs, easing: 'ease-out' },
        ],
      },
    });
    const circleEl = renderPart({
      ...shared,
      part: instance.part('circle', props),
      container: 'row',
      children: [dotEl],
    });
    const labelEl = renderPart({
      ...shared,
      part: instance.part('label', props),
      children: [item.label],
    });
    const descEl = renderPart({
      ...shared,
      part: instance.part('description', props),
      children: item.description !== undefined ? [item.description] : [],
    });
    const text =
      labelEl && descEl
        ? v_flex().min_w(env.tokens.space.s0).gap(env.tokens.space.s2).children([labelEl, descEl])
        : (labelEl ?? descEl);
    return renderPart({
      ...shared,
      part: instance.part('item', props),
      container: 'row',
      focused: item.focused,
      tooltip: item.tooltip,
      children: [circleEl, text],
    });
  });

  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: orientation === 'horizontal' ? 'row' : 'column',
    children,
  });
  // Never wider than its place: there the words break into lines.
  return rootEl?.max_w_full() ?? div().id(options.id);
}

function syncFields(o: RadioOptions) {
  return {
    orientation: o.orientation ?? ('vertical' as RadioOrientation),
    loop: o.loop ?? true,
    disabled: o.disabled === true,
    readOnly: o.readOnly === true,
    required: o.required === true,
    ariaLabel: o.ariaLabel,
    ariaLabelledBy: o.ariaLabelledBy,
  };
}

function projectItemState(
  s: RadioStoreState,
  ctx: {
    readonly key: string;
    readonly props: { readonly disabled?: boolean | undefined };
    readonly api: RadioApi;
  },
): RadioItemPartState {
  return {
    checked: s.value === ctx.key,
    disabled: ctx.api.isItemDisabled(ctx.key, ctx.props.disabled),
    readOnly: s.readOnly,
    focused: s.focusedKey === ctx.key,
  };
}
