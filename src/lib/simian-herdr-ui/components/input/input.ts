/**
 * Headless single-line `input` primitive and GPUI adapter renderer.
 *
 * Composes `behaviors/text-entry.ts` for controlled and uncontrolled text,
 * UTF-16 selection ranges, headless keyboard editing (ArrowLeft, ArrowRight,
 * Home, End, Backspace, Delete, Escape, and Enter submit), and validation flags,
 * while delegating live editing to `renderHostedInputEditor` so `InputState.new`
 * is never called during render.
 */

import type { InputState } from 'gpui-base';
import { div, type NativeElement, svg } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  renderSlotPendingMark,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  createHostedSelectionSource,
  isHostedEditorFocused,
  renderHostedInputEditor,
} from '../../adapter/text-host.ts';
import {
  createTextEntry,
  initialTextEntryState,
  syncTextEntryState,
  type TextEntryBehavior,
  type TextEntryOptions,
  type TextEntryStateSlice,
} from '../../behaviors/text-entry.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitTone } from '../../skins/contract.ts';
import { type ControllerHandle, createController } from '../../store.ts';

export type InputController = ControllerHandle<TextEntryBehavior>;

interface InputOptions extends PrimitiveBaseOptions, TextEntryOptions {
  readonly ariaLabel?: string | undefined;
  readonly ariaLabelledBy?: string | undefined;
  readonly ariaDescribedBy?: string | undefined;
  readonly validationMessage?: string | undefined;
  readonly clearable?: boolean | undefined;
  readonly clearOnEscape?: boolean | undefined;
  readonly clearLabel?: string | undefined;
  readonly hasLeading?: boolean | undefined;
  readonly hasTrailing?: boolean | undefined;
  readonly hasNativeEditor?: boolean | undefined;
  readonly controller?: InputController | undefined;
}

type InputPartState = Pick<
  TextEntryStateSlice,
  'disabled' | 'readOnly' | 'invalid' | 'pending' | 'focused'
>;
type InputStoreState = TextEntryStateSlice & ReturnType<typeof buildInputMeta>;

export interface InputRenderOptions
  extends Omit<InputOptions, 'hasLeading' | 'hasTrailing' | 'hasNativeEditor' | 'strict'> {
  readonly id: string;
  readonly inputState?: InputState | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly leadingText?: string | undefined;
  readonly leadingIcon?: string | undefined;
  readonly leadingZone?: NativeElement | null | undefined;
  readonly trailingText?: string | undefined;
  readonly trailingIcon?: string | undefined;
  readonly trailingZone?: NativeElement | null | undefined;
  readonly onFocusChange?: ((focused: boolean) => void) | undefined;
  readonly instance?: InputPrimitiveInstance | undefined;
}

export const inputPrimitive = definePrimitive({
  name: 'input',
  options: {
    value: 'string',
    defaultValue: 'string',
    placeholder: 'string',
    disabled: 'boolean',
    readOnly: 'boolean',
    required: 'boolean',
    invalid: 'boolean',
    pending: 'boolean',
    maxLength: 'number',
    defaultSelection: 'value',
    onValueChange: 'callback',
    onSubmit: 'callback',
    ariaLabel: 'string',
    ariaLabelledBy: 'string',
    ariaDescribedBy: 'string',
    validationMessage: 'string',
    clearable: 'boolean',
    clearOnEscape: 'boolean',
    clearLabel: 'string',
    hasLeading: 'boolean',
    hasTrailing: 'boolean',
    hasNativeEditor: 'boolean',
    controller: 'value',
  },
  state: (opts: InputOptions): InputStoreState => ({
    ...initialTextEntryState(opts),
    ...buildInputMeta(opts),
  }),
  controlled: ['value'],
  sync: (opts: InputOptions, cur: InputStoreState): Partial<InputStoreState> => ({
    ...syncTextEntryState(opts, cur),
    ...buildInputMeta(opts),
  }),
  api: (ctx): TextEntryBehavior =>
    createTextEntry(ctx, { clearOnEscape: ctx.options().clearOnEscape === true }),
  slots: (slot) => ({
    root: slot<BaseSlotProps, InputPartState>({ state: projectPartState, attrs: fieldDataAttrs }),
    field: slot<BaseSlotProps, InputPartState>({ state: projectPartState, attrs: fieldDataAttrs }),
    leading: slot<BaseSlotProps, InputPartState>({
      role: 'presentation',
      present: (s) => s.hasLeading,
      state: projectPartState,
    }),
    editor: slot<BaseSlotProps, InputPartState>({
      role: 'textbox',
      focus: (s) => (s.hasNativeEditor ? 'native' : 'tab-stop'),
      keys: ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Backspace', 'Delete', 'Enter', 'Escape'],
      state: projectPartState,
      attrs: (s, ctx) => buildEditorAttrs(s, ctx.id),
      on: {
        keyDown: (ev, { state, api }) => {
          if (state.hasNativeEditor) {
            if (ev.key === 'Escape') api.handleKeyDown(ev);
            return;
          }
          api.handleKeyDown(ev);
        },
        focus: ({ api }) => api.setFocused(true),
        blur: ({ api }) => api.setFocused(false),
      },
    }),
    clear: slot<BaseSlotProps, InputPartState>({
      role: 'button',
      focus: 'tab-stop',
      present: (s) => s.clearable && s.value.length > 0 && !s.disabled && !s.readOnly,
      state: (s) => ({ ...projectPartState(s), focused: false }),
      attrs: (s) => ({ 'aria-label': s.clearLabel }),
      press: ({ api }, ev) => api.clear(ev?.source ?? 'pointer'),
    }),
    trailing: slot<BaseSlotProps, InputPartState>({
      role: 'presentation',
      present: (s) => s.hasTrailing || s.pending,
      state: projectPartState,
    }),
    message: slot<BaseSlotProps, InputPartState>({
      present: (s) => s.validationMessage.length > 0,
      state: projectPartState,
      attrs: (s) => ({
        'aria-live': s.invalid ? 'assertive' : 'polite',
        ...(s.invalid ? { 'data-invalid': '' } : {}),
      }),
    }),
  }),
  agent: {
    actions: ['setValue', 'setSelection', 'selectAll', 'insertText', 'clear', 'reset', 'submit'],
  },
});

type InputPrimitiveInstance = ReturnType<typeof inputPrimitive.create>;

/** Creates an external imperative controller for an `input` instance. */
export function createInputController(): InputController {
  return createController<TextEntryBehavior>();
}

/** Renders a single-line `input` component into a GPUI `NativeElement`. */
export function renderInput(
  context: KitRenderContext | undefined,
  opts: InputRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const addr = formatPartAddress(opts.id, 'editor', '');
  const density = opts.density ?? env.density;
  const iconSize = env.tokens.density[density === 'compact' ? 'compact' : 'regular'].glyph;
  const leading = resolveAdornment(opts.leadingZone, opts.leadingIcon, opts.leadingText, iconSize);
  const trailing = resolveAdornment(
    opts.trailingZone,
    opts.trailingIcon,
    opts.trailingText,
    iconSize,
  );
  const hasNativeEditor =
    opts.disabled !== true &&
    (opts.inputState !== undefined || env.host?.getInputState(addr) !== undefined);
  const instance = mountPrimitive(
    inputPrimitive,
    {
      ...opts,
      hasLeading: leading !== undefined,
      hasTrailing: trailing !== undefined,
      hasNativeEditor,
    },
    env,
    opts.instance,
  );
  const s = instance.getState();
  const isFocused = isHostedEditorFocused(env.host, addr, s.disabled, s.focused, opts.focused);
  const shared = { instance, context, tone: opts.tone, density: opts.density };
  const surface = renderHostedInputEditor({
    id: `${opts.id}-surface`,
    address: addr,
    host: env.host,
    inputState: opts.inputState,
    tokens: env.tokens,
    value: s.value,
    placeholder: s.placeholder,
    disabled: s.disabled,
    readOnly: s.readOnly,
    focused: isFocused,
    loading: s.pending,
    selectionRange: [s.selectionStart, s.selectionEnd],
    selectionRequest:
      s.selectionRequestId > 0
        ? { id: s.selectionRequestId, range: [s.selectionStart, s.selectionEnd] }
        : undefined,
    selectionSource: createHostedSelectionSource(instance, (cur) => cur.value),
    onValueChange: (next) => instance.api.setValue(next, { reason: 'input', source: 'keyboard' }),
    onSelectionChange: ([start, end]) => instance.api.syncNativeSelection(start, end),
    onSubmit: () => instance.api.submit(),
    onFocusChange: (next) => {
      instance.api.setFocused(next);
      opts.onFocusChange?.(next);
    },
  });
  const pendingMark = s.pending
    ? renderSlotPendingMark(env, {
        component: 'input',
        part: 'trailing',
        tone: opts.tone,
        density,
        states: ['busy'],
      })
    : null;
  const fieldEl = renderPart({
    ...shared,
    part: instance.part('field'),
    container: 'row',
    focused: isFocused,
    tooltip: opts.tooltip,
    children: [
      renderPart({
        ...shared,
        part: instance.part('leading'),
        container: 'row',
        children: [leading],
      }),
      renderPart({
        ...shared,
        part: instance.part('editor'),
        container: 'row',
        focused: isFocused,
        children: [surface],
      }),
      renderPart({
        ...shared,
        part: instance.part('clear'),
        container: 'row',
        sign: 'close',
        passKeysTo: { address: addr, isTextField: true },
      }),
      renderPart({
        ...shared,
        part: instance.part('trailing'),
        container: 'row',
        children: [pendingMark, trailing],
      }),
    ],
  });
  const msgPart = instance.part('message');
  const messageEl = renderPart({
    ...shared,
    part: s.invalid ? { ...msgPart, role: 'alert' as const } : msgPart,
    children: s.validationMessage.length > 0 ? [s.validationMessage] : [],
  });
  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'column',
      children: [fieldEl, messageEl],
    }) ?? div().id(opts.id)
  );
}

function fieldDataAttrs(s: InputStoreState) {
  return {
    ...(s.disabled ? { 'data-disabled': '' } : {}),
    ...(s.readOnly ? { 'data-readonly': '' } : {}),
    ...(s.invalid ? { 'data-invalid': '' } : {}),
    ...(s.pending ? { 'data-pending': '' } : {}),
  };
}

function buildEditorAttrs(s: InputStoreState, id: string) {
  const msgId = s.validationMessage.length > 0 ? `${id}-message` : undefined;
  const describedBy = [s.ariaDescribedBy, msgId].filter(Boolean).join(' ');
  return {
    ...fieldDataAttrs(s),
    ...(s.ariaLabel !== undefined ? { 'aria-label': s.ariaLabel } : {}),
    ...(s.ariaLabelledBy !== undefined ? { 'aria-labelledby': s.ariaLabelledBy } : {}),
    ...(s.placeholder.length > 0 ? { 'aria-placeholder': s.placeholder } : {}),
    ...(s.invalid ? { 'aria-invalid': 'true' as const } : {}),
    ...(s.readOnly ? { 'aria-readonly': 'true' } : {}),
    ...(s.required ? { 'aria-required': 'true' } : {}),
    ...(describedBy.length > 0 ? { 'aria-describedby': describedBy } : {}),
    ...(s.disabled ? { 'aria-disabled': 'true' as const } : {}),
    ...(s.pending ? { 'aria-busy': 'true' as const } : {}),
  };
}

function projectPartState(s: InputStoreState): InputPartState {
  return {
    disabled: s.disabled,
    readOnly: s.readOnly,
    invalid: s.invalid,
    pending: s.pending,
    focused: s.focused,
  };
}

function buildInputMeta(o: InputOptions) {
  return {
    ariaLabel: o.ariaLabel,
    ariaLabelledBy: o.ariaLabelledBy,
    ariaDescribedBy: o.ariaDescribedBy,
    validationMessage: o.validationMessage ?? '',
    clearable: o.clearable === true,
    clearLabel: o.clearLabel ?? 'Clear',
    hasLeading: o.hasLeading === true,
    hasTrailing: o.hasTrailing === true,
    hasNativeEditor: o.hasNativeEditor === true,
  };
}

function resolveAdornment(
  zone: NativeElement | null | undefined,
  icon: string | undefined,
  text: string | undefined,
  iconSize: number,
): NativeElement | string | undefined {
  return zone ?? (icon !== undefined ? svg(icon).size(iconSize) : text);
}
