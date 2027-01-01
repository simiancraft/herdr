/**
 * Headless `segmented-control` primitive and GPUI adapter renderer.
 *
 * Switches one of a small set of adjacent choices in a single plate strip
 * (`role="radiogroup"` with `role="radio"` segments), reusing
 * `behaviors/roving-focus.ts` for ArrowLeft, ArrowRight, Home, and End
 * navigation and `store.ts` `createChange` for controlled and uncontrolled
 * value updates.
 */

import { div, type NativeElement, svg } from 'gpui-kit';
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
import type { KitDensity, KitSize } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';

export type SegmentedChangeReason = 'item-press' | 'list-navigation' | 'imperative';

interface SegmentSlotProps extends BaseSlotProps {
  readonly value: string;
  readonly disabled?: boolean | undefined;
  readonly hasGlyph?: boolean | undefined;
  readonly index: number;
  readonly total: number;
}

interface SegmentPartState {
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly focused: boolean;
}

interface SegmentedStoreState {
  readonly value: string;
  readonly ariaLabel: string | undefined;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly loop: boolean;
  readonly fullWidth: boolean;
  readonly focusedKey: string | null;
}

export interface SegmentedControlApi {
  readonly getValue: () => string;
  readonly isSelected: (itemValue: string) => boolean;
  readonly isItemDisabled: (itemValue: string, ownDisabled?: boolean) => boolean;
  readonly select: (
    nextValue: string,
    details?: ChangeDispatchOptions<SegmentedChangeReason>,
  ) => boolean;
  readonly roving: RovingFocusBehavior<SegmentedStoreState, SegmentSlotProps>;
  readonly focus: (itemValue?: string) => string | null;
}

export type SegmentedControlController = ControllerHandle<SegmentedControlApi>;

export interface SegmentedControlOptions extends PrimitiveBaseOptions {
  readonly value?: string | undefined;
  readonly defaultValue?: string | undefined;
  readonly onValueChange?:
    | ((value: string, details: ChangeDetails<SegmentedChangeReason>) => void)
    | undefined;
  readonly ariaLabel?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly loop?: boolean | undefined;
  readonly fullWidth?: boolean | undefined;
  readonly controller?: SegmentedControlController | undefined;
}

export interface SegmentedItemInput {
  readonly value: string;
  readonly label: string;
  readonly glyphIcon?: string | undefined;
  readonly glyphText?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
}

export interface SegmentedControlRenderOptions extends Omit<SegmentedControlOptions, 'id'> {
  readonly id: string;
  readonly items: readonly SegmentedItemInput[];
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly instance?: SegmentedControlPrimitiveInstance | undefined;
}

const SEGMENT_PROPS = {
  value: 'string',
  disabled: 'boolean',
  hasGlyph: 'boolean',
  index: 'number',
  total: 'number',
} as const;

export const segmentedControlPrimitive = definePrimitive({
  name: 'segmented-control',
  options: {
    value: 'string',
    defaultValue: 'string',
    onValueChange: 'callback',
    ariaLabel: 'string',
    disabled: 'boolean',
    readOnly: 'boolean',
    loop: 'boolean',
    fullWidth: 'boolean',
    controller: 'value',
  },
  state: (o: SegmentedControlOptions): SegmentedStoreState => ({
    value: o.value ?? o.defaultValue ?? '',
    ...readFlags(o),
    focusedKey: null,
  }),
  controlled: ['value'],
  sync: (o: SegmentedControlOptions): Partial<SegmentedStoreState> => ({
    ...(o.value !== undefined ? { value: o.value } : {}),
    ...readFlags(o),
  }),
  api: (ctx): SegmentedControlApi => {
    const change = createChange<SegmentedControlOptions, SegmentedStoreState>(ctx);
    const isItemDisabled = (itemValue: string, ownDisabled?: boolean): boolean =>
      ctx.store.get().disabled ||
      (ownDisabled ?? ctx.partProps<SegmentSlotProps>('segment', itemValue)?.disabled === true);
    const roving = createRovingFocus<
      SegmentedControlOptions,
      SegmentedStoreState,
      SegmentSlotProps
    >(ctx, {
      slot: 'segment',
      stateKey: 'focusedKey',
      tabStopMode: 'roving',
      orientation: () => 'horizontal',
      loop: () => ctx.store.get().loop,
      disabled: ({ key, props }) => isItemDisabled(key, props.disabled),
      preferred: ({ key }) => ctx.store.get().value === key,
    });
    const select = (
      nextValue: string,
      details?: ChangeDispatchOptions<SegmentedChangeReason>,
    ): boolean => {
      const s = ctx.store.get();
      if (s.disabled || s.readOnly || isItemDisabled(nextValue)) return false;
      const parts = ctx.partsOf('segment');
      if (parts.length > 0 && !parts.some((rec) => rec.key === nextValue)) return false;
      return change('value', nextValue, {
        reason: details?.reason ?? 'imperative',
        source: details?.source,
      });
    };
    return {
      getValue: () => change.latest('value'),
      isSelected: (v) => change.latest('value') === v,
      isItemDisabled,
      select,
      roving,
      focus: (v) => roving.focus(v),
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, Pick<SegmentedStoreState, 'value' | 'disabled' | 'readOnly'>>({
      role: 'radiogroup',
      keys: { none: 'Handled on focused roving segments' },
      state: ({ value, disabled, readOnly }) => ({ value, disabled, readOnly }),
      attrs: (s) => ({
        'aria-orientation': 'horizontal',
        ...(s.ariaLabel !== undefined ? { 'aria-label': s.ariaLabel } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        ...(s.readOnly ? { 'aria-readonly': 'true', 'data-readonly': '' } : {}),
        ...(s.fullWidth ? { 'data-full-width': '' } : {}),
      }),
    }),
    segment: slot<SegmentSlotProps, SegmentPartState>({
      role: 'radio',
      focus: 'roving',
      props: SEGMENT_PROPS,
      keys: ['ArrowRight', 'ArrowLeft', 'Home', 'End'],
      on: {
        keyDown: (ev, { key, api }) => {
          const moved = api.roving.handleKeyDown(key, ev);
          if (moved !== undefined) {
            api.select(moved.key, { reason: 'list-navigation', source: 'keyboard' });
          }
        },
        focus: ({ key, api }) => api.roving.handleItemFocus(key),
      },
      state: projectSegmentState,
      attrs: (s, { id, key, props, api }) => {
        const selected = s.value === key;
        const disabled = api.isItemDisabled(key, props.disabled);
        return {
          id: `${id}-segment-${idPart(key)}`,
          tabindex: String(api.roving.tabIndexFor(s, key, disabled)),
          'aria-checked': selected ? 'true' : 'false',
          'aria-posinset': String(props.index + 1),
          'aria-setsize': String(props.total),
          ...(disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
          ...(selected ? { 'data-selected': '' } : {}),
          'data-state': selected ? 'checked' : 'unchecked',
        };
      },
      press: ({ key, props, api }, ev) => {
        if (!api.isItemDisabled(key, props.disabled)) {
          api.select(key, { reason: 'item-press', source: ev?.source });
        }
      },
    }),
    glyph: slot<SegmentSlotProps, SegmentPartState>({
      role: 'presentation',
      props: SEGMENT_PROPS,
      present: (_s, { props }) => props.hasGlyph === true,
      state: projectSegmentState,
    }),
    label: slot<SegmentSlotProps, SegmentPartState>({
      props: SEGMENT_PROPS,
      state: projectSegmentState,
    }),
    divider: slot<BaseSlotProps & { readonly value: string }, { readonly disabled: boolean }>({
      role: 'presentation',
      props: { value: 'string' },
      state: (s) => ({ disabled: s.disabled }),
    }),
  }),
  agent: { actions: ['select', 'focus'] },
});

type SegmentedControlPrimitiveInstance = ReturnType<typeof segmentedControlPrimitive.create>;

/** Creates an external imperative controller for a `segmented-control` instance. */
export function createSegmentedControlController(): SegmentedControlController {
  return createController<SegmentedControlApi>();
}

/** Renders a `segmented-control` component into a GPUI `NativeElement` using the active skin. */
export function renderSegmentedControl(
  context: KitRenderContext | undefined,
  options: SegmentedControlRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { items, density, size, instance: explicitInstance, ...primitiveOpts } = options;
  const fullWidth = options.fullWidth;
  const resolvedDefault =
    options.value === undefined
      ? (options.defaultValue ?? items.find((i) => i.disabled !== true)?.value ?? items[0]?.value)
      : undefined;
  const instance = mountPrimitive(
    segmentedControlPrimitive,
    {
      ...primitiveOpts,
      ...(resolvedDefault !== undefined ? { defaultValue: resolvedDefault } : {}),
    },
    env,
    explicitInstance,
  );

  const total = items.length;
  const slotPropsList = items.map(
    (item, index): SegmentSlotProps => ({
      value: item.value,
      disabled: item.disabled,
      hasGlyph: item.glyphIcon !== undefined || item.glyphText !== undefined,
      index,
      total,
    }),
  );
  for (const sp of slotPropsList) instance.part('segment', sp);

  const glyphSize = resolveGlyphSize(env.tokens, size, density ?? env.density);
  const shared = { instance, context, density, size };
  const children: Array<NativeElement | null> = [];
  for (let i = 0; i < total; i += 1) {
    const item = items[i];
    const sp = slotPropsList[i];
    if (item === undefined || sp === undefined) continue;
    if (i > 0)
      children.push(
        renderPart({ ...shared, part: instance.part('divider', { value: item.value }) }),
      );
    const glyphNode =
      item.glyphIcon !== undefined ? svg(item.glyphIcon).size(glyphSize) : item.glyphText;
    // Lift the selected content without moving its hit target or focus ring.
    const lift = {
      position: 'relative',
      inset: {
        top: instance.getState().value === item.value ? -env.tokens.space.s2 : env.tokens.space.s0,
      },
    } as const;
    const glyphEl = renderPart({
      styleOverride: lift,
      ...shared,
      part: instance.part('glyph', sp),
      container: 'row',
      children: glyphNode !== undefined ? [glyphNode] : [],
    });
    const labelEl = renderPart({
      styleOverride: lift,
      ...shared,
      part: instance.part('label', sp),
      children: [item.label],
    });
    children.push(
      renderPart({
        ...shared,
        part: instance.part('segment', sp),
        container: 'row',
        focused: item.focused,
        tooltip: item.tooltip,
        styleOverride: fullWidth === true ? { flexGrow: env.tokens.space.s1 } : undefined,
        children: [glyphEl, labelEl],
      }),
    );
  }
  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'row',
      styleOverride: fullWidth === true ? { width: 'full' } : undefined,
      children,
    }) ?? div().id(options.id)
  );
}

function readFlags(o: SegmentedControlOptions) {
  return {
    ariaLabel: o.ariaLabel,
    disabled: o.disabled === true,
    readOnly: o.readOnly === true,
    loop: o.loop ?? true,
    fullWidth: o.fullWidth === true,
  };
}

function projectSegmentState(
  s: SegmentedStoreState,
  ctx: {
    readonly key: string;
    readonly props: { readonly disabled?: boolean | undefined };
    readonly api: SegmentedControlApi;
  },
): SegmentPartState {
  return {
    selected: s.value === ctx.key,
    disabled: ctx.api.isItemDisabled(ctx.key, ctx.props.disabled),
    readOnly: s.readOnly,
    focused: s.focusedKey === ctx.key,
  };
}

function resolveGlyphSize(
  t: ReturnType<typeof resolveRenderEnvironment>['tokens'],
  size: KitSize | undefined,
  density: KitDensity | undefined,
): number {
  if (size !== undefined) {
    return {
      xs: t.control.iconXs,
      sm: t.control.iconSm,
      md: t.control.iconMd,
      lg: t.control.iconLg,
    }[size];
  }
  return density === 'compact' ? t.density.compact.glyph : t.density.regular.glyph;
}
