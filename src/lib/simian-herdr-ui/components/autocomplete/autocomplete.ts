/**
 * Headless `autocomplete` primitive and GPUI adapter renderer.
 *
 * Free-text combobox editor offering non-constraining ranked suggestions while
 * typing and accepting arbitrary free text even when zero suggestions match.
 * Reuses `createTextEntry` and `createPopup`, delegates live editing to
 * `renderHostedInputEditor` (never calling `InputState.new` during render),
 * and mounts its suggestion surface via `renderAnchoredPopup`.
 */

import type { InputState } from 'gpui-base';
import { div, type NativeElement, svg } from 'gpui-kit';
import { formatPartAddress } from '../../adapter/host.ts';
import { renderAnchoredPopup, restoreTriggerFocus } from '../../adapter/popup-host.ts';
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
  createPopup,
  initialPopupState,
  type PopupBehavior,
  type PopupBehaviorOptions,
  type PopupStateSlice,
  syncPopupState,
} from '../../behaviors/popup.ts';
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
  type KitKeyEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { HandledKey } from '../../roles.ts';
import type { KitDensity, KitTone } from '../../skins/contract.ts';
import { type ChangeSource, type ControllerHandle, createController } from '../../store.ts';

export interface AutocompleteSuggestion {
  readonly id?: string | undefined;
  readonly value: string;
  readonly label?: string | undefined;
  readonly meta?: string | number | undefined;
  readonly keywords?: readonly string[] | undefined;
  readonly disabled?: boolean | undefined;
}

export interface AutocompleteSubmitDetails {
  readonly source: 'suggestion' | 'free-text';
  readonly suggestion?: AutocompleteSuggestion | undefined;
}

interface SuggestionSlotProps extends BaseSlotProps {
  readonly id: string;
  readonly value: string;
  readonly label: string;
  readonly meta?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly posInSet?: number | undefined;
  readonly setSize?: number | undefined;
}

interface AutocompleteApi
  extends Omit<TextEntryBehavior, 'submit' | 'handleKeyDown'>,
    Pick<PopupBehavior, 'isOpen' | 'openPopup' | 'closePopup' | 'handleOutsidePress'> {
  readonly getMatches: () => readonly AutocompleteSuggestion[];
  readonly getHighlightedId: () => string | null;
  readonly setHighlightedId: (id: string | null) => void;
  readonly moveHighlight: (delta: 1 | -1) => string | null;
  readonly selectSuggestion: (id: string, source?: ChangeSource) => boolean;
  readonly handleInputText: (next: string, source?: ChangeSource) => boolean;
  readonly submit: (source?: ChangeSource) => boolean;
  readonly handleKeyDown: (event: KitKeyEvent) => boolean;
  readonly handleSurfaceKeyDown: (event: KitKeyEvent) => boolean;
  readonly preservePopupOnTriggerPress: () => void;
  readonly clearPendingOutsidePress: () => void;
}

export type AutocompleteController = ControllerHandle<AutocompleteApi>;

interface AutocompleteOptions
  extends PrimitiveBaseOptions,
    Omit<TextEntryOptions, 'onSubmit'>,
    PopupBehaviorOptions {
  readonly suggestions: readonly AutocompleteSuggestion[];
  readonly highlightedId?: string | null | undefined;
  readonly defaultHighlightedId?: string | null | undefined;
  readonly maxSuggestions?: number | undefined;
  readonly filterSuggestion?: ((s: AutocompleteSuggestion, query: string) => boolean) | undefined;
  readonly onSubmit?: ((value: string, details: AutocompleteSubmitDetails) => void) | undefined;
  readonly onSuggestionSelect?: ((suggestion: AutocompleteSuggestion) => void) | undefined;
  readonly onReturnFocus?: ((targetId: string) => void) | undefined;
  readonly ariaLabel?: string | undefined;
  readonly ariaLabelledBy?: string | undefined;
  readonly ariaDescribedBy?: string | undefined;
  readonly listAriaLabel?: string | undefined;
  readonly clearable?: boolean | undefined;
  readonly clearLabel?: string | undefined;
  readonly showFreeTextNotice?: boolean | undefined;
  readonly freeTextNoticeText?: string | undefined;
  readonly hasLeading?: boolean | undefined;
  readonly hasNativeEditor?: boolean | undefined;
  readonly controller?: AutocompleteController | undefined;
}

type AutocompleteStoreState = TextEntryStateSlice &
  PopupStateSlice & { readonly highlightedId: string | null } & ReturnType<typeof buildMeta>;
type AutocompletePartState = Pick<
  AutocompleteStoreState,
  'open' | 'disabled' | 'readOnly' | 'invalid' | 'pending' | 'focused' | 'anchor'
>;
type SuggestionPartState = Readonly<
  Record<'highlighted' | 'active' | 'selected' | 'focused' | 'disabled', boolean>
>;

interface AutocompleteRenderOptions
  extends Omit<AutocompleteOptions, 'id' | 'hasLeading' | 'hasNativeEditor' | 'strict'> {
  readonly id: string;
  readonly inputState?: InputState | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly leadingText?: string | undefined;
  readonly leadingIcon?: string | undefined;
  readonly leadingZone?: NativeElement | null | undefined;
  readonly onFocusChange?: ((focused: boolean) => void) | undefined;
  readonly instance?: ReturnType<typeof autocompletePrimitive.create> | undefined;
}

const EDITOR_KEYS: readonly HandledKey[] = [
  'ArrowDown',
  'ArrowUp',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'Backspace',
  'Delete',
  'Enter',
  'Escape',
];
const SUGGESTION_PROPS = {
  id: 'string',
  value: 'string',
  label: 'string',
  meta: 'string',
  disabled: 'boolean',
  posInSet: 'number',
  setSize: 'number',
} as const;

export const autocompletePrimitive = definePrimitive({
  name: 'autocomplete',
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
    open: 'boolean',
    defaultOpen: 'boolean',
    dismissOnEscape: 'boolean',
    dismissOnOutsidePress: 'boolean',
    anchor: 'string',
    onOpenChange: 'callback',
    suggestions: 'list',
    highlightedId: 'value',
    defaultHighlightedId: 'value',
    maxSuggestions: 'number',
    filterSuggestion: 'callback',
    onSubmit: 'callback',
    onSuggestionSelect: 'callback',
    onReturnFocus: 'callback',
    ariaLabel: 'string',
    ariaLabelledBy: 'string',
    ariaDescribedBy: 'string',
    listAriaLabel: 'string',
    clearable: 'boolean',
    clearLabel: 'string',
    showFreeTextNotice: 'boolean',
    freeTextNoticeText: 'string',
    hasLeading: 'boolean',
    hasNativeEditor: 'boolean',
    controller: 'value',
  },
  state: (opts: AutocompleteOptions): AutocompleteStoreState => ({
    ...initialTextEntryState(toTextEntryOpts(opts)),
    ...initialPopupState(opts, 'bottom_left'),
    returnFocusTarget: formatPartAddress(opts.id ?? 'autocomplete', 'editor', ''),
    highlightedId: opts.highlightedId ?? opts.defaultHighlightedId ?? null,
    ...buildMeta(opts),
  }),
  controlled: ['value', 'open'],
  sync: (
    opts: AutocompleteOptions,
    cur: AutocompleteStoreState,
  ): Partial<AutocompleteStoreState> => ({
    ...syncTextEntryState(toTextEntryOpts(opts), cur),
    ...syncPopupState(opts, 'bottom_left'),
    ...(opts.highlightedId !== undefined ? { highlightedId: opts.highlightedId } : {}),
    ...buildMeta(opts),
  }),
  api: (context): AutocompleteApi => {
    const editorAddr = formatPartAddress(context.id, 'editor', '');
    const textEntry = createTextEntry(
      {
        store: context.store,
        isControlled: context.isControlled,
        options: () => toTextEntryOpts(context.options()),
      },
      { clearOnEscape: false },
    );
    const popup = createPopup(context, {
      onReturnFocus: (targetId) => context.options().onReturnFocus?.(targetId),
    });
    const getMatches = (): readonly AutocompleteSuggestion[] => {
      const o = context.options();
      return filterAndRank(
        o.suggestions,
        textEntry.getValue(),
        o.filterSuggestion,
        o.maxSuggestions,
      );
    };
    const setHighlightedId = (id: string | null): void => {
      context.store.set({ highlightedId: id });
    };
    const moveHighlight = (delta: 1 | -1): string | null => {
      const enabled = getMatches().filter((item) => item.disabled !== true);
      if (enabled.length === 0) {
        setHighlightedId(null);
        return null;
      }
      const curId = context.store.get().highlightedId;
      const curIdx =
        curId !== null ? enabled.findIndex((item) => suggestionId(item) === curId) : -1;
      const nextIdx =
        curIdx === -1
          ? delta === 1
            ? 0
            : enabled.length - 1
          : (curIdx + delta + enabled.length) % enabled.length;
      const next = enabled[nextIdx];
      const nextId = next !== undefined ? suggestionId(next) : null;
      setHighlightedId(nextId);
      return nextId;
    };
    const applySuggestionValue = (item: AutocompleteSuggestion, source: ChangeSource): boolean => {
      if (textEntry.getValue() === item.value) {
        textEntry.setSelection(item.value.length, item.value.length);
        return true;
      }
      const ok = textEntry.setValue(item.value, { reason: 'input', source });
      if (ok && source === 'keyboard') {
        textEntry.setSelection(item.value.length, item.value.length);
      }
      return ok;
    };
    const selectSuggestion = (id: string, source: ChangeSource = 'pointer'): boolean => {
      if (textEntry.isUnavailable()) return false;
      const found = getMatches().find(
        (item) => suggestionId(item) === id && item.disabled !== true,
      );
      if (found === undefined || !applySuggestionValue(found, source)) return false;
      setHighlightedId(null);
      popup.closePopup('item-select', source);
      context.options().onSuggestionSelect?.(found);
      return true;
    };
    const submit = (source: ChangeSource = 'keyboard'): boolean => {
      const s = context.store.get();
      if (s.disabled) return false;
      const matches = getMatches();
      const activeId =
        shouldShowPopup(s, matches.length) && !s.readOnly ? activeHighlightId(s, matches) : null;
      const picked =
        activeId !== null
          ? matches.find((item) => suggestionId(item) === activeId && item.disabled !== true)
          : undefined;
      if (picked !== undefined) {
        if (!applySuggestionValue(picked, source)) return false;
        setHighlightedId(null);
        popup.closePopup('item-select', source);
        context.options().onSubmit?.(picked.value, { source: 'suggestion', suggestion: picked });
        return true;
      }
      const current = textEntry.getValue();
      setHighlightedId(null);
      if (popup.isOpen()) popup.closePopup('close-press', source);
      context.options().onSubmit?.(current, { source: 'free-text' });
      return true;
    };
    const syncPopupAfterEdit = (source: ChangeSource): void => {
      setHighlightedId(null);
      if (textEntry.getValue().length > 0) popup.openPopup('trigger-key', source, editorAddr);
      else if (popup.isOpen()) popup.closePopup('close-press', source);
    };
    const clear = (source: ChangeSource = 'programmatic'): boolean => {
      const cleared = textEntry.clear(source);
      if (cleared) {
        setHighlightedId(null);
        if (popup.isOpen()) popup.closePopup('close-press', source);
      }
      return cleared;
    };
    const handleInputText = (next: string, source: ChangeSource = 'keyboard'): boolean => {
      if (!textEntry.setValue(next, { reason: 'input', source })) return false;
      syncPopupAfterEdit(source);
      return true;
    };
    const handleKeyDown = (event: KitKeyEvent): boolean => {
      const s = context.store.get();
      if (s.disabled) return false;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        if (s.readOnly) return false;
        event.stopPropagation();
        if (!popup.isOpen()) {
          popup.openPopup('trigger-key', 'keyboard', editorAddr);
          setHighlightedId(null);
        }
        moveHighlight(event.key === 'ArrowDown' ? 1 : -1);
        return true;
      }
      if (event.key === 'Escape') {
        if (!(popup.isOpen() && s.dismissOnEscape)) return false;
        event.stopPropagation();
        setHighlightedId(null);
        popup.closePopup('escape-key', 'keyboard');
        return true;
      }
      if (event.key === 'Enter') {
        if (s.hasNativeEditor) return false;
        event.stopPropagation();
        return submit('keyboard');
      }
      if (s.hasNativeEditor) return false;
      const prev = textEntry.getValue();
      const handled = textEntry.handleKeyDown(event);
      if (handled && textEntry.getValue() !== prev) syncPopupAfterEdit('keyboard');
      return handled;
    };

    let pendingOutsideRestore: { readonly highlightedId: string | null } | null = null;

    return {
      ...textEntry,
      clear,
      isOpen: popup.isOpen,
      openPopup: popup.openPopup,
      closePopup: popup.closePopup,
      handleOutsidePress: () => {
        const prevHighlight = context.store.get().highlightedId;
        const wasOpen = popup.isOpen();
        const closed = popup.handleOutsidePress();
        if (closed) setHighlightedId(null);
        pendingOutsideRestore = closed && wasOpen ? { highlightedId: prevHighlight } : null;
        return closed;
      },
      preservePopupOnTriggerPress: () => {
        if (pendingOutsideRestore === null) return;
        const saved = pendingOutsideRestore;
        pendingOutsideRestore = null;
        context.store.set({ open: true, highlightedId: saved.highlightedId });
      },
      clearPendingOutsidePress: () => {
        pendingOutsideRestore = null;
      },
      getMatches,
      getHighlightedId: () => context.store.get().highlightedId,
      setHighlightedId,
      moveHighlight,
      selectSuggestion,
      handleInputText,
      submit,
      handleKeyDown,
      handleSurfaceKeyDown: (ev) => {
        const closed = popup.handleSurfaceKeyDown(ev);
        if (closed) setHighlightedId(null);
        return closed;
      },
    };
  },
  slots: (slot) => {
    const own = slot<BaseSlotProps, AutocompletePartState>;
    const sug = slot<SuggestionSlotProps, SuggestionPartState>;
    return {
      root: own({
        state: projectPartState,
        attrs: (s, { api }) => controlDataAttrs(s, shouldShowPopup(s, api.getMatches().length)),
      }),
      control: own({
        state: projectPartState,
        attrs: (s, { api }) => controlDataAttrs(s, shouldShowPopup(s, api.getMatches().length)),
      }),
      leading: own({ role: 'presentation', present: (s) => s.hasLeading, state: projectPartState }),
      editor: own({
        role: 'combobox',
        focus: (s) => (s.hasNativeEditor ? 'native' : 'tab-stop'),
        keys: EDITOR_KEYS,
        state: projectPartState,
        attrs: (s, { id, api }) => buildEditorAttrs(s, id, api.getMatches()),
        on: {
          keyDown: (ev, { api }) => {
            api.handleKeyDown(ev);
          },
          focus: ({ api }) => api.setFocused(true),
          blur: ({ api }) => api.setFocused(false),
        },
      }),
      clearButton: own({
        role: 'button',
        focus: 'tab-stop',
        present: (s) => s.clearable && s.value.length > 0 && !s.disabled && !s.readOnly,
        state: (s) => ({ ...projectPartState(s), focused: false }),
        attrs: (s, { id }) => ({ id: `${id}-clearButton`, 'aria-label': s.clearLabel }),
        press: ({ api }, ev) => {
          api.clear(ev?.source ?? 'pointer');
        },
      }),
      surface: own({
        present: (s, { api }) => shouldShowPopup(s, api.getMatches().length),
        keys: ['Escape'],
        state: projectPartState,
        attrs: (s, { id }) => ({
          id: `${id}-surface`,
          'data-state': 'open',
          'data-anchor': s.anchor,
        }),
        on: {
          keyDown: (ev, { api }) => {
            api.handleSurfaceKeyDown(ev);
          },
        },
      }),
      list: own({
        role: 'listbox',
        keys: {
          none: 'Keyboard navigation stays on the combobox editor via aria-activedescendant.',
        },
        present: (s, { api }) => shouldShowPopup(s, api.getMatches().length),
        state: projectPartState,
        attrs: (s, { id }) => ({ id: `${id}-list`, 'aria-label': s.listAriaLabel }),
      }),
      suggestion: sug({
        role: 'option',
        focus: 'active-descendant',
        props: SUGGESTION_PROPS,
        present: (s, { api }) => shouldShowPopup(s, api.getMatches().length),
        state: projectSuggestionState,
        attrs: (s, { id, key, props, api }) => {
          const highlighted = activeHighlightId(s, api.getMatches()) === key;
          const disabled = s.disabled || props.disabled === true;
          return {
            id: `${id}-suggestion-${sanitizeKey(key)}`,
            'aria-selected': highlighted ? 'true' : 'false',
            ...(props.posInSet !== undefined ? { 'aria-posinset': String(props.posInSet) } : {}),
            ...(props.setSize !== undefined ? { 'aria-setsize': String(props.setSize) } : {}),
            ...(disabled ? { 'aria-disabled': 'true' as const, 'data-disabled': '' } : {}),
            ...(highlighted ? { 'data-highlighted': '', 'data-active': '' } : {}),
          };
        },
        press: ({ key, props, api }, ev) => {
          if (props.disabled !== true) api.selectSuggestion(key, ev?.source ?? 'pointer');
        },
      }),
      suggestionLabel: sug({
        props: SUGGESTION_PROPS,
        state: projectSuggestionState,
        attrs: (_s, { id, key }) => ({ id: `${id}-suggestionLabel-${sanitizeKey(key)}` }),
      }),
      suggestionMeta: sug({
        props: SUGGESTION_PROPS,
        present: (_s, { props }) => props.meta !== undefined && props.meta.length > 0,
        state: projectSuggestionState,
        attrs: (_s, { id, key }) => ({ id: `${id}-suggestionMeta-${sanitizeKey(key)}` }),
      }),
      freeTextNotice: own({
        role: 'status',
        present: (s, { api }) =>
          shouldShowPopup(s, api.getMatches().length) &&
          api.getMatches().length === 0 &&
          s.showFreeTextNotice,
        state: projectPartState,
        attrs: (_s, { id }) => ({
          id: `${id}-freeTextNotice`,
          'aria-live': 'polite',
          'data-free-text': '',
        }),
      }),
    };
  },
  agent: {
    actions: [
      'setValue',
      'clear',
      'openPopup',
      'closePopup',
      'moveHighlight',
      'selectSuggestion',
      'submit',
    ],
  },
});

/** Creates an external imperative controller for an `autocomplete` instance. */
export function createAutocompleteController(): AutocompleteController {
  return createController<AutocompleteApi>();
}

/** Renders a free-text `autocomplete` component into a GPUI `NativeElement`. */
export function renderAutocomplete(
  context: KitRenderContext | undefined,
  opts: AutocompleteRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const editorAddr = formatPartAddress(opts.id, 'editor', '');
  const density: KitDensity = opts.density ?? env.density ?? 'regular';
  const iconSize = env.tokens.density[density === 'compact' ? 'compact' : 'regular'].glyph;
  const leadingNode =
    opts.leadingZone ??
    (opts.leadingIcon !== undefined ? svg(opts.leadingIcon).size(iconSize) : opts.leadingText);
  const hasNativeEditor =
    opts.disabled !== true &&
    (opts.inputState !== undefined || env.host?.getInputState(editorAddr) !== undefined);

  const instance = mountPrimitive(
    autocompletePrimitive,
    {
      ...opts,
      hasLeading: leadingNode !== undefined,
      hasNativeEditor,
      onReturnFocus: (targetAddress) => {
        restoreTriggerFocus(env.host, targetAddress);
        opts.onReturnFocus?.(targetAddress);
      },
    },
    env,
    opts.instance,
  );

  instance.api.clearPendingOutsidePress();
  const s = instance.getState();
  const matches = instance.api.getMatches();
  const showPopup = shouldShowPopup(s, matches.length);
  const isFocused = isHostedEditorFocused(
    env.host,
    editorAddr,
    s.disabled,
    s.focused,
    opts.focused,
  );
  const paint = (
    part: RenderPartOptions['part'],
    extra?: Omit<RenderPartOptions, 'instance' | 'part' | 'context' | 'tone' | 'density'>,
  ) => renderPart({ instance, context, tone: opts.tone, density, part, ...extra });

  const hostedEditor = renderHostedInputEditor({
    id: `${opts.id}-hosted-editor`,
    address: editorAddr,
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
    onValueChange: (next) => instance.api.handleInputText(next, 'keyboard'),
    onSelectionChange: ([start, end]) => instance.api.syncNativeSelection(start, end),
    onSubmit: () => instance.api.submit('keyboard'),
    onFocusChange: (next) => {
      instance.api.setFocused(next);
      opts.onFocusChange?.(next);
    },
    onPointerDown: () => {
      instance.api.preservePopupOnTriggerPress();
    },
  });

  const controlEl = paint(instance.part('control'), {
    container: 'row',
    focused: isFocused,
    tooltip: opts.tooltip,
    children: [
      paint(instance.part('leading'), { container: 'row', children: [leadingNode] }),
      paint(instance.part('editor'), {
        container: 'row',
        focused: isFocused,
        notifyOnActivation: true,
        children: [hostedEditor],
      }),
      paint(instance.part('clearButton'), {
        container: 'row',
        notifyOnActivation: true,
        children: ['×'],
      }),
    ],
  });

  const suggestionNodes = showPopup
    ? matches.map((item, idx) => {
        const metaText = item.meta !== undefined ? String(item.meta) : undefined;
        const slotProps: SuggestionSlotProps = {
          id: suggestionId(item),
          value: item.value,
          label: item.label ?? item.value,
          meta: metaText,
          disabled: item.disabled,
          posInSet: idx + 1,
          setSize: matches.length,
        };
        return paint(instance.part('suggestion', slotProps), {
          container: 'row',
          notifyOnActivation: true,
          children: [
            paint(instance.part('suggestionLabel', slotProps), { children: [slotProps.label] }),
            paint(instance.part('suggestionMeta', slotProps), {
              container: 'row',
              children: metaText !== undefined ? [metaText] : [],
            }),
          ],
        });
      })
    : [];

  const noticeText =
    s.freeTextNoticeText.length > 0
      ? s.freeTextNoticeText
      : s.value.trim().length > 0
        ? `Press Enter to use custom value "${s.value}"`
        : 'Type any custom value and press Enter.';

  const surfaceEl = paint(instance.part('surface'), {
    container: 'column',
    variant: s.anchor,
    notifyOnActivation: true,
    children: [
      paint(instance.part('list'), { container: 'column', children: suggestionNodes }),
      paint(instance.part('freeTextNotice'), { container: 'row', children: [noticeText] }),
    ],
  });

  const anchoredEl = renderAnchoredPopup({
    motion: { owner: instance, env },
    id: `${instance.id}-popup`,
    trigger: controlEl ?? div().id(`${instance.id}-control-fallback`),
    open: showPopup,
    surface: surfaceEl,
    anchor: s.anchor,
    dismissOnOutsidePress: s.dismissOnOutsidePress,
    onOutsidePress: () => instance.api.handleOutsidePress(),
  });
  return (
    paint(instance.part('root'), { container: 'column', children: [anchoredEl] }) ??
    div().id(opts.id)
  );
}

function toTextEntryOpts(o: AutocompleteOptions): TextEntryOptions {
  return { ...o, onSubmit: undefined };
}

function suggestionId(item: AutocompleteSuggestion): string {
  return item.id ?? item.value;
}

function buildMeta(o: AutocompleteOptions) {
  return {
    ariaLabel: o.ariaLabel,
    ariaLabelledBy: o.ariaLabelledBy,
    ariaDescribedBy: o.ariaDescribedBy,
    listAriaLabel: o.listAriaLabel ?? 'Suggestions',
    clearable: o.clearable === true,
    clearLabel: o.clearLabel ?? 'Clear',
    showFreeTextNotice: o.showFreeTextNotice !== false,
    freeTextNoticeText: o.freeTextNoticeText?.trim() ?? '',
    hasLeading: o.hasLeading === true,
    hasNativeEditor: o.hasNativeEditor === true,
  };
}

function shouldShowPopup(s: AutocompleteStoreState, matchCount: number): boolean {
  return s.open && !s.disabled && !s.readOnly && (matchCount > 0 || s.showFreeTextNotice);
}

function activeHighlightId(
  s: AutocompleteStoreState,
  matches: readonly AutocompleteSuggestion[],
): string | null {
  if (s.highlightedId === null) return null;
  return matches.some((item) => suggestionId(item) === s.highlightedId && item.disabled !== true)
    ? s.highlightedId
    : null;
}

function controlDataAttrs(s: AutocompleteStoreState, showPopup: boolean) {
  return {
    'data-state': showPopup ? 'open' : 'closed',
    'data-anchor': s.anchor,
    ...(s.disabled ? { 'data-disabled': '' } : {}),
    ...(s.readOnly ? { 'data-readonly': '' } : {}),
    ...(s.invalid ? { 'data-invalid': '' } : {}),
    ...(s.pending ? { 'data-pending': '' } : {}),
  };
}

function buildEditorAttrs(
  s: AutocompleteStoreState,
  id: string,
  matches: readonly AutocompleteSuggestion[],
) {
  const show = shouldShowPopup(s, matches.length);
  const activeId = show ? activeHighlightId(s, matches) : null;
  return {
    ...controlDataAttrs(s, show),
    'aria-expanded': show ? 'true' : 'false',
    'aria-autocomplete': 'list',
    ...(show ? { 'aria-controls': `${id}-list` } : {}),
    ...(activeId !== null
      ? { 'aria-activedescendant': `${id}-suggestion-${sanitizeKey(activeId)}` }
      : {}),
    ...(s.ariaLabel !== undefined ? { 'aria-label': s.ariaLabel } : {}),
    ...(s.ariaLabelledBy !== undefined ? { 'aria-labelledby': s.ariaLabelledBy } : {}),
    ...(s.ariaDescribedBy !== undefined ? { 'aria-describedby': s.ariaDescribedBy } : {}),
    ...(s.invalid ? { 'aria-invalid': 'true' as const } : {}),
    ...(s.readOnly ? { 'aria-readonly': 'true' } : {}),
    ...(s.required ? { 'aria-required': 'true' } : {}),
    ...(s.disabled ? { 'aria-disabled': 'true' as const } : {}),
    ...(s.pending ? { 'aria-busy': 'true' as const } : {}),
  };
}

function projectPartState(s: AutocompleteStoreState): AutocompletePartState {
  return {
    open: s.open && !s.disabled && !s.readOnly,
    disabled: s.disabled,
    readOnly: s.readOnly,
    invalid: s.invalid,
    pending: s.pending,
    focused: !s.disabled && s.focused,
    anchor: s.anchor,
  };
}

function projectSuggestionState(
  s: AutocompleteStoreState,
  ctx: { readonly key: string; readonly props: SuggestionSlotProps; readonly api: AutocompleteApi },
): SuggestionPartState {
  const highlighted = activeHighlightId(s, ctx.api.getMatches()) === ctx.key;
  return {
    highlighted,
    active: highlighted,
    selected: highlighted,
    focused: highlighted,
    disabled: s.disabled || ctx.props.disabled === true,
  };
}

function filterAndRank(
  suggestions: readonly AutocompleteSuggestion[],
  query: string,
  customFilter: ((s: AutocompleteSuggestion, query: string) => boolean) | undefined,
  maxSuggestions: number | undefined,
): AutocompleteSuggestion[] {
  const needle = query.trim().toLowerCase();
  const matched =
    customFilter !== undefined
      ? suggestions.filter((item) => customFilter(item, query))
      : needle.length === 0
        ? [...suggestions]
        : suggestions
            .map((item) => ({ item, rank: rankMatch(item, needle) }))
            .filter(
              (entry): entry is { readonly item: AutocompleteSuggestion; readonly rank: number } =>
                entry.rank !== null,
            )
            .sort((a, b) => a.rank - b.rank)
            .map((entry) => entry.item);
  return maxSuggestions !== undefined && Number.isFinite(maxSuggestions) && maxSuggestions > 0
    ? matched.slice(0, Math.trunc(maxSuggestions))
    : matched;
}

function rankMatch(item: AutocompleteSuggestion, needle: string): number | null {
  const label = (item.label ?? item.value).toLowerCase();
  const value = item.value.toLowerCase();
  if (label.startsWith(needle) || value.startsWith(needle)) return 0;
  const keywords = (item.keywords ?? []).map((k) => k.toLowerCase());
  if (keywords.some((k) => k.startsWith(needle))) return 1;
  if (label.includes(needle) || value.includes(needle) || keywords.some((k) => k.includes(needle)))
    return 2;
  return null;
}

function sanitizeKey(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, '_');
}
