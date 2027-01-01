/**
 * Headless `token-input` primitive and GPUI adapter renderer.
 *
 * Lets users enter discrete string values via delimiter keys (`Enter`, `,`) or
 * delimited paste, review them as composed `renderTag` chips, and remove
 * individual tokens via chip buttons or empty-draft `Backspace`. Delegates
 * trailing draft editing to `renderHostedInputEditor` so `InputState.new` is
 * never called during render.
 */

import type { InputState } from 'gpui-base';
import { h_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
import {
  type KitRenderContext,
  mountPrimitive,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import { isHostedEditorFocused, renderHostedInputEditor } from '../../adapter/text-host.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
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
import { renderTag } from '../tag/tag.ts';

export type TokenInputChangeReason =
  'add' | 'remove' | 'backspace' | 'clear' | 'paste' | 'imperative';

interface TokenItemSlotProps extends BaseSlotProps {
  readonly id: string;
  readonly index: number;
  readonly value: string;
}

interface TokenInputPartState {
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly invalid: boolean;
  readonly focused: boolean;
  readonly hasTokens: boolean;
}

interface TokenInputStoreState {
  readonly tokens: readonly string[];
  readonly inputValue: string;
  readonly delimiters: readonly string[];
  readonly allowDuplicates: boolean;
  readonly maxTokens: number | undefined;
  readonly clearable: boolean;
  readonly showCount: boolean;
  readonly placeholder: string;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly ariaLabel: string;
  readonly validationMessage: string;
  readonly feedback: string;
  readonly focused: boolean;
  readonly hasNativeEditor: boolean;
}

interface TokenInputApi {
  readonly getTokens: () => readonly string[];
  readonly getInputValue: () => string;
  readonly getMessage: () => string;
  readonly setInputValue: (next: string, source?: ChangeSource) => void;
  readonly addToken: (
    raw: string,
    details?: ChangeDispatchOptions<TokenInputChangeReason>,
  ) => boolean;
  readonly paste: (rawText: string, source?: ChangeSource) => boolean;
  readonly commitDraft: (source?: ChangeSource) => boolean;
  readonly removeAt: (
    index: number,
    details?: ChangeDispatchOptions<TokenInputChangeReason>,
  ) => boolean;
  readonly removeToken: (
    token: string,
    details?: ChangeDispatchOptions<TokenInputChangeReason>,
  ) => boolean;
  readonly clear: (details?: ChangeDispatchOptions<TokenInputChangeReason>) => boolean;
  readonly setFocused: (focused: boolean) => void;
  readonly handleEditorChange: (next: string) => void;
  readonly handleEditorKeyDown: (event: KitKeyEvent) => void;
}

export type TokenInputController = ControllerHandle<TokenInputApi>;

interface TokenInputOptions extends PrimitiveBaseOptions {
  readonly tokens?: readonly string[] | undefined;
  readonly defaultTokens?: readonly string[] | undefined;
  readonly onTokensChange?:
    | ((tokens: readonly string[], details: ChangeDetails<TokenInputChangeReason>) => void)
    | undefined;
  readonly inputValue?: string | undefined;
  readonly defaultInputValue?: string | undefined;
  readonly onInputValueChange?:
    | ((
        value: string,
        details: ChangeDetails<'input-change' | 'clear-press' | 'imperative'>,
      ) => void)
    | undefined;
  readonly delimiters?: readonly string[] | undefined;
  readonly allowDuplicates?: boolean | undefined;
  readonly maxTokens?: number | undefined;
  readonly validateToken?: ((token: string) => string | null) | undefined;
  readonly clearable?: boolean | undefined;
  readonly showCount?: boolean | undefined;
  readonly placeholder?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly validationMessage?: string | undefined;
  readonly hasNativeEditor?: boolean | undefined;
  readonly controller?: TokenInputController | undefined;
}

interface TokenInputRenderOptions extends Omit<TokenInputOptions, 'id' | 'hasNativeEditor'> {
  readonly id: string;
  readonly inputState?: InputState | undefined;
  readonly focused?: boolean | undefined;
  readonly clearLabel?: string | undefined;
  readonly tooltip?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly onFocusChange?: ((focused: boolean) => void) | undefined;
  readonly instance?: TokenInputPrimitiveInstance | undefined;
}

const DEFAULT_DELIMITERS: readonly string[] = ['Enter', ','];
const EDITOR_KEYS = ['Enter', 'Backspace', 'Delete', 'Escape'] as const;

export const tokenInputPrimitive = definePrimitive({
  name: 'token-input',
  options: {
    tokens: 'list',
    defaultTokens: 'list',
    onTokensChange: 'callback',
    inputValue: 'string',
    defaultInputValue: 'string',
    onInputValueChange: 'callback',
    delimiters: 'list',
    allowDuplicates: 'boolean',
    maxTokens: 'number',
    validateToken: 'callback',
    clearable: 'boolean',
    showCount: 'boolean',
    placeholder: 'string',
    disabled: 'boolean',
    readOnly: 'boolean',
    ariaLabel: 'string',
    validationMessage: 'string',
    hasNativeEditor: 'boolean',
    controller: 'value',
  },
  state: (o: TokenInputOptions): TokenInputStoreState => ({
    ...syncTokenFlags(o),
    tokens: [...(o.tokens ?? o.defaultTokens ?? [])],
    inputValue: o.inputValue ?? o.defaultInputValue ?? '',
    feedback: '',
    focused: false,
  }),
  controlled: ['tokens', 'inputValue'],
  sync: (o: TokenInputOptions, prev: TokenInputStoreState): Partial<TokenInputStoreState> => ({
    ...syncTokenFlags(o),
    tokens: o.tokens !== undefined ? [...o.tokens] : prev.tokens,
    inputValue: o.inputValue !== undefined ? o.inputValue : prev.inputValue,
  }),
  api: (context): TokenInputApi => {
    const change = createChange(context);
    const canEdit = (): boolean => {
      const s = context.store.get();
      return !(s.disabled || s.readOnly);
    };

    const setInputValue = (next: string, source: ChangeSource = 'keyboard'): void => {
      if (!canEdit()) return;
      context.store.set({ feedback: '' });
      change('inputValue', next, { reason: 'input-change', source });
    };

    const commitCandidates = (
      rawList: readonly string[],
      reason: TokenInputChangeReason,
      source: ChangeSource,
    ): { readonly committed: boolean; readonly rejected: string | null } => {
      if (!canEdit()) return { committed: false, rejected: null };
      const s = context.store.get();
      const validator = context.options().validateToken;
      const next = [...change.latest('tokens')];
      let added = 0;
      let rejectedReason: string | null = null;
      let rejectedDraft: string | null = null;

      for (const piece of rawList) {
        const trimmed = piece.trim();
        if (trimmed.length === 0) continue;
        if (!s.allowDuplicates && next.includes(trimmed)) {
          rejectedReason = `Duplicate token "${trimmed}"`;
          rejectedDraft = trimmed;
          continue;
        }
        if (s.maxTokens !== undefined && next.length >= s.maxTokens) {
          rejectedReason = `Maximum of ${s.maxTokens} tokens reached`;
          rejectedDraft = trimmed;
          continue;
        }
        const customErr = validator?.(trimmed) ?? null;
        if (customErr !== null && customErr.length > 0) {
          rejectedReason = customErr;
          rejectedDraft = trimmed;
          continue;
        }
        next.push(trimmed);
        added += 1;
      }

      if (added === 0) {
        if (rejectedReason !== null) {
          context.store.set({ feedback: rejectedReason });
        }
        return { committed: false, rejected: rejectedDraft };
      }

      const accepted = change('tokens', next, { reason, source });
      if (accepted) {
        context.store.set({ feedback: rejectedReason ?? '' });
      }
      return { committed: accepted, rejected: rejectedDraft };
    };

    const commitDraft = (source: ChangeSource = 'keyboard'): boolean => {
      const draft = change.latest('inputValue');
      if (draft.trim().length === 0) return false;
      const res = commitCandidates([draft], 'add', source);
      if (res.committed) {
        change('inputValue', '', { reason: 'clear-press', source });
      }
      return res.committed;
    };

    const paste = (rawText: string, source: ChangeSource = 'pointer'): boolean => {
      const charDelims = charDelimitersOf(context.store.get().delimiters);
      const pieces = splitByDelimiters(rawText, charDelims);
      const res = commitCandidates(pieces, pieces.length > 1 ? 'paste' : 'add', source);
      if (res.committed) {
        change('inputValue', res.rejected ?? '', { reason: 'input-change', source });
      }
      return res.committed;
    };

    const removeAt = (
      index: number,
      details?: ChangeDispatchOptions<TokenInputChangeReason>,
    ): boolean => {
      if (!canEdit()) return false;
      const cur = change.latest('tokens');
      if (index < 0 || index >= cur.length) return false;
      const next = cur.filter((_tok, idx) => idx !== index);
      const removed = change('tokens', next, details ?? { reason: 'remove', source: 'pointer' });
      if (removed) context.store.set({ feedback: '' });
      return removed;
    };

    const clear = (details?: ChangeDispatchOptions<TokenInputChangeReason>): boolean => {
      if (!canEdit()) return false;
      const cur = change.latest('tokens');
      if (cur.length === 0) return false;
      const cleared = change('tokens', [], details ?? { reason: 'clear', source: 'pointer' });
      if (cleared) context.store.set({ feedback: '' });
      return cleared;
    };

    return {
      getTokens: () => change.latest('tokens'),
      getInputValue: () => change.latest('inputValue'),
      getMessage: () => effectiveMessage(context.store.get()),
      setInputValue,
      addToken: (raw, details) =>
        commitCandidates([raw], details?.reason ?? 'imperative', details?.source ?? 'programmatic')
          .committed,
      paste,
      commitDraft,
      removeAt,
      removeToken: (tok, details) => removeAt(change.latest('tokens').indexOf(tok), details),
      clear,
      setFocused: (focused: boolean) => {
        context.store.set({ focused: !context.store.get().disabled && focused });
      },
      handleEditorChange: (next: string) => {
        if (!canEdit()) return;
        const charDelims = charDelimitersOf(context.store.get().delimiters);
        if (charDelims.some((d) => next.includes(d))) {
          paste(next, 'keyboard');
          return;
        }
        setInputValue(next, 'keyboard');
      },
      handleEditorKeyDown: (event: KitKeyEvent) => {
        if (!canEdit()) return;
        const s = context.store.get();
        const ch = event.keyChar ?? event.key;
        if (event.key === 'Enter' && s.delimiters.includes('Enter')) {
          if (s.hasNativeEditor) return;
          event.stopPropagation();
          commitDraft('keyboard');
          return;
        }
        if (ch.length === 1 && charDelimitersOf(s.delimiters).includes(ch)) {
          if (s.hasNativeEditor) return;
          event.stopPropagation();
          commitDraft('keyboard');
          return;
        }
        if (event.key === 'Backspace') {
          const curDraft = change.latest('inputValue');
          if (curDraft.length === 0) {
            event.stopPropagation();
            const curTokens = change.latest('tokens');
            if (curTokens.length > 0) {
              removeAt(curTokens.length - 1, { reason: 'backspace', source: 'keyboard' });
            }
          } else if (!s.hasNativeEditor) {
            event.stopPropagation();
            setInputValue(curDraft.slice(0, -1), 'keyboard');
          }
          return;
        }
        if (s.hasNativeEditor) return;
        if (
          ch.length === 1 &&
          !event.modifiers.control &&
          !event.modifiers.alt &&
          !event.modifiers.platform
        ) {
          event.stopPropagation();
          setInputValue(`${change.latest('inputValue')}${ch}`, 'keyboard');
        }
      },
    };
  },
  slots: (slot) => ({
    root: slot<BaseSlotProps, TokenInputPartState>({
      role: 'group',
      state: projectState,
      attrs: (s) => ({
        'aria-label': s.ariaLabel,
        ...(effectiveMessage(s).length > 0 ? { 'aria-invalid': 'true', 'data-invalid': '' } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        ...(s.readOnly ? { 'data-readonly': '' } : {}),
        'data-count': String(s.tokens.length),
      }),
    }),
    field: slot<BaseSlotProps, TokenInputPartState>({
      role: 'presentation',
      state: projectState,
      attrs: (s) => ({
        ...(effectiveMessage(s).length > 0 ? { 'data-invalid': '' } : {}),
        ...(s.disabled ? { 'data-disabled': '' } : {}),
        ...(s.readOnly ? { 'data-readonly': '' } : {}),
      }),
    }),
    list: slot<BaseSlotProps, TokenInputPartState>({
      role: 'list',
      present: (s) => s.tokens.length > 0,
      state: projectState,
      attrs: (s) => ({ 'aria-label': `${s.ariaLabel} items` }),
    }),
    item: slot<TokenItemSlotProps, TokenInputPartState>({
      role: 'listitem',
      props: { id: 'string', index: 'number', value: 'string' },
      state: projectState,
      attrs: (_s, { props }) => ({ 'data-token': props.value }),
    }),
    editor: slot<BaseSlotProps, TokenInputPartState>({
      role: 'textbox',
      focus: (s) => (s.hasNativeEditor ? 'native' : 'tab-stop'),
      keys: EDITOR_KEYS,
      state: projectState,
      attrs: (s) => ({
        'aria-label': s.ariaLabel,
        ...(s.placeholder.length > 0 ? { 'aria-placeholder': s.placeholder } : {}),
        ...(effectiveMessage(s).length > 0 ? { 'aria-invalid': 'true', 'data-invalid': '' } : {}),
        ...(s.readOnly ? { 'aria-readonly': 'true', 'data-readonly': '' } : {}),
        ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
      }),
      on: {
        keyDown: (event, { api }) => api.handleEditorKeyDown(event),
        focus: ({ api }) => api.setFocused(true),
        blur: ({ api }) => api.setFocused(false),
      },
    }),
    clear: slot<BaseSlotProps, TokenInputPartState>({
      role: 'button',
      focus: 'tab-stop',
      present: (s) => s.clearable && s.tokens.length > 0 && !s.disabled && !s.readOnly,
      state: (s) => ({ ...projectState(s), focused: false }),
      attrs: () => ({ 'aria-label': 'Clear all tokens' }),
      press: ({ api }, event) => {
        api.clear({ reason: 'clear', source: event?.source ?? 'pointer' });
      },
    }),
    count: slot<BaseSlotProps, TokenInputPartState>({
      present: (s) => s.maxTokens !== undefined || s.showCount,
      state: projectState,
    }),
    message: slot<BaseSlotProps, TokenInputPartState>({
      role: 'alert',
      present: (s) => effectiveMessage(s).length > 0,
      state: projectState,
      attrs: () => ({ 'data-invalid': '' }),
    }),
  }),
  agent: { actions: ['addToken', 'paste', 'commitDraft', 'removeAt', 'removeToken', 'clear'] },
});

type TokenInputPrimitiveInstance = ReturnType<typeof tokenInputPrimitive.create>;

/** Creates an external imperative controller for a `token-input` instance. */
export function createTokenInputController(): TokenInputController {
  return createController<TokenInputApi>();
}

/** Renders a `token-input` component into a GPUI `NativeElement` using the active skin. */
export function renderTokenInput(
  context: KitRenderContext | undefined,
  options: TokenInputRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const editorAddr = formatPartAddress(options.id, 'editor', '');
  const hasNativeEditor =
    options.disabled !== true &&
    (options.inputState !== undefined || env.host?.getInputState(editorAddr) !== undefined);
  const {
    inputState,
    focused,
    clearLabel,
    tooltip,
    tone,
    density,
    onFocusChange,
    instance: explicitInstance,
    ...primOpts
  } = options;
  const instance = mountPrimitive(
    tokenInputPrimitive,
    { ...primOpts, hasNativeEditor },
    env,
    explicitInstance,
  );
  const s = instance.getState();
  const isFocused = isHostedEditorFocused(env.host, editorAddr, s.disabled, s.focused, focused);
  const shared = { instance, context, tone, density };

  const itemEls = s.tokens.map((tok, index) =>
    renderPart({
      ...shared,
      part: instance.part('item', { id: `tok-${index}`, index, value: tok }),
      container: 'row',
      children: [
        renderTag(context, {
          id: `${options.id}-tag-${index}`,
          label: tok,
          removable: !(s.disabled || s.readOnly),
          disabled: s.disabled,
          density,
          tone,
          ...(!(s.disabled || s.readOnly)
            ? {
                onRemove: (details) => {
                  instance.api.removeAt(index, { reason: 'remove', source: details.source });
                },
              }
            : {}),
        }),
      ],
    }),
  );

  const listEl = renderPart({
    ...shared,
    part: instance.part('list'),
    container: 'row',
    children: itemEls,
  });
  listEl?.flex_wrap();

  const surface = renderHostedInputEditor({
    id: `${options.id}-surface`,
    address: editorAddr,
    host: env.host,
    inputState,
    tokens: env.tokens,
    value: s.inputValue,
    placeholder: s.tokens.length === 0 ? s.placeholder : '',
    disabled: s.disabled,
    readOnly: s.readOnly,
    focused: isFocused,
    onValueChange: (next) => instance.api.handleEditorChange(next),
    onSubmit: () => instance.api.commitDraft('keyboard'),
    onFocusChange: (next) => {
      instance.api.setFocused(next);
      onFocusChange?.(next);
    },
  });

  const editorEl = renderPart({
    ...shared,
    part: instance.part('editor'),
    container: 'row',
    focused: isFocused,
    children: [surface],
  });
  const clearEl = renderPart({
    ...shared,
    part: instance.part('clear'),
    container: 'row',
    passKeysTo: { address: editorAddr, isTextField: true },
    notifyOnActivation: true,
    children: [clearLabel ?? 'Clear'],
  });

  const fieldEl = renderPart({
    ...shared,
    part: instance.part('field'),
    container: 'row',
    focused: isFocused,
    tooltip,
    children: [listEl, editorEl, clearEl],
  });
  fieldEl?.flex_wrap();

  const msgText = effectiveMessage(s);
  const messageEl = renderPart({
    ...shared,
    part: instance.part('message'),
    children: msgText.length > 0 ? [msgText] : [],
  });
  const countText =
    s.maxTokens !== undefined ? `${s.tokens.length} / ${s.maxTokens}` : `${s.tokens.length}`;
  const countEl = renderPart({
    ...shared,
    part: instance.part('count'),
    children: [countText],
  });
  const footer =
    messageEl !== null || countEl !== null
      ? h_flex()
          .w_full()
          .gap(env.tokens.space.s8)
          .justify_between()
          .items_center()
          .children([messageEl ?? div(), countEl].filter((n): n is NativeElement => n !== null))
      : null;

  const rootEl = renderPart({
    ...shared,
    part: instance.part('root'),
    container: 'column',
    children: [fieldEl, footer],
  });
  return rootEl ?? div().id(options.id);
}

function syncTokenFlags(o: TokenInputOptions) {
  return {
    delimiters:
      o.delimiters !== undefined && o.delimiters.length > 0 ? o.delimiters : DEFAULT_DELIMITERS,
    allowDuplicates: o.allowDuplicates === true,
    maxTokens:
      o.maxTokens !== undefined && Number.isFinite(o.maxTokens)
        ? Math.max(0, Math.round(o.maxTokens))
        : undefined,
    clearable: o.clearable === true,
    showCount: o.showCount === true,
    placeholder: o.placeholder ?? 'Add token...',
    disabled: o.disabled === true,
    readOnly: o.readOnly === true,
    ariaLabel: o.ariaLabel ?? 'Tokens',
    validationMessage: o.validationMessage ?? '',
    hasNativeEditor: o.hasNativeEditor === true,
  };
}

function effectiveMessage(s: TokenInputStoreState): string {
  return s.feedback.length > 0 ? s.feedback : s.validationMessage;
}

function charDelimitersOf(delims: readonly string[]): string[] {
  return delims.filter((d) => d.length === 1);
}

function splitByDelimiters(raw: string, charDelims: readonly string[]): string[] {
  if (charDelims.length === 0) return [raw];
  let pieces = [raw];
  for (const delim of charDelims) {
    const next: string[] = [];
    for (const part of pieces) {
      next.push(...part.split(delim));
    }
    pieces = next;
  }
  return pieces;
}

function projectState(s: TokenInputStoreState): TokenInputPartState {
  return {
    disabled: s.disabled,
    readOnly: s.readOnly,
    invalid: effectiveMessage(s).length > 0,
    focused: s.focused,
    hasTokens: s.tokens.length > 0,
  };
}
