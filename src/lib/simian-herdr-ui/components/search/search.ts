/**
 * Headless `search` primitive and GPUI adapter renderer.
 *
 * Filter and query search bar for lists, lanes, and rosters. Composes
 * `behaviors/text-entry.ts` (`createTextEntry` with `{ clearOnEscape: true }`),
 * renders the inner editor via `renderHostedInputEditor` (never calling
 * `InputState.new` during render), and composes `renderKeyboardHint` for
 * empty-state shortcut hints.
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
  type TextEntryOptions,
  type TextEntryStateSlice,
} from '../../behaviors/text-entry.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity } from '../../skins/contract.ts';
import { renderKeyboardHint } from '../keyboard-hint/keyboard-hint.ts';

interface SearchOptions extends PrimitiveBaseOptions, TextEntryOptions {
  readonly ariaLabel?: string | undefined;
  readonly iconGlyph?: string | undefined;
  readonly clearLabel?: string | undefined;
  readonly resultCount?: number | undefined;
  readonly shortcutKeys?: readonly string[] | undefined;
  readonly shortcutJoiner?: string | undefined;
  readonly hasNativeEditor?: boolean | undefined;
}

type SearchPartState = Pick<
  TextEntryStateSlice,
  'disabled' | 'readOnly' | 'invalid' | 'pending' | 'focused'
> & { readonly active: boolean };

interface SearchStoreState extends TextEntryStateSlice {
  readonly ariaLabel: string;
  readonly iconGlyph: string | undefined;
  readonly clearLabel: string;
  readonly resultCount: number | undefined;
  readonly shortcutKeys: readonly string[];
  readonly shortcutJoiner: string;
  readonly hasNativeEditor: boolean;
}

interface SearchRenderOptions extends Omit<SearchOptions, 'id' | 'hasNativeEditor'> {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly inputState?: InputState | undefined;
  readonly instance?: SearchPrimitiveInstance | undefined;
}

export const searchPrimitive = definePrimitive({
  name: 'search',
  controlled: ['value'],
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
    iconGlyph: 'string',
    clearLabel: 'string',
    resultCount: 'number',
    shortcutKeys: 'list',
    shortcutJoiner: 'string',
    hasNativeEditor: 'boolean',
  },
  state: (options: SearchOptions): SearchStoreState => ({
    ...initialTextEntryState(options),
    ...buildMeta(options),
  }),
  sync: (options: SearchOptions, prev: SearchStoreState): Partial<SearchStoreState> => ({
    ...syncTextEntryState(options, prev),
    ...buildMeta(options),
  }),
  api: (context) =>
    createTextEntry<SearchOptions, SearchStoreState>(context, { clearOnEscape: true }),
  slots: (slot) => ({
    root: slot<BaseSlotProps, SearchPartState>({
      role: 'search',
      state: projectPartState,
      attrs: (s) => ({ 'aria-label': s.ariaLabel, ...stateAttrs(s) }),
    }),
    icon: slot<BaseSlotProps, SearchPartState>({ role: 'presentation', state: projectPartState }),
    input: slot<BaseSlotProps, SearchPartState>({
      role: 'searchbox',
      focus: (s) => (s.hasNativeEditor ? 'native' : 'tab-stop'),
      keys: ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Backspace', 'Delete', 'Enter', 'Escape'],
      state: projectPartState,
      attrs: (s) => ({
        'aria-label': s.ariaLabel,
        ...(s.placeholder.length > 0 ? { 'aria-placeholder': s.placeholder } : {}),
        ...(s.readOnly ? { 'aria-readonly': 'true' } : {}),
        ...(s.required ? { 'aria-required': 'true' } : {}),
        ...(s.invalid ? { 'aria-invalid': 'true' } : {}),
        ...stateAttrs(s),
      }),
      on: {
        keyDown: (event, { state, api }) => {
          if (state.hasNativeEditor) {
            if (event.key === 'Escape' && !state.readOnly && state.value.length > 0) {
              api.clear('keyboard');
              event.stopPropagation();
            }
            return;
          }
          api.handleKeyDown(event);
        },
        focus: ({ api }) => api.setFocused(true),
        blur: ({ api }) => api.setFocused(false),
      },
    }),
    count: slot<BaseSlotProps, SearchPartState>({
      role: 'status',
      present: (s) => s.resultCount !== undefined,
      state: projectPartState,
      attrs: (s) => ({
        'aria-live': 'polite',
        ...(s.resultCount === 0 ? { 'data-zero-matches': '' } : {}),
      }),
    }),
    spinner: slot<BaseSlotProps, SearchPartState>({
      role: 'presentation',
      present: (s) => s.pending,
      state: projectPartState,
    }),
    clear: slot<BaseSlotProps, SearchPartState>({
      role: 'button',
      focus: 'tab-stop',
      present: (s) => s.value.length > 0 && !s.disabled && !s.readOnly,
      state: (s) => ({ ...projectPartState(s), focused: false }),
      attrs: (s) => ({ 'aria-label': s.clearLabel }),
      press: ({ api }, event) => {
        api.clear(event?.source ?? 'pointer');
      },
    }),
    shortcut: slot<BaseSlotProps, SearchPartState>({
      role: 'presentation',
      present: (s) => s.shortcutKeys.length > 0 && s.value.length === 0,
      state: projectPartState,
    }),
  }),
  agent: { actions: ['setValue', 'clear', 'reset', 'submit'] },
});

type SearchPrimitiveInstance = ReturnType<typeof searchPrimitive.create>;

type PartExtra = Omit<RenderPartOptions, 'instance' | 'part' | 'context' | 'density' | 'container'>;

/** Renders a `search` component into a GPUI `NativeElement` using the active skin. */
export function renderSearch(
  context: KitRenderContext | undefined,
  options: SearchRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { density, focused, tooltip, inputState, instance: explicit, ...primOpts } = options;
  const inputAddr = formatPartAddress(options.id, 'input', '');
  const hasNativeEditor =
    options.disabled !== true &&
    (inputState !== undefined || env.host?.getInputState(inputAddr) !== undefined);
  const instance = mountPrimitive(searchPrimitive, { ...primOpts, hasNativeEditor }, env, explicit);
  const s = instance.getState();
  const effectiveDensity = density ?? env.density;
  const isFocused = isHostedEditorFocused(env.host, inputAddr, s.disabled, s.focused, focused);
  const row = (part: RenderPartOptions['part'], extra?: PartExtra) =>
    renderPart({ instance, context, density: effectiveDensity, container: 'row', part, ...extra });

  const editor = renderHostedInputEditor({
    id: `${options.id}-editor`,
    address: inputAddr,
    host: env.host,
    inputState,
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
    onFocusChange: (next) => instance.api.setFocused(next),
  });
  const count = s.resultCount;
  const shortcutPart = instance.part('shortcut');
  const hint = shortcutPart.present
    ? [
        renderKeyboardHint(context, {
          id: `${options.id}-shortcut-hint`,
          keys: s.shortcutKeys,
          joiner: s.shortcutJoiner,
          disabled: s.disabled,
          density: effectiveDensity,
        }),
      ]
    : undefined;

  return (
    row(instance.part('root'), {
      focused: isFocused,
      tooltip,
      children: [
        row(instance.part('icon'), {
          focused: isFocused,
          ...(s.iconGlyph === undefined ? { sign: 'search' } : { children: [s.iconGlyph] }),
        }),
        row(instance.part('input'), { focused: isFocused, children: [editor] }),
        row(instance.part('count'), {
          tone: count === 0 ? 'warning' : 'neutral',
          children: count === undefined ? [] : [count === 1 ? '1 match' : `${count} matches`],
        }),
        row(instance.part('spinner'), { pendingIndicator: true }),
        row(instance.part('clear'), {
          sign: 'close',
          passKeysTo: { address: inputAddr, isTextField: true },
        }),
        row(shortcutPart, { children: hint }),
      ],
    }) ?? div().id(options.id)
  );
}

function buildMeta(options: SearchOptions): Omit<SearchStoreState, keyof TextEntryStateSlice> {
  const rawCount = options.resultCount;
  return {
    ariaLabel: options.ariaLabel ?? 'Search',
    iconGlyph: options.iconGlyph,
    clearLabel: options.clearLabel ?? 'Clear search',
    resultCount:
      rawCount !== undefined && Number.isFinite(rawCount)
        ? Math.max(0, Math.trunc(rawCount))
        : undefined,
    shortcutKeys: (options.shortcutKeys ?? []).map((k) => k.trim()).filter((k) => k.length > 0),
    shortcutJoiner: options.shortcutJoiner ?? '',
    hasNativeEditor: options.hasNativeEditor === true,
  };
}

function stateAttrs(s: SearchStoreState) {
  return {
    ...(s.pending ? { 'aria-busy': 'true' as const, 'data-pending': '' } : {}),
    ...(s.disabled ? { 'data-disabled': '' } : {}),
    ...(s.readOnly ? { 'data-readonly': '' } : {}),
    ...(s.invalid ? { 'data-invalid': '' } : {}),
    ...(s.value.length > 0 ? { 'data-has-value': '' } : {}),
  };
}

function projectPartState({
  disabled,
  readOnly,
  invalid,
  pending,
  focused,
  value,
}: SearchStoreState): SearchPartState {
  return {
    disabled,
    readOnly,
    invalid,
    pending,
    focused: !disabled && focused,
    active: value.length > 0,
  };
}
