/**
 * Headless `combobox` primitive and GPUI adapter renderer.
 *
 * Composes `createTextEntry`, `createPopup`, and `createSelection` so the typed
 * filter query (`inputValue`) stays strictly distinct from the committed chosen
 * option (`value`). ArrowDown, ArrowUp, Home, and End move `highlightedKey`
 * across enabled filtered options without committing, Enter or option press
 * commits a matching option and clears the query, Escape or outside-press
 * dismisses the popup and reverts the uncommitted query while preserving
 * `value`, and zero-match queries show an explicit empty status while refusing
 * free-text commits.
 */

import { type InputState, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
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
  createSelection,
  initialSelectionState,
  type SelectionBehaviorOptions,
  type SelectionChangeReason,
  type SelectionStateSlice,
  syncSelectionState,
} from '../../behaviors/selection.ts';
import {
  clampTextSelection,
  createTextEntry,
  initialTextEntryState,
  syncTextEntryState,
  type TextEntryChangeReason,
  type TextEntryOptions,
  type TextEntryStateSlice,
} from '../../behaviors/text-entry.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
  type PrimitiveBaseOptions,
  type PrimitiveContext,
} from '../../define-primitive.ts';
import type { HandledKey } from '../../roles.ts';
import type { KitDensity, KitTone } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeSource,
  type ControllerHandle,
  createController,
} from '../../store.ts';

export interface ComboboxOption {
  readonly value: string;
  readonly label: string;
  readonly description?: string | undefined;
  readonly meta?: string | number | undefined;
  readonly group?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly textValue?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly tooltip?: string | undefined;
  readonly metaZone?: NativeElement | null | undefined;
}

interface OptionSlotProps extends BaseSlotProps {
  readonly value: string;
  readonly label: string;
  readonly ariaLabel?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly posInSet?: number | undefined;
  readonly setSize?: number | undefined;
  readonly hasDescription?: boolean | undefined;
  readonly hasMeta?: boolean | undefined;
}

interface ComboboxPrimitiveOptions extends PrimitiveBaseOptions, PopupBehaviorOptions {
  readonly options: readonly ComboboxOption[];
  readonly value?: string | null | undefined;
  readonly defaultValue?: string | null | undefined;
  readonly onValueChange?:
    | ((value: string | null, details: ChangeDetails<SelectionChangeReason>) => void)
    | undefined;
  readonly inputValue?: string | undefined;
  readonly defaultInputValue?: string | undefined;
  readonly onInputValueChange?:
    | ((query: string, details: ChangeDetails<TextEntryChangeReason>) => void)
    | undefined;
  readonly highlightedKey?: string | null | undefined;
  readonly defaultHighlightedKey?: string | null | undefined;
  readonly filterOption?: ((option: ComboboxOption, query: string) => boolean) | undefined;
  readonly placeholder?: string | undefined;
  readonly readOnly?: boolean | undefined;
  readonly required?: boolean | undefined;
  readonly invalid?: boolean | undefined;
  readonly clearable?: boolean | undefined;
  readonly clearLabel?: string | undefined;
  readonly toggleLabel?: string | undefined;
  readonly committedPrefix?: string | undefined;
  readonly unselectedLabel?: string | undefined;
  readonly emptyLabel?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly ariaLabelledBy?: string | undefined;
  readonly ariaDescribedBy?: string | undefined;
  readonly loop?: boolean | undefined;
  readonly hasNativeEditor?: boolean | undefined;
  readonly onReturnFocus?: ((targetId: string) => void) | undefined;
  readonly controller?: ComboboxController | undefined;
}

type ComboboxStoreState = PopupStateSlice &
  SelectionStateSlice &
  Omit<TextEntryStateSlice, 'value' | 'initialValue'> &
  ReturnType<typeof extractMeta> & {
    readonly value: string | null;
    readonly inputValue: string;
    readonly initialInputValue: string;
  };

interface ComboboxApi
  extends Pick<PopupBehavior, 'isOpen' | 'setOpen' | 'openPopup' | 'closePopup'> {
  readonly getValue: () => string | null;
  readonly getInputValue: () => string;
  readonly getHighlightedKey: () => string | null;
  readonly getActiveHighlightedKey: () => string | null;
  readonly getCommittedOption: () => ComboboxOption | null;
  readonly getFilteredOptions: () => readonly ComboboxOption[];
  readonly isSelected: (key: string) => boolean;
  readonly setInputValue: (next: string, source?: ChangeSource) => boolean;
  readonly setHighlightedKey: (key: string | null) => void;
  readonly commitOption: (key: string, source?: ChangeSource) => boolean;
  readonly commitHighlighted: (source?: ChangeSource) => boolean;
  readonly clear: (source?: ChangeSource) => boolean;
  readonly clearQuery: (source?: ChangeSource) => boolean;
  readonly toggleOpen: (source?: ChangeSource) => boolean;
  readonly handleKeyDown: (event: KitKeyEvent) => boolean;
  readonly handleOutsidePress: () => boolean;
  readonly preserveQueryOnTriggerPress: () => void;
  readonly clearPendingOutsidePress: () => void;
  readonly setFocused: (focused: boolean) => void;
  readonly syncNativeSelection: (start: number, end?: number) => readonly [number, number];
}

export type ComboboxController = ControllerHandle<ComboboxApi>;

export interface ComboboxRenderOptions
  extends Omit<ComboboxPrimitiveOptions, 'id' | 'hasNativeEditor' | 'strict'> {
  readonly id: string;
  readonly inputState?: InputState | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly listMaxHeight?: number;
  readonly showCommitted?: boolean;
  readonly emptyZone?: NativeElement | null | undefined;
  readonly onFocusChange?: ((focused: boolean) => void) | undefined;
  readonly instance?: ReturnType<typeof comboboxPrimitive.create> | undefined;
}

type ControlPartState = Readonly<
  Record<'open' | 'disabled' | 'readOnly' | 'invalid' | 'focused' | 'selected', boolean>
>;
type OptionPartState = Readonly<
  Record<'selected' | 'active' | 'highlighted' | 'disabled' | 'readOnly', boolean>
>;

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
const OPTION_PROPS = {
  value: 'string',
  label: 'string',
  ariaLabel: 'string',
  disabled: 'boolean',
  posInSet: 'number',
  setSize: 'number',
  hasDescription: 'boolean',
  hasMeta: 'boolean',
} as const;

export const comboboxPrimitive = definePrimitive({
  name: 'combobox',
  controlled: ['open', 'value', 'inputValue'],
  options: {
    options: 'list',
    value: 'value',
    defaultValue: 'value',
    onValueChange: 'callback',
    inputValue: 'string',
    defaultInputValue: 'string',
    onInputValueChange: 'callback',
    open: 'boolean',
    defaultOpen: 'boolean',
    onOpenChange: 'callback',
    highlightedKey: 'value',
    defaultHighlightedKey: 'value',
    filterOption: 'callback',
    placeholder: 'string',
    disabled: 'boolean',
    readOnly: 'boolean',
    required: 'boolean',
    invalid: 'boolean',
    clearable: 'boolean',
    clearLabel: 'string',
    toggleLabel: 'string',
    committedPrefix: 'string',
    unselectedLabel: 'string',
    emptyLabel: 'string',
    dismissOnEscape: 'boolean',
    dismissOnOutsidePress: 'boolean',
    anchor: 'string',
    ariaLabel: 'string',
    ariaLabelledBy: 'string',
    ariaDescribedBy: 'string',
    loop: 'boolean',
    hasNativeEditor: 'boolean',
    onReturnFocus: 'callback',
    controller: 'value',
  },
  state: (o: ComboboxPrimitiveOptions): ComboboxStoreState => {
    const initVal = o.value !== undefined ? o.value : (o.defaultValue ?? null);
    const selInit = initialSelectionState(toSelectionOpts(o, initVal));
    const {
      value: inputValue,
      initialValue: initialInputValue,
      ...textRest
    } = initialTextEntryState(toTextOpts(o));
    const filtered = filterOptions(o.options, inputValue, o.filterOption);
    const highlightedKey =
      o.highlightedKey !== undefined
        ? o.highlightedKey
        : o.defaultHighlightedKey !== undefined
          ? o.defaultHighlightedKey
          : resolveHighlight(filtered, selInit.highlightedKey, initVal);
    return {
      ...initialPopupState(o, 'bottom_left'),
      returnFocusTarget: formatPartAddress(o.id ?? 'combobox', 'editor', ''),
      ...selInit,
      ...textRest,
      highlightedKey,
      value: initVal,
      inputValue,
      initialInputValue,
      ...extractMeta(o),
    };
  },
  sync: (o: ComboboxPrimitiveOptions, cur: ComboboxStoreState): Partial<ComboboxStoreState> => {
    const nextVal = o.value !== undefined ? o.value : cur.value;
    const { value: _v, ...textSync } = syncTextEntryState(toTextOpts(o), toTextSlice(cur));
    const nextInput = o.inputValue !== undefined ? o.inputValue : cur.inputValue;
    const [selectionStart, selectionEnd] = clampTextSelection(nextInput.length, [
      textSync.selectionStart ?? cur.selectionStart,
      textSync.selectionEnd ?? cur.selectionEnd,
    ]);
    return {
      ...syncPopupState(o, 'bottom_left'),
      ...syncSelectionState(toSelectionOpts(o, o.value !== undefined ? nextVal : undefined)),
      ...textSync,
      ...(o.value !== undefined ? { value: nextVal } : {}),
      ...(o.inputValue !== undefined ? { inputValue: nextInput } : {}),
      ...(o.highlightedKey !== undefined ? { highlightedKey: o.highlightedKey } : {}),
      selectionStart,
      selectionEnd,
      ...extractMeta(o),
    };
  },
  api: (context): ComboboxApi => {
    const editorAddr = formatPartAddress(context.id, 'editor', '');
    const popup = createPopup(context, {
      onReturnFocus: (targetId) => context.options().onReturnFocus?.(targetId),
    });
    const selection = createSelection(adaptSelection(context));
    const textEntry = createTextEntry(adaptTextEntry(context), { clearOnEscape: false });

    const getFilteredOptions = () =>
      filterOptions(
        context.store.get().options,
        textEntry.getValue(),
        context.options().filterOption,
      );
    const getActiveHighlightedKey = () =>
      resolveHighlight(
        getFilteredOptions(),
        selection.getHighlightedKey(),
        selection.getPrimaryValue(),
      );
    const syncHighlight = () => selection.setHighlightedKey(getActiveHighlightedKey());
    const revertQuery = (source: ChangeSource = 'programmatic') =>
      textEntry.getValue().length > 0 && textEntry.setValue('', { reason: 'reset', source });

    const setInputValue = (next: string, source: ChangeSource = 'keyboard'): boolean => {
      const s = context.store.get();
      if (s.disabled || s.readOnly || !textEntry.setValue(next, { reason: 'input', source })) {
        return false;
      }
      if (!popup.isOpen()) popup.openPopup('trigger-key', source, editorAddr);
      syncHighlight();
      return true;
    };

    const commitOption = (key: string, source: ChangeSource = 'pointer'): boolean => {
      const s = context.store.get();
      const opt = getFilteredOptions().find((item) => item.value === key);
      if (s.disabled || s.readOnly || opt === undefined || opt.disabled === true) return false;
      const ok =
        selection.getPrimaryValue() === key ||
        selection.selectKey(key, {
          reason: source === 'keyboard' ? 'item-key' : 'item-press',
          source,
        });
      if (!ok) return false;
      selection.setHighlightedKey(key);
      revertQuery(source);
      popup.closePopup('item-select', source);
      return true;
    };

    const commitHighlighted = (source: ChangeSource = 'keyboard'): boolean => {
      const activeKey = popup.isOpen() ? getActiveHighlightedKey() : null;
      return activeKey !== null && commitOption(activeKey, source);
    };

    const clear = (source: ChangeSource = 'pointer'): boolean => {
      const s = context.store.get();
      if (s.disabled || s.readOnly) return false;
      const clearedQuery = textEntry.clear(source);
      const clearedSel =
        selection.getPrimaryValue() !== null &&
        selection.clearSelection({ reason: 'clear', source });
      if (clearedSel || clearedQuery) selection.setHighlightedKey(null);
      return clearedSel || clearedQuery;
    };

    const dismissAndRevert = (closed: boolean, source: ChangeSource): boolean => {
      if (closed) {
        revertQuery(source);
        selection.setHighlightedKey(selection.getPrimaryValue());
      }
      return closed;
    };

    const toggleOpen = (source: ChangeSource = 'pointer'): boolean => {
      const s = context.store.get();
      if (s.disabled || s.readOnly) return false;
      const reason = source === 'keyboard' ? 'trigger-key' : 'trigger-press';
      if (popup.isOpen()) return dismissAndRevert(popup.closePopup(reason, source), source);
      const opened = popup.openPopup(reason, source, editorAddr);
      if (opened) syncHighlight();
      return opened;
    };

    const moveHighlight = (dir: 'next' | 'prev' | 'first' | 'last'): boolean => {
      const enabled = getFilteredOptions().filter((opt) => opt.disabled !== true);
      if (enabled.length === 0) {
        selection.setHighlightedKey(null);
        return false;
      }
      const cur = selection.getHighlightedKey();
      const idx = cur !== null ? enabled.findIndex((opt) => opt.value === cur) : -1;
      const last = enabled.length - 1;
      const loop = context.store.get().loop;
      const nextIdx =
        dir === 'first'
          ? 0
          : dir === 'last'
            ? last
            : idx === -1
              ? dir === 'next'
                ? 0
                : last
              : dir === 'next'
                ? idx < last
                  ? idx + 1
                  : loop
                    ? 0
                    : last
                : idx > 0
                  ? idx - 1
                  : loop
                    ? last
                    : 0;
      const target = enabled[nextIdx];
      if (target === undefined) return false;
      selection.setHighlightedKey(target.value);
      return true;
    };

    const handleKeyDown = (event: KitKeyEvent): boolean => {
      const s = context.store.get();
      if (s.disabled) return false;
      if (event.key === 'Escape') {
        if (popup.isOpen() && s.dismissOnEscape) {
          event.stopPropagation();
          return dismissAndRevert(popup.closePopup('escape-key', 'keyboard'), 'keyboard');
        }
        if (!(popup.isOpen() || s.readOnly) && textEntry.getValue().length > 0) {
          event.stopPropagation();
          return revertQuery('keyboard');
        }
        return false;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        if (s.readOnly && !popup.isOpen()) return false;
        event.stopPropagation();
        if (!popup.isOpen()) {
          popup.openPopup('trigger-key', 'keyboard', editorAddr);
          const committed = selection.getPrimaryValue();
          const enabled = getFilteredOptions().filter((opt) => opt.disabled !== true);
          if (committed !== null && enabled.some((opt) => opt.value === committed)) {
            selection.setHighlightedKey(committed);
            return true;
          }
          return moveHighlight(event.key === 'ArrowUp' ? 'last' : 'first');
        }
        return moveHighlight(event.key === 'ArrowDown' ? 'next' : 'prev');
      }
      if ((event.key === 'Home' || event.key === 'End') && popup.isOpen() && !s.hasNativeEditor) {
        event.stopPropagation();
        return moveHighlight(event.key === 'Home' ? 'first' : 'last');
      }
      if (event.key === 'Enter') {
        if (s.hasNativeEditor) return false;
        event.stopPropagation();
        return !s.readOnly && commitHighlighted('keyboard');
      }
      if (s.hasNativeEditor) return false;
      const before = textEntry.getValue();
      const handled = textEntry.handleKeyDown(event);
      if (handled && textEntry.getValue() !== before) {
        if (!popup.isOpen()) popup.openPopup('trigger-key', 'keyboard', editorAddr);
        syncHighlight();
      }
      return handled;
    };

    let pendingOutsideRestore: {
      readonly inputValue: string;
      readonly highlightedKey: string | null;
      readonly selectionStart: number;
      readonly selectionEnd: number;
    } | null = null;

    const handleOutsidePress = (): boolean => {
      const s = context.store.get();
      const snapshot = popup.isOpen()
        ? {
            inputValue: textEntry.getValue(),
            highlightedKey: selection.getHighlightedKey(),
            selectionStart: s.selectionStart,
            selectionEnd: s.selectionEnd,
          }
        : null;
      const closed = dismissAndRevert(popup.handleOutsidePress(), 'pointer');
      pendingOutsideRestore = closed ? snapshot : null;
      return closed;
    };

    const preserveQueryOnTriggerPress = (): void => {
      if (pendingOutsideRestore === null) return;
      const saved = pendingOutsideRestore;
      pendingOutsideRestore = null;
      context.store.set({
        open: true,
        inputValue: saved.inputValue,
        highlightedKey: saved.highlightedKey,
        selectionStart: saved.selectionStart,
        selectionEnd: saved.selectionEnd,
        selectionRequestId: context.store.get().selectionRequestId + 1,
      });
    };

    return {
      isOpen: popup.isOpen,
      setOpen: popup.setOpen,
      openPopup: popup.openPopup,
      closePopup: popup.closePopup,
      getValue: selection.getPrimaryValue,
      getInputValue: textEntry.getValue,
      getHighlightedKey: selection.getHighlightedKey,
      getActiveHighlightedKey,
      getCommittedOption: () =>
        context.store.get().options.find((opt) => opt.value === selection.getPrimaryValue()) ??
        null,
      getFilteredOptions,
      isSelected: selection.isSelected,
      setInputValue,
      setHighlightedKey: selection.setHighlightedKey,
      commitOption,
      commitHighlighted,
      clear,
      clearQuery: revertQuery,
      toggleOpen,
      handleKeyDown,
      handleOutsidePress,
      preserveQueryOnTriggerPress,
      clearPendingOutsidePress: () => {
        pendingOutsideRestore = null;
      },
      setFocused: textEntry.setFocused,
      syncNativeSelection: textEntry.syncNativeSelection,
    };
  },
  slots: (slot) => {
    const ctl = slot<BaseSlotProps, ControlPartState>;
    const optSub = {
      props: OPTION_PROPS,
      present: (s: ComboboxStoreState) => s.open,
      state: projectOptionState,
    } as const;
    return {
      root: ctl({
        state: projectControlState,
        attrs: (s) => ({
          'data-state': s.open ? 'open' : 'closed',
          'data-anchor': s.anchor,
          ...(s.value !== null ? { 'data-has-value': '' } : {}),
          ...statusDataAttrs(s),
        }),
      }),
      committedReadout: ctl({
        state: projectControlState,
        attrs: (s, { id }) => ({
          id: `${id}-committedReadout`,
          ...(s.value !== null ? { 'data-has-value': '' } : {}),
          ...statusDataAttrs(s),
        }),
      }),
      control: ctl({
        state: projectControlState,
        attrs: (s) => ({ 'data-state': s.open ? 'open' : 'closed', ...statusDataAttrs(s) }),
      }),
      editor: ctl({
        role: 'combobox',
        focus: (s) => (s.hasNativeEditor ? 'native' : 'tab-stop'),
        keys: EDITOR_KEYS,
        state: projectControlState,
        attrs: (s, { id, api }) => {
          const activeKey =
            s.open && api.getFilteredOptions().length > 0 ? api.getActiveHighlightedKey() : null;
          return {
            id: `${id}-editor`,
            'aria-expanded': s.open ? 'true' : 'false',
            'aria-autocomplete': 'list',
            'aria-haspopup': 'listbox',
            ...(s.open ? { 'aria-controls': `${id}-list` } : {}),
            ...(activeKey !== null
              ? { 'aria-activedescendant': `${id}-option-${sanitizeKey(activeKey)}` }
              : {}),
            ...(s.ariaLabelledBy !== undefined
              ? { 'aria-labelledby': s.ariaLabelledBy }
              : { 'aria-label': s.ariaLabel }),
            ...(s.ariaDescribedBy !== undefined ? { 'aria-describedby': s.ariaDescribedBy } : {}),
            ...(s.readOnly ? { 'aria-readonly': 'true' } : {}),
            ...(s.required ? { 'aria-required': 'true' } : {}),
            ...(s.invalid ? { 'aria-invalid': 'true' } : {}),
            ...(s.disabled ? { 'aria-disabled': 'true' } : {}),
            ...statusDataAttrs(s),
          };
        },
        on: {
          keyDown: (ev, { api }) => {
            api.handleKeyDown(ev);
          },
          focus: ({ api }) => api.setFocused(true),
          blur: ({ api }) => api.setFocused(false),
        },
      }),
      clearButton: ctl({
        role: 'button',
        focus: 'tab-stop',
        present: (s) =>
          s.clearable &&
          !s.disabled &&
          !s.readOnly &&
          (s.value !== null || s.inputValue.length > 0),
        state: (s) => ({ ...projectControlState(s), focused: false }),
        attrs: (s, { id }) => ({ id: `${id}-clearButton`, 'aria-label': s.clearLabel }),
        press: ({ api }, ev) => {
          api.clear(ev?.source ?? 'pointer');
        },
      }),
      toggleButton: ctl({
        role: 'button',
        focus: 'tab-stop',
        keys: ['Escape'],
        state: (s) => ({ ...projectControlState(s), focused: false }),
        attrs: (s, { id }) => ({
          id: `${id}-toggleButton`,
          'aria-label': s.toggleLabel,
          'aria-expanded': s.open ? 'true' : 'false',
          ...(s.open ? { 'aria-controls': `${id}-list` } : {}),
          ...statusDataAttrs(s),
        }),
        press: ({ api }, ev) => {
          api.toggleOpen(ev?.source ?? 'pointer');
        },
        on: {
          keyDown: (ev, { api }) => {
            if (ev.key === 'Escape') api.handleKeyDown(ev);
          },
        },
      }),
      surface: ctl({
        present: (s) => s.open,
        state: projectControlState,
        attrs: (s, { id }) => ({
          id: `${id}-surface`,
          'data-state': 'open',
          'data-anchor': s.anchor,
        }),
      }),
      list: ctl({
        role: 'listbox',
        present: (s) => s.open,
        keys: EDITOR_KEYS,
        state: projectControlState,
        attrs: (s, { id }) => ({
          id: `${id}-list`,
          'aria-orientation': 'vertical',
          ...(s.ariaLabelledBy !== undefined
            ? { 'aria-labelledby': s.ariaLabelledBy }
            : { 'aria-label': `${s.ariaLabel} options` }),
          ...(s.readOnly ? { 'aria-readonly': 'true', 'data-readonly': '' } : {}),
        }),
        on: {
          keyDown: (ev, { api }) => {
            api.handleKeyDown(ev);
          },
        },
      }),
      groupLabel: slot<BaseSlotProps & { readonly value: string }, ControlPartState>({
        props: { value: 'string' },
        present: (s) => s.open,
        state: projectControlState,
        attrs: (_s, { id, key }) => ({ id: `${id}-group-${sanitizeKey(key)}` }),
      }),
      option: slot<OptionSlotProps, OptionPartState>({
        role: 'option',
        focus: 'active-descendant',
        ...optSub,
        attrs: (s, { id, key, props, api }) => {
          const selected = api.isSelected(key);
          const active = api.getActiveHighlightedKey() === key;
          const disabled = s.disabled || props.disabled === true;
          return {
            id: `${id}-option-${sanitizeKey(key)}`,
            'aria-selected': selected ? 'true' : 'false',
            ...(props.posInSet !== undefined ? { 'aria-posinset': String(props.posInSet) } : {}),
            ...(props.setSize !== undefined ? { 'aria-setsize': String(props.setSize) } : {}),
            ...(disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
            ...(s.readOnly ? { 'data-readonly': '' } : {}),
            ...(selected ? { 'data-selected': '' } : {}),
            ...(active ? { 'data-active': '', 'data-highlighted': '' } : {}),
            ...(props.ariaLabel !== undefined ? { 'aria-label': props.ariaLabel } : {}),
          };
        },
        press: ({ key, props, api }, ev) => {
          if (props.disabled !== true) api.commitOption(key, ev?.source ?? 'pointer');
        },
      }),
      indicator: slot<OptionSlotProps, OptionPartState>({ role: 'presentation', ...optSub }),
      optionLabel: slot<OptionSlotProps, OptionPartState>(optSub),
      optionDescription: slot<OptionSlotProps, OptionPartState>({
        ...optSub,
        present: (s, { props }) => s.open && props.hasDescription === true,
      }),
      optionMeta: slot<OptionSlotProps, OptionPartState>({
        ...optSub,
        present: (s, { props }) => s.open && props.hasMeta === true,
      }),
      empty: ctl({
        role: 'status',
        present: (s, { api }) => s.open && api.getFilteredOptions().length === 0,
        state: projectControlState,
        attrs: (_s, { id }) => ({ id: `${id}-empty`, 'aria-live': 'polite' }),
      }),
    };
  },
  agent: {
    actions: [
      'setOpen',
      'openPopup',
      'closePopup',
      'setInputValue',
      'setHighlightedKey',
      'commitOption',
      'commitHighlighted',
      'clear',
      'clearQuery',
      'toggleOpen',
    ],
  },
});

/** Creates an external imperative controller for a `combobox` instance. */
export const createComboboxController = (): ComboboxController => createController<ComboboxApi>();

/** Renders a `combobox` component into a GPUI `NativeElement` using the active skin. */
export function renderCombobox(
  context: KitRenderContext | undefined,
  options: ComboboxRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const editorAddr = formatPartAddress(options.id, 'editor', '');
  const hasNativeEditor =
    options.disabled !== true &&
    (options.inputState !== undefined || env.host?.getInputState(editorAddr) !== undefined);
  const {
    inputState,
    focused,
    tooltip,
    tone,
    density,
    listMaxHeight,
    showCommitted = true,
    emptyZone,
    onFocusChange,
    instance: ext,
    ...primOpts
  } = options;
  const instance = mountPrimitive(
    comboboxPrimitive,
    {
      ...primOpts,
      hasNativeEditor,
      onReturnFocus: (addr) => {
        restoreTriggerFocus(env.host, addr);
        options.onReturnFocus?.(addr);
      },
    },
    env,
    ext,
  );
  instance.api.clearPendingOutsidePress();
  const s = instance.getState();
  const isFocused = isHostedEditorFocused(env.host, editorAddr, s.disabled, s.focused, focused);
  const paint = (
    part: RenderPartOptions['part'],
    extra?: Omit<RenderPartOptions, 'instance' | 'part'>,
  ) => renderPart({ instance, context, tone, density, part, ...extra });

  const committedEl = !showCommitted
    ? null
    : paint(instance.part('committedReadout'), {
        container: 'row',
        children: [
          `${s.committedPrefix} ${instance.api.getCommittedOption()?.label ?? s.unselectedLabel}`,
        ],
      });
  const hostedInput = renderHostedInputEditor({
    id: `${options.id}-input`,
    address: editorAddr,
    host: env.host,
    inputState,
    tokens: env.tokens,
    value: s.inputValue,
    placeholder: showCommitted ? s.placeholder : '',
    disabled: s.disabled,
    readOnly: s.readOnly,
    focused: isFocused,
    selectionRange: [s.selectionStart, s.selectionEnd],
    selectionRequest:
      s.selectionRequestId > 0
        ? { id: s.selectionRequestId, range: [s.selectionStart, s.selectionEnd] }
        : undefined,
    selectionSource: createHostedSelectionSource(instance, (cur) => cur.inputValue),
    onValueChange: (next) => {
      instance.api.setInputValue(next, 'keyboard');
    },
    onSelectionChange: ([start, end]) => {
      instance.api.syncNativeSelection(start, end);
    },
    onSubmit: () => {
      instance.api.commitHighlighted('keyboard');
    },
    onFocusChange: (next) => {
      instance.api.setFocused(next);
      onFocusChange?.(next);
    },
    onPointerDown: () => {
      instance.api.preserveQueryOnTriggerPress();
      if (!instance.api.isOpen()) instance.api.toggleOpen('pointer');
    },
  });
  // Native placeholders are fixed when the editor is created. Keep the selected
  // label separate from the query so typing starts a fresh search.
  if (!(showCommitted || s.inputValue)) {
    const selected = instance.api.getCommittedOption();
    hostedInput
      .min_h(env.tokens.fontSize.lg)
      .relative()
      .child(
        div()
          .absolute()
          .inset_0()
          .flex()
          .items_center()
          .text_color(selected ? env.tokens.colors.foreground : env.tokens.colors.dim)
          .child(
            div()
              .truncate()
              .child(selected?.label ?? s.placeholder),
          ),
      );
  }
  const controlEl = paint(instance.part('control'), {
    container: 'row',
    focused: isFocused,
    tooltip,
    children: [
      paint(instance.part('editor'), {
        container: 'row',
        focused: isFocused,
        notifyOnActivation: true,
        children: [hostedInput],
      }),
      paint(instance.part('clearButton'), {
        container: 'row',
        notifyOnActivation: true,
        children: ['×'],
      }),
      paint(instance.part('toggleButton'), {
        container: 'row',
        notifyOnActivation: true,
        children: [s.open ? '▴' : '▾'],
      }),
    ],
  });

  const rows: NativeElement[] = [];
  if (s.open) {
    const filtered = instance.api.getFilteredOptions();
    const activeKey = instance.api.getActiveHighlightedKey();
    let lastGroup: string | undefined;
    let groupSeq = 0;
    for (let idx = 0; idx < filtered.length; idx += 1) {
      const opt = filtered[idx];
      if (opt === undefined) continue;
      if (opt.group && opt.group !== lastGroup) {
        lastGroup = opt.group;
        groupSeq += 1;
        const gEl = paint(instance.part('groupLabel', { value: `${groupSeq}-${opt.group}` }), {
          children: [opt.group],
        });
        if (gEl !== null) rows.push(gEl);
      }
      const metaNode = opt.metaZone ?? (opt.meta !== undefined ? String(opt.meta) : undefined);
      const slotProps: OptionSlotProps = {
        value: opt.value,
        label: opt.label,
        ariaLabel: opt.ariaLabel,
        disabled: opt.disabled,
        posInSet: idx + 1,
        setSize: filtered.length,
        hasDescription: (opt.description ?? '').length > 0,
        hasMeta: Boolean(metaNode),
      };
      const labelEl = paint(instance.part('optionLabel', slotProps), { children: [opt.label] });
      const descEl = paint(instance.part('optionDescription', slotProps), {
        children: opt.description !== undefined ? [opt.description] : [],
      });
      const textCol =
        labelEl && descEl
          ? v_flex()
              .flex_1()
              .min_w(env.tokens.space.s0)
              .gap(env.tokens.space.s2)
              .children([labelEl, descEl])
          : (labelEl?.flex_1().min_w(env.tokens.space.s0) ?? descEl);
      const optEl = paint(instance.part('option', slotProps), {
        container: 'row',
        focused: activeKey === opt.value,
        tooltip: opt.tooltip,
        notifyOnActivation: true,
        children: [
          paint(instance.part('indicator', slotProps), {
            container: 'row',
            children: instance.api.isSelected(opt.value) ? ['✓'] : [],
          }),
          textCol,
          paint(instance.part('optionMeta', slotProps), {
            container: 'row',
            children: metaNode ? [metaNode] : [],
          }),
        ],
      });
      if (optEl !== null) rows.push(optEl);
    }
    const q = s.inputValue.trim();
    const emptyEl = paint(instance.part('empty'), {
      container: 'row',
      children: [
        emptyZone ??
          s.emptyLabel ??
          (q.length > 0 ? `No matching options for "${q}"` : 'No matching options'),
      ],
    });
    if (emptyEl !== null) rows.push(emptyEl);
  }

  const listEl = paint(instance.part('list'), {
    container: 'column',
    notifyOnActivation: true,
    children: rows,
  });
  if (listMaxHeight !== undefined && listMaxHeight > 0)
    listEl?.max_h(listMaxHeight).overflow_y_scroll();
  const surfaceEl = paint(instance.part('surface'), { container: 'column', children: [listEl] });
  const anchoredEl = renderAnchoredPopup({
    motion: { owner: instance, env },
    id: `${instance.id}-popup`,
    trigger: controlEl ?? div().id(`${instance.id}-control-fallback`),
    open: s.open,
    surface: surfaceEl,
    anchor: s.anchor,
    dismissOnOutsidePress: s.dismissOnOutsidePress,
    onOutsidePress: () => instance.api.handleOutsidePress(),
  });
  return (
    paint(instance.part('root'), { container: 'column', children: [committedEl, anchoredEl] }) ??
    div().id(options.id)
  );
}

function extractMeta(o: ComboboxPrimitiveOptions) {
  return {
    options: o.options,
    clearable: o.clearable === true,
    clearLabel: o.clearLabel ?? 'Clear selection',
    toggleLabel: o.toggleLabel ?? 'Toggle options',
    committedPrefix: o.committedPrefix ?? 'Chosen:',
    unselectedLabel: o.unselectedLabel ?? 'None',
    emptyLabel: o.emptyLabel,
    ariaLabel: o.ariaLabel ?? 'Combobox',
    ariaLabelledBy: o.ariaLabelledBy,
    ariaDescribedBy: o.ariaDescribedBy,
    loop: o.loop ?? true,
    hasNativeEditor: o.hasNativeEditor === true,
  };
}

function toTextOpts(o: ComboboxPrimitiveOptions): TextEntryOptions {
  return {
    value: o.inputValue,
    defaultValue: o.defaultInputValue ?? '',
    placeholder: o.placeholder ?? 'Filter options...',
    disabled: o.disabled,
    readOnly: o.readOnly,
    required: o.required,
    invalid: o.invalid,
    onValueChange: o.onInputValueChange,
  };
}

function toSelectionOpts(
  o: ComboboxPrimitiveOptions,
  controlledVal: string | null | undefined,
): SelectionBehaviorOptions {
  return {
    mode: 'single',
    selectedKeys:
      controlledVal !== undefined ? (controlledVal !== null ? [controlledVal] : []) : undefined,
    defaultSelectedKeys: o.defaultValue ? [o.defaultValue] : [],
    deselectable: o.clearable,
    disabled: o.disabled,
    readOnly: o.readOnly,
    onSelectedKeysChange: (keys, details) => o.onValueChange?.(keys[0] ?? null, details),
  };
}

function toTextSlice(s: ComboboxStoreState): TextEntryStateSlice {
  return { ...s, value: s.inputValue, initialValue: s.initialInputValue };
}

function adaptTextEntry(
  ctx: Pick<
    PrimitiveContext<ComboboxPrimitiveOptions, ComboboxStoreState>,
    'store' | 'options' | 'isControlled'
  >,
) {
  return {
    store: {
      get: () => toTextSlice(ctx.store.get()),
      set: (p: Partial<TextEntryStateSlice>) => {
        const { value, initialValue, ...rest } = p;
        return ctx.store.set({
          ...rest,
          ...(value !== undefined ? { inputValue: value } : {}),
          ...(initialValue !== undefined ? { initialInputValue: initialValue } : {}),
        });
      },
      subscribe: (
        fn: (s: TextEntryStateSlice, changed: ReadonlySet<keyof TextEntryStateSlice>) => void,
      ) =>
        ctx.store.subscribe((s, changed) => {
          const mapped = new Set<keyof TextEntryStateSlice>();
          for (const k of changed)
            mapped.add(k === 'inputValue' ? 'value' : (k as keyof TextEntryStateSlice));
          fn(toTextSlice(s), mapped);
        }),
      version: ctx.store.version,
    },
    options: () => toTextOpts(ctx.options()),
    isControlled: (k: keyof TextEntryStateSlice & string) =>
      k === 'value' && ctx.isControlled('inputValue'),
  };
}

function adaptSelection(
  ctx: Pick<
    PrimitiveContext<ComboboxPrimitiveOptions, ComboboxStoreState>,
    'store' | 'options' | 'isControlled'
  >,
) {
  return {
    store: {
      get: () => ctx.store.get(),
      set: (p: Partial<SelectionStateSlice>) =>
        ctx.store.set(
          p.selectedKeys !== undefined ? { ...p, value: p.selectedKeys[0] ?? null } : p,
        ),
      subscribe: (
        fn: (s: SelectionStateSlice, changed: ReadonlySet<keyof SelectionStateSlice>) => void,
      ) =>
        ctx.store.subscribe((s, changed) => {
          const mapped = new Set<keyof SelectionStateSlice>();
          for (const k of changed)
            mapped.add(k === 'value' ? 'selectedKeys' : (k as keyof SelectionStateSlice));
          fn(s, mapped);
        }),
      version: ctx.store.version,
    },
    options: () => toSelectionOpts(ctx.options(), ctx.options().value),
    isControlled: (k: keyof SelectionStateSlice & string) =>
      k === 'selectedKeys' && ctx.isControlled('value'),
  };
}

function filterOptions(
  options: readonly ComboboxOption[],
  rawQuery: string,
  customFilter?: (option: ComboboxOption, query: string) => boolean,
): readonly ComboboxOption[] {
  const query = rawQuery.trim();
  if (query.length === 0) return options;
  if (customFilter !== undefined) return options.filter((opt) => customFilter(opt, rawQuery));
  const needle = query.toLowerCase();
  return options.filter((opt) =>
    [opt.label, opt.textValue, opt.description, opt.group]
      .filter((part): part is string => typeof part === 'string' && part.length > 0)
      .join(' ')
      .toLowerCase()
      .includes(needle),
  );
}

function resolveHighlight(
  filtered: readonly ComboboxOption[],
  cur: string | null,
  committed: string | null,
): string | null {
  const enabled = filtered.filter((opt) => opt.disabled !== true);
  if (enabled.length === 0) return null;
  if (cur !== null && enabled.some((opt) => opt.value === cur)) return cur;
  if (committed !== null && enabled.some((opt) => opt.value === committed)) return committed;
  return enabled[0]?.value ?? null;
}

function statusDataAttrs(s: ComboboxStoreState) {
  return {
    ...(s.disabled ? { 'data-disabled': '' } : {}),
    ...(s.readOnly ? { 'data-readonly': '' } : {}),
    ...(s.invalid ? { 'data-invalid': '' } : {}),
  };
}

function projectControlState(s: ComboboxStoreState): ControlPartState {
  return {
    open: s.open,
    disabled: s.disabled,
    readOnly: s.readOnly,
    invalid: s.invalid,
    focused: !s.disabled && s.focused,
    selected: s.value !== null,
  };
}

function projectOptionState(
  s: ComboboxStoreState,
  ctx: {
    readonly key: string;
    readonly props: { readonly disabled?: boolean | undefined };
    readonly api: ComboboxApi;
  },
): OptionPartState {
  const active = ctx.api.getActiveHighlightedKey() === ctx.key;
  return {
    selected: ctx.api.isSelected(ctx.key),
    active,
    highlighted: active,
    disabled: s.disabled || ctx.props.disabled === true,
    readOnly: s.readOnly,
  };
}

function sanitizeKey(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, '_');
}
