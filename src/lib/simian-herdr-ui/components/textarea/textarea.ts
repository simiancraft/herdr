/**
 * Headless `textarea` primitive and GPUI adapter renderer.
 *
 * Composes `behaviors/text-entry.ts` in multiline mode (Enter inserts newlines,
 * Ctrl+Enter or Cmd+Enter submits, with ArrowLeft, ArrowRight, Home, and End
 * navigation, selection ranges, and maxLength clamping) and mounts the native
 * multiline editor lazily through `renderHostedTextareaEditor`.
 */

import type { TextareaState } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  createHostedSelectionSource,
  renderHostedTextareaEditor,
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
import type { KitDensity, KitSize, SkinPartStyle } from '../../skins/contract.ts';
import type { KitTokens } from '../../skins/tokens.ts';
import { type ControllerHandle, createController } from '../../store.ts';

type TextareaController = ControllerHandle<TextEntryBehavior>;
type TextareaStoreState = TextEntryStateSlice & ReturnType<typeof buildTextareaFields>;

interface TextareaOptions extends PrimitiveBaseOptions, TextEntryOptions {
  readonly rows?: number | undefined;
  readonly maxRows?: number | undefined;
  readonly autoGrow?: readonly [number, number] | undefined;
  readonly softWrap?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly hint?: string | undefined;
  readonly showCount?: boolean | undefined;
  readonly validationMessage?: string | undefined;
  readonly hasNativeEditor?: boolean | undefined;
  readonly controller?: TextareaController | undefined;
}

interface TextareaRenderOptions extends Omit<TextareaOptions, 'id' | 'hasNativeEditor'> {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly textareaState?: TextareaState | undefined;
  readonly instance?: ReturnType<typeof textareaPrimitive.create> | undefined;
}

const DEFAULT_ROWS = 3;
const KEYS = [
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'Enter',
  'Backspace',
  'Delete',
  'typeahead',
] as const;

export const textareaPrimitive = definePrimitive({
  name: 'textarea',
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
    defaultSelection: 'list',
    onValueChange: 'callback',
    onSubmit: 'callback',
    rows: 'number',
    maxRows: 'number',
    autoGrow: 'list',
    softWrap: 'boolean',
    ariaLabel: 'string',
    hint: 'string',
    showCount: 'boolean',
    validationMessage: 'string',
    hasNativeEditor: 'boolean',
    controller: 'value',
  },
  state: (options: TextareaOptions): TextareaStoreState => ({
    ...initialTextEntryState(options),
    ...buildTextareaFields(options),
  }),
  controlled: ['value'],
  sync: (options: TextareaOptions, prev: TextareaStoreState): Partial<TextareaStoreState> => ({
    ...syncTextEntryState(options, prev),
    ...buildTextareaFields(options),
  }),
  api: (context): TextEntryBehavior => createTextEntry(context, { multiline: true }),
  slots: (slot) => ({
    root: slot<BaseSlotProps, TextareaStoreState>({
      state: (s) => s,
      attrs: (s) => ({
        'data-rows': String(s.rows),
        'data-soft-wrap': String(s.softWrap),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        ...(s.readOnly ? { 'data-readonly': '' } : {}),
        ...(s.invalid ? { 'data-invalid': '' } : {}),
        ...(s.pending ? { 'aria-busy': 'true', 'data-pending': '' } : {}),
      }),
    }),
    field: slot<BaseSlotProps, TextareaStoreState>({
      role: 'textbox',
      focus: (s) => (s.hasNativeEditor ? 'native' : 'tab-stop'),
      keys: KEYS,
      state: (s) => s,
      attrs: (s, { id }) => ({
        id: `${id}-field`,
        'aria-label': s.ariaLabel,
        'aria-multiline': 'true',
        ...(s.placeholder ? { 'aria-placeholder': s.placeholder } : {}),
        ...(s.invalid ? { 'aria-invalid': 'true', 'data-invalid': '' } : {}),
        ...(s.readOnly ? { 'aria-readonly': 'true', 'data-readonly': '' } : {}),
        ...(s.required ? { 'aria-required': 'true', 'data-required': '' } : {}),
        ...(s.disabled ? { 'data-disabled': '' } : {}),
        ...(s.validationMessage ? { 'aria-describedby': `${id}-message` } : {}),
        ...(s.invalid && s.validationMessage ? { 'aria-errormessage': `${id}-message` } : {}),
        'data-value-length': String(s.value.length),
        ...(s.maxLength !== null ? { 'data-max-length': String(s.maxLength) } : {}),
      }),
      on: {
        keyDown: (event, { state, api }) => {
          if (state.hasNativeEditor) return;
          api.handleKeyDown(event);
        },
        focus: ({ api }) => api.setFocused(true),
        blur: ({ api }) => api.setFocused(false),
      },
    }),
    editor: slot<BaseSlotProps, TextareaStoreState>({ role: 'presentation', state: (s) => s }),
    footer: slot<BaseSlotProps, TextareaStoreState>({
      present: (s) => s.showCount || s.maxLength !== null || s.hint.length > 0,
      state: (s) => s,
    }),
    message: slot<BaseSlotProps, TextareaStoreState>({
      role: 'status',
      present: (s) => s.validationMessage.length > 0,
      state: (s) => s,
      attrs: (s, { id }) => ({
        id: `${id}-message`,
        'aria-live': s.invalid ? 'assertive' : 'polite',
      }),
    }),
  }),
  agent: { actions: ['setValue', 'insertText', 'clear', 'reset', 'submit', 'selectAll'] },
});

/** Creates an external imperative controller for a `textarea` instance. */
export function createTextareaController(): TextareaController {
  return createController<TextEntryBehavior>();
}

/** Renders a `textarea` component into a GPUI `NativeElement` using the active skin. */
export function renderTextarea(
  context: KitRenderContext | undefined,
  options: TextareaRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const {
    density,
    size,
    focused,
    tooltip,
    textareaState,
    instance: explicit,
    ...primOpts
  } = options;
  const address = formatPartAddress(options.id, 'field', '');
  const hasNativeEditor =
    options.disabled !== true &&
    (textareaState !== undefined || env.host?.getTextareaState(address) !== undefined);
  const instance = mountPrimitive(
    textareaPrimitive,
    { ...primOpts, hasNativeEditor },
    env,
    explicit,
  );
  const s = instance.getState();
  const isFocused =
    !s.disabled && (focused === true || s.focused || (env.host?.isPartFocused(address) ?? false));
  const shared = { instance, context, density, size };

  const hosted = renderHostedTextareaEditor({
    id: `${instance.id}-hosted`,
    address,
    host: env.host,
    textareaState,
    tokens: env.tokens,
    value: s.value,
    placeholder: s.placeholder,
    disabled: s.disabled,
    readOnly: s.readOnly,
    focused: isFocused,
    rows: s.rows,
    autoGrow: s.autoGrow ?? undefined,
    softWrap: s.softWrap,
    selectionRange: [s.selectionStart, s.selectionEnd],
    selectionRequest:
      s.selectionRequestId > 0
        ? { id: s.selectionRequestId, range: [s.selectionStart, s.selectionEnd] }
        : undefined,
    selectionSource: createHostedSelectionSource(instance, (cur) => cur.value),
    onValueChange: (next) => {
      instance.api.setValue(next, { reason: 'input', source: 'keyboard' });
    },
    onSelectionChange: ([start, end]) => {
      instance.api.syncNativeSelection(start, end);
    },
    onSubmit: () => {
      instance.api.submit();
    },
    onFocusChange: (next) => instance.api.setFocused(next),
  });

  const editorEl = renderPart({
    ...shared,
    part: instance.part('editor'),
    container: 'column',
    children: [hosted],
  });
  const heightStyle = computeFieldHeightStyle(env.tokens, density ?? env.density ?? 'regular', s);
  const fieldEl = renderPart({
    ...shared,
    part: instance.part('field'),
    container: 'column',
    focused: isFocused,
    styleOverride: heightStyle,
    children: [editorEl],
  });
  if (fieldEl !== null && heightStyle.maxHeight !== undefined) fieldEl.overflow_y_scroll();

  const footerEl = renderPart({
    ...shared,
    part: instance.part('footer'),
    container: 'row',
    children: buildFooterChildren(instance.id, s),
  });
  const messageEl = renderPart({
    ...shared,
    part: instance.part('message'),
    children: s.validationMessage ? [s.validationMessage] : [],
  });
  return (
    renderPart({
      ...shared,
      part: instance.part('root'),
      container: 'column',
      tooltip,
      children: [fieldEl, footerEl, messageEl],
    }) ?? div().id(options.id)
  );
}

function buildTextareaFields(options: TextareaOptions) {
  const validationMessage = options.validationMessage ?? '';
  const pos = (n: number | undefined, fb: number) =>
    typeof n === 'number' && Number.isFinite(n) && n >= 1 ? Math.trunc(n) : fb;
  const rows = pos(options.rows, DEFAULT_ROWS);
  const ag = options.autoGrow;
  const autoGrow: readonly [number, number] | null = ag
    ? [pos(ag[0], DEFAULT_ROWS), Math.max(pos(ag[0], DEFAULT_ROWS), pos(ag[1], DEFAULT_ROWS))]
    : null;
  const maxRows = autoGrow
    ? autoGrow[1]
    : options.maxRows === undefined
      ? rows
      : Number.isFinite(options.maxRows) && options.maxRows > 0
        ? Math.max(rows, Math.trunc(options.maxRows))
        : null;
  return {
    invalid: options.invalid ?? validationMessage.length > 0,
    rows: autoGrow ? pos(options.rows, autoGrow[0]) : rows,
    maxRows,
    autoGrow,
    softWrap: options.softWrap !== false,
    ariaLabel: options.ariaLabel ?? (options.placeholder || 'Multiline text input'),
    hint: options.hint ?? '',
    showCount: options.showCount === true,
    validationMessage,
    hasNativeEditor: options.hasNativeEditor === true,
  };
}

function computeFieldHeightStyle(
  tokens: KitTokens,
  density: KitDensity,
  s: TextareaStoreState,
): SkinPartStyle {
  const lineH = density === 'compact' ? tokens.lineHeight.sm : tokens.lineHeight.body;
  const padY = density === 'compact' ? tokens.space.s6 : tokens.space.s8;
  const chrome = padY * 2 + tokens.stroke.hairline * 2;
  const minR = s.autoGrow ? s.autoGrow[0] : s.rows;
  const maxR = s.autoGrow ? s.autoGrow[1] : s.maxRows;
  return {
    minHeight: minR * lineH + chrome,
    ...(maxR !== null ? { maxHeight: maxR * lineH + chrome } : {}),
  };
}

function buildFooterChildren(id: string, s: TextareaStoreState): NativeElement[] {
  const items: NativeElement[] = s.hint ? [div().id(`${id}-hint`).child(s.hint)] : [];
  if (s.showCount || s.maxLength !== null) {
    if (!s.hint) items.push(div().flex_1());
    const count =
      s.maxLength !== null ? `${s.value.length} / ${s.maxLength}` : `${s.value.length} chars`;
    items.push(div().id(`${id}-count`).child(count));
  }
  return items;
}
