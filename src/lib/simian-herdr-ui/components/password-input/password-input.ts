/**
 * Headless single-line `password-input` primitive and GPUI adapter renderer.
 *
 * Composes `behaviors/text-entry.ts` for secret editing (ArrowLeft, ArrowRight,
 * Home, and End, plus Backspace, Delete, Escape, and Enter submit), layers
 * controlled and uncontrolled reveal state with cancelable `onRevealedChange`,
 * and delegates live masking to `renderHostedInputEditor` so `InputState.new`
 * is never called during render.
 */

import type { InputState } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  type RenderPartOptions,
  renderPart,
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
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ChangeSource,
  type ControllerHandle,
  createChange,
  createController,
} from '../../store.ts';

export type PasswordRevealChangeReason = 'reveal-toggle' | 'reset' | 'imperative';

interface PasswordInputBehavior extends TextEntryBehavior {
  readonly toggleReveal: (source?: ChangeSource) => boolean;
  readonly setRevealed: (
    revealed: boolean,
    details?: ChangeDispatchOptions<PasswordRevealChangeReason>,
  ) => boolean;
  readonly isRevealed: () => boolean;
}

export type PasswordInputController = ControllerHandle<PasswordInputBehavior>;

interface PasswordInputOptions extends PrimitiveBaseOptions, TextEntryOptions {
  readonly revealed?: boolean | undefined;
  readonly defaultRevealed?: boolean | undefined;
  readonly revealable?: boolean | undefined;
  readonly onRevealedChange?:
    | ((revealed: boolean, details: ChangeDetails<PasswordRevealChangeReason>) => void)
    | undefined;
  readonly ariaLabel?: string | undefined;
  readonly ariaLabelledBy?: string | undefined;
  readonly ariaDescribedBy?: string | undefined;
  readonly validationMessage?: string | undefined;
  readonly hasNativeEditor?: boolean | undefined;
  readonly controller?: PasswordInputController | undefined;
}

type PasswordInputPartState = Pick<
  TextEntryStateSlice,
  'disabled' | 'readOnly' | 'invalid' | 'pending' | 'focused'
> & { readonly active: boolean };

type PasswordInputStoreState = TextEntryStateSlice & {
  readonly revealed: boolean;
  readonly initialRevealed: boolean;
} & ReturnType<typeof buildPasswordMeta>;

export interface PasswordInputRenderOptions
  extends Omit<PasswordInputOptions, 'hasNativeEditor' | 'strict'> {
  readonly id: string;
  readonly inputState?: InputState | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly onFocusChange?: ((focused: boolean) => void) | undefined;
  readonly instance?: PasswordInputPrimitiveInstance | undefined;
}

export const passwordInputPrimitive = definePrimitive({
  name: 'password-input',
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
    revealed: 'boolean',
    defaultRevealed: 'boolean',
    revealable: 'boolean',
    onRevealedChange: 'callback',
    ariaLabel: 'string',
    ariaLabelledBy: 'string',
    ariaDescribedBy: 'string',
    validationMessage: 'string',
    hasNativeEditor: 'boolean',
    controller: 'value',
  },
  state: (opts: PasswordInputOptions): PasswordInputStoreState => ({
    ...initialTextEntryState(opts),
    revealed: opts.revealed ?? opts.defaultRevealed ?? false,
    initialRevealed: opts.defaultRevealed === true,
    ...buildPasswordMeta(opts),
  }),
  controlled: ['value', 'revealed'],
  sync: (opts: PasswordInputOptions, cur: PasswordInputStoreState) => ({
    ...syncTextEntryState(opts, cur),
    ...(opts.revealed !== undefined ? { revealed: opts.revealed } : {}),
    ...buildPasswordMeta(opts),
  }),
  api: (ctx): PasswordInputBehavior => {
    const textEntry = createTextEntry(ctx);
    const change = createChange(ctx);
    const canReveal = () => ctx.store.get().revealable && !ctx.store.get().disabled;
    return {
      ...textEntry,
      reset: (source: ChangeSource = 'programmatic') => {
        const val = textEntry.reset(source);
        const rev = canReveal()
          ? change('revealed', ctx.store.get().initialRevealed, { reason: 'reset', source })
          : false;
        return val || rev;
      },
      isRevealed: () => canReveal() && change.latest('revealed'),
      setRevealed: (next, details) =>
        canReveal() &&
        change('revealed', next, {
          reason: details?.reason ?? 'imperative',
          source: details?.source,
        }),
      toggleReveal: (source = 'pointer') =>
        canReveal() &&
        change('revealed', !change.latest('revealed'), { reason: 'reveal-toggle', source }),
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, PasswordInputPartState>({ state: partState, attrs: dataAttrs }),
    field: slot<BaseSlotProps, PasswordInputPartState>({ state: partState, attrs: dataAttrs }),
    editor: slot<BaseSlotProps, PasswordInputPartState>({
      role: 'textbox',
      focus: (s) => (s.hasNativeEditor ? 'native' : 'tab-stop'),
      keys: ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Backspace', 'Delete', 'Enter', 'Escape'],
      state: partState,
      attrs: (s, ctx) => editorAttrs(s, ctx.id),
      on: {
        keyDown: (ev, { state, api }) => {
          if (state.hasNativeEditor) return;
          api.handleKeyDown(ev);
        },
        focus: ({ api }) => api.setFocused(true),
        blur: ({ api }) => api.setFocused(false),
      },
    }),
    reveal: slot<BaseSlotProps, PasswordInputPartState>({
      role: 'button',
      focus: 'tab-stop',
      present: (s) => s.revealable,
      state: (s) => ({ ...partState(s), focused: false }),
      attrs: (s) => ({
        'aria-pressed': isRevealedState(s) ? 'true' : 'false',
        'aria-label': isRevealedState(s) ? 'Hide password' : 'Show password',
        ...(s.disabled ? { 'aria-disabled': 'true' as const } : {}),
        ...(isRevealedState(s) ? { 'data-revealed': '' } : {}),
      }),
      press: ({ api }, ev) => api.toggleReveal(ev?.source ?? 'pointer'),
    }),
    message: slot<BaseSlotProps, PasswordInputPartState>({
      present: (s) => s.validationMessage.length > 0,
      state: partState,
      attrs: (s) => ({
        'aria-live': s.invalid ? 'assertive' : 'polite',
        ...(s.invalid ? { 'data-invalid': '' } : {}),
      }),
    }),
  }),
  agent: {
    actions: [
      'setValue',
      'setSelection',
      'selectAll',
      'insertText',
      'clear',
      'reset',
      'submit',
      'toggleReveal',
      'setRevealed',
    ],
  },
});

type PasswordInputPrimitiveInstance = ReturnType<typeof passwordInputPrimitive.create>;
type PartExtra = Omit<RenderPartOptions, 'instance' | 'part' | 'context' | 'tone' | 'density'>;

/** Creates an external imperative controller for a `password-input` instance. */
export function createPasswordInputController(): PasswordInputController {
  return createController<PasswordInputBehavior>();
}

/** Renders a `password-input` component into a GPUI `NativeElement`. */
export function renderPasswordInput(
  context: KitRenderContext | undefined,
  opts: PasswordInputRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const addr = formatPartAddress(opts.id, 'editor', '');
  const hasNativeEditor =
    opts.disabled !== true &&
    (opts.inputState !== undefined || env.host?.getInputState(addr) !== undefined);
  const instance = mountPrimitive(
    passwordInputPrimitive,
    { ...opts, hasNativeEditor },
    env,
    opts.instance,
  );
  const s = instance.getState();
  const revealed = isRevealedState(s);
  const isFocused = isHostedEditorFocused(env.host, addr, s.disabled, s.focused, opts.focused);
  const partEl = (part: RenderPartOptions['part'], extra?: PartExtra) =>
    renderPart({ instance, context, tone: opts.tone, density: opts.density, part, ...extra });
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
    masked: !revealed,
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
  const fieldEl = partEl(instance.part('field'), {
    container: 'row',
    focused: isFocused,
    tooltip: opts.tooltip,
    children: [
      partEl(instance.part('editor'), {
        container: 'row',
        focused: isFocused,
        children: [surface],
      }),
      partEl(instance.part('reveal'), { container: 'row', children: [revealed ? 'Hide' : 'Show'] }),
    ],
  });
  const msgPart = instance.part('message');
  const messageEl = partEl(s.invalid ? { ...msgPart, role: 'alert' as const } : msgPart, {
    children: s.validationMessage.length > 0 ? [s.validationMessage] : [],
  });
  return (
    partEl(instance.part('root'), { container: 'column', children: [fieldEl, messageEl] }) ??
    div().id(opts.id)
  );
}

function isRevealedState(s: PasswordInputStoreState): boolean {
  return s.revealable && !s.disabled && s.revealed;
}

function dataAttrs(s: PasswordInputStoreState) {
  return {
    ...(s.disabled && { 'data-disabled': '' }),
    ...(s.readOnly && { 'data-readonly': '' }),
    ...(s.invalid && { 'data-invalid': '' }),
    ...(s.pending && { 'data-pending': '' }),
    ...(isRevealedState(s) && { 'data-revealed': '' }),
  };
}

function editorAttrs(s: PasswordInputStoreState, id: string) {
  const describedBy = [s.ariaDescribedBy, s.validationMessage ? `${id}-message` : '']
    .filter(Boolean)
    .join(' ');
  return {
    ...dataAttrs(s),
    ...(s.ariaLabel !== undefined && { 'aria-label': s.ariaLabel }),
    ...(s.ariaLabelledBy !== undefined && { 'aria-labelledby': s.ariaLabelledBy }),
    ...(s.placeholder && { 'aria-placeholder': s.placeholder }),
    ...(s.invalid && { 'aria-invalid': 'true' as const }),
    ...(s.readOnly && { 'aria-readonly': 'true' }),
    ...(s.required && { 'aria-required': 'true' }),
    ...(describedBy && { 'aria-describedby': describedBy }),
    ...(s.disabled && { 'aria-disabled': 'true' as const }),
    ...(s.pending && { 'aria-busy': 'true' as const }),
  };
}

function partState(s: PasswordInputStoreState): PasswordInputPartState {
  const { disabled, readOnly, invalid, pending, focused } = s;
  return { disabled, readOnly, invalid, pending, focused, active: isRevealedState(s) };
}

function buildPasswordMeta(o: PasswordInputOptions) {
  return {
    revealable: o.revealable !== false,
    ariaLabel: o.ariaLabel,
    ariaLabelledBy: o.ariaLabelledBy,
    ariaDescribedBy: o.ariaDescribedBy,
    validationMessage: o.validationMessage ?? '',
    hasNativeEditor: o.hasNativeEditor === true,
  };
}
