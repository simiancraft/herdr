/**
 * Headless `tag` primitive and GPUI adapter renderer.
 *
 * Plate strip with a 1px rule that stays strictly passive by default (zero
 * hover, press, or tab stop) and exposes distinct button targets only when
 * `selectable`, `onPress`, or `removable`/`onRemove` is configured.
 */

import { div, type NativeElement, svg } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import type { KitSign } from '../../adapter/sign.ts';
import type { PressActionDetails } from '../../behaviors/press.ts';
import type { ToggleChangeReason } from '../../behaviors/toggle.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitPressEvent,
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

interface TagApi {
  readonly isSelected: () => boolean;
  readonly setSelected: (next: boolean, d?: ChangeDispatchOptions<ToggleChangeReason>) => boolean;
  readonly toggleSelected: (d?: ChangeDispatchOptions<ToggleChangeReason>) => boolean;
  readonly press: (ev?: KitPressEvent) => boolean;
  readonly remove: (ev?: KitPressEvent) => boolean;
  readonly reset: () => boolean;
}

type TagController = ControllerHandle<TagApi>;
type TagPartState = { selected: boolean; disabled: boolean; pending: boolean };
type TagStoreState = ReturnType<typeof tagFlags> & { selected: boolean; initialSelected: boolean };

interface TagOptions extends PrimitiveBaseOptions {
  readonly label?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly removeAriaLabel?: string | undefined;
  readonly selectable?: boolean | undefined;
  readonly selected?: boolean | undefined;
  readonly defaultSelected?: boolean | undefined;
  readonly onSelectedChange?:
    | ((selected: boolean, details: ChangeDetails<ToggleChangeReason>) => void)
    | undefined;
  readonly onPress?: ((details: PressActionDetails) => unknown) | undefined;
  readonly removable?: boolean | undefined;
  readonly onRemove?: ((details: PressActionDetails) => unknown) | undefined;
  readonly hasGlyph?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly removeDisabled?: boolean | undefined;
  readonly focusableWhenDisabled?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly controller?: TagController | undefined;
}

interface TagRenderOptions extends Omit<TagOptions, 'id' | 'hasGlyph'> {
  readonly id: string;
  readonly glyphText?: string | undefined;
  readonly glyphIcon?: string | undefined;
  readonly glyphZone?: NativeElement | null | undefined;
  readonly removeText?: string | undefined;
  readonly removeIcon?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly tooltip?: string | undefined;
  readonly focused?: boolean | undefined;
  readonly removeFocused?: boolean | undefined;
  readonly instance?: ReturnType<typeof tagPrimitive.create> | undefined;
}

export const tagPrimitive = definePrimitive({
  name: 'tag',
  options: {
    label: 'string',
    ariaLabel: 'string',
    removeAriaLabel: 'string',
    selectable: 'boolean',
    selected: 'boolean',
    defaultSelected: 'boolean',
    onSelectedChange: 'callback',
    onPress: 'action',
    removable: 'boolean',
    onRemove: 'action',
    hasGlyph: 'boolean',
    disabled: 'boolean',
    removeDisabled: 'boolean',
    focusableWhenDisabled: 'boolean',
    pending: 'boolean',
    controller: 'value',
  },
  state: (o: TagOptions): TagStoreState => ({
    ...tagFlags(o),
    selected: o.selected ?? o.defaultSelected ?? false,
    initialSelected: o.defaultSelected ?? o.selected ?? false,
  }),
  controlled: ['selected'],
  sync: (o: TagOptions): Partial<TagStoreState> => ({
    ...tagFlags(o),
    ...(o.defaultSelected !== undefined ? { initialSelected: o.defaultSelected } : {}),
    ...(o.selected !== undefined ? { selected: o.selected } : {}),
  }),
  api: (ctx): TagApi => {
    const change = createChange(ctx);
    const get = ctx.store.get;
    const canSelect = () => get().selectable && !get().disabled && !get().pending;
    const details = (ev?: KitPressEvent): PressActionDetails => ({
      source: ev?.source ?? 'pointer',
      clickCount: ev?.clickCount ?? 1,
    });
    const toggleSelected: TagApi['toggleSelected'] = (d) =>
      canSelect() &&
      change('selected', !change.latest('selected'), {
        reason: d?.reason ?? 'press',
        source: d?.source,
      });
    return {
      isSelected: () => get().selectable && get().selected,
      setSelected: (next, d) =>
        canSelect() &&
        change('selected', next, { reason: d?.reason ?? 'imperative', source: d?.source }),
      toggleSelected,
      press: (ev) => {
        const s = get();
        if (s.disabled || s.pending || !(s.selectable || s.hasOnPress)) return false;
        const d = details(ev);
        if (s.selectable) toggleSelected({ reason: 'press', source: d.source });
        ctx.options().onPress?.(d);
        return true;
      },
      remove: (ev) => {
        const s = get();
        if (!s.removable || s.disabled || s.removeDisabled || s.pending) return false;
        ctx.options().onRemove?.(details(ev));
        return true;
      },
      reset: () =>
        get().selectable && !ctx.isControlled('selected')
          ? change('selected', get().initialSelected, { reason: 'reset', source: 'programmatic' })
          : false,
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, TagPartState>({
      state: projectState,
      attrs: (s) => ({
        ...(s.selectable && s.selected ? { 'data-selected': '' } : {}),
        ...(s.selectable || s.hasOnPress ? { 'data-interactive': '' } : {}),
        ...(s.removable ? { 'data-removable': '' } : {}),
        ...(s.disabled ? { 'data-disabled': '' } : {}),
        ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
      }),
    }),
    action: slot<BaseSlotProps, TagPartState>({
      role: 'button',
      focus: 'tab-stop',
      present: (s) => s.selectable || s.hasOnPress,
      state: projectState,
      attrs: (s) => ({
        ...controlAttrs(s.disabled, s.focusableWhenDisabled, s.pending),
        ...(s.ariaLabel !== undefined ? { 'aria-label': s.ariaLabel } : {}),
        ...(s.selectable ? { 'aria-pressed': s.selected ? 'true' : 'false' } : {}),
        ...(s.selectable && s.selected ? { 'data-selected': '' } : {}),
      }),
      press: ({ api }, ev) => api.press(ev),
    }),
    glyph: slot<BaseSlotProps, TagPartState>({
      role: 'presentation',
      present: (s) => s.hasGlyph,
      state: projectState,
    }),
    label: slot<BaseSlotProps, TagPartState>({
      present: (s) => s.label.length > 0,
      state: projectState,
    }),
    remove: slot<BaseSlotProps, TagPartState>({
      role: 'button',
      focus: 'tab-stop',
      present: (s) => s.removable,
      state: (s) => ({
        selected: false,
        disabled: s.disabled || s.removeDisabled,
        pending: s.pending,
      }),
      attrs: (s) => ({
        ...controlAttrs(s.disabled || s.removeDisabled, s.focusableWhenDisabled, s.pending),
        'aria-label': s.removeAriaLabel ?? (s.label.length > 0 ? `Remove ${s.label}` : 'Remove'),
      }),
      press: ({ api }, ev) => api.remove(ev),
    }),
    spinner: slot<BaseSlotProps, TagPartState>({
      role: 'presentation',
      present: (s) => s.pending,
      state: projectState,
    }),
  }),
  agent: { actions: ['toggleSelected', 'setSelected', 'press', 'remove', 'reset'] },
});

/** Creates an external imperative controller for a `tag` instance. */
export function createTagController(): TagController {
  return createController<TagApi>();
}

/** Renders a `tag` component into a GPUI `NativeElement` using the active skin. */
export function renderTag(
  context: KitRenderContext | undefined,
  options: TagRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const hasGlyph = Boolean(options.glyphZone || options.glyphIcon || options.glyphText);
  const instance = mountPrimitive(tagPrimitive, { ...options, hasGlyph }, env, options.instance);
  const s = instance.getState();
  const density: KitDensity = options.density ?? env.density ?? 'regular';
  const iconSize = env.tokens.density[density].glyph;
  const base = { instance, context, tone: options.tone, density };
  const row = (
    slot: 'root' | 'action' | 'glyph' | 'remove',
    children: readonly (NativeElement | string | null | undefined)[],
    extra?: {
      variant?: string | undefined;
      focused?: boolean | undefined;
      tooltip?: string | undefined;
      sign?: KitSign | undefined;
    },
  ) => renderPart({ ...base, part: instance.part(slot), container: 'row', children, ...extra });

  const glyph = options.glyphZone ?? iconOrText(options.glyphIcon, options.glyphText, iconSize);
  const glyphEl = row('glyph', glyph ? [glyph] : []);
  const labelEl = renderPart({ ...base, part: instance.part('label'), children: [s.label] });
  const spinnerEl = renderPart({ ...base, part: instance.part('spinner'), pendingIndicator: true });
  const removeMark = iconOrText(options.removeIcon, options.removeText, iconSize);
  const removeEl = row('remove', removeMark ? [removeMark] : [], {
    focused: options.removeFocused,
    sign: removeMark ? undefined : 'close',
  });
  const interactive = s.selectable || s.hasOnPress;
  const actionEl = interactive
    ? row('action', [glyphEl, labelEl, spinnerEl], {
        focused: options.focused,
        tooltip: options.tooltip,
      })
    : null;
  const variant = interactive
    ? 'interactive'
    : s.removable
      ? `passive-removable-${density}`
      : 'passive';
  return (
    row('root', interactive ? [actionEl, removeEl] : [glyphEl, labelEl, spinnerEl, removeEl], {
      variant,
      tooltip: interactive ? undefined : options.tooltip,
    }) ?? div().id(options.id)
  );
}

function tagFlags(o: TagOptions) {
  return {
    label: o.label ?? '',
    ariaLabel: o.ariaLabel,
    removeAriaLabel: o.removeAriaLabel,
    selectable: o.selectable === true,
    hasOnPress: o.onPress !== undefined,
    removable: o.removable === true || o.onRemove !== undefined,
    hasGlyph: o.hasGlyph === true,
    disabled: o.disabled === true,
    removeDisabled: o.removeDisabled === true,
    focusableWhenDisabled: o.focusableWhenDisabled === true,
    pending: o.pending === true,
  };
}

function iconOrText(icon: string | undefined, text: string | undefined, size: number) {
  return icon !== undefined ? svg(icon).size(size) : text;
}

function controlAttrs(disabled: boolean, focusableWhenDisabled: boolean, pending: boolean) {
  return {
    ...(pending ? { 'aria-busy': 'true' as const, 'data-pending': '' } : {}),
    ...(pending || (disabled && focusableWhenDisabled) ? { 'aria-disabled': 'true' as const } : {}),
    ...(disabled ? { 'data-disabled': '' } : {}),
  };
}

function projectState(s: TagStoreState): TagPartState {
  return { selected: s.selectable && s.selected, disabled: s.disabled, pending: s.pending };
}
