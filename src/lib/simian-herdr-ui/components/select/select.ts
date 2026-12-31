/**
 * Headless `select` primitive and GPUI adapter renderer.
 *
 * Composes `createPopup`, `createSelection`, and `createTypeahead` with
 * `renderAnchoredPopup` and `renderListbox` to choose a single value from a
 * closed set while showing the committed choice when collapsed. Keeps keyboard
 * highlight distinct from the committed trigger value until Enter, Space, or
 * pointer click commits the choice and restores trigger focus.
 */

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
  createPopup,
  initialPopupState,
  type PopupAnchor,
  type PopupBehavior,
  type PopupBehaviorOptions,
  type PopupChangeReason,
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
import { createTypeahead } from '../../behaviors/typeahead.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { HandledKey } from '../../roles.ts';
import type { KitDensity, KitTone } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ChangeSource,
  type ControllerHandle,
  createController,
} from '../../store.ts';
import { createListboxController, type ListboxOption, renderListbox } from '../listbox/listbox.ts';

type SelectStoreState = PopupStateSlice &
  SelectionStateSlice &
  ReturnType<typeof syncSelectFields> & { readonly value: string | null };
type SelectPartState = Readonly<
  Record<'open' | 'hasValue' | 'disabled' | 'readOnly' | 'invalid', boolean>
>;

interface SelectApi
  extends Pick<
    PopupBehavior,
    'isOpen' | 'setOpen' | 'handleSurfaceKeyDown' | 'handleOutsidePress'
  > {
  readonly getValue: () => string | null;
  readonly getHighlightedKey: () => string | null;
  readonly getAnchor: () => PopupAnchor;
  readonly open: PopupBehavior['openPopup'];
  readonly close: PopupBehavior['closePopup'];
  readonly toggle: PopupBehavior['togglePopup'];
  readonly selectValue: (v: string, d?: ChangeDispatchOptions<SelectionChangeReason>) => boolean;
  readonly commitOption: (v: string, d?: ChangeDispatchOptions<SelectionChangeReason>) => boolean;
  readonly clear: (d?: ChangeDispatchOptions<SelectionChangeReason>, focusId?: string) => boolean;
  readonly setHighlightedKey: (key: string | null) => void;
  readonly hasOption: (key: string) => boolean;
  readonly hasCommittedGlyph: () => boolean;
  readonly handleTriggerPress: (invokerId: string, source: ChangeSource) => boolean;
  readonly handleTriggerKeyDown: (ev: KitKeyEvent, invokerId?: string, nowMs?: number) => boolean;
  readonly resetTypeahead: () => void;
}

type SelectController = ControllerHandle<SelectApi>;

interface SelectPrimitiveOptions extends PrimitiveBaseOptions, PopupBehaviorOptions {
  readonly options: readonly ListboxOption[];
  readonly value?: string | null | undefined;
  readonly defaultValue?: string | null | undefined;
  readonly onValueChange?:
    | ((value: string | null, details: ChangeDetails<SelectionChangeReason>) => void)
    | undefined;
  readonly highlightedKey?: string | null | undefined;
  readonly defaultHighlightedKey?: string | null | undefined;
  readonly placeholder?: string | undefined;
  readonly clearable?: boolean | undefined;
  readonly clearAriaLabel?: string | undefined;
  readonly readOnly?: boolean | undefined;
  readonly invalid?: boolean | undefined;
  readonly invalidMessage?: string | undefined;
  readonly required?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly ariaLabelledBy?: string | undefined;
  readonly listboxAriaLabel?: string | undefined;
  readonly typeaheadTimeoutMs?: number | undefined;
  readonly onReturnFocus?: ((targetId: string) => void) | undefined;
  readonly controller?: SelectController | undefined;
}

export interface SelectOptions extends Omit<SelectPrimitiveOptions, 'id'> {
  readonly id: string;
  readonly emptyLabel?: string | undefined;
  readonly emptyZone?: NativeElement | null | undefined;
  readonly focused?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly density?: KitDensity | undefined;
  readonly tone?: KitTone | undefined;
  readonly instance?: SelectPrimitiveInstance | undefined;
}

const SELECT_KEYS: readonly HandledKey[] = [
  'ArrowDown',
  'ArrowUp',
  'Home',
  'End',
  'Enter',
  'Space',
  'Escape',
  'typeahead',
];

interface ListboxBridge {
  readonly controller: ReturnType<typeof createListboxController>;
  lastSyncedHighlight: string | null;
  pendingFocusRestore: string | null;
  unsubListbox: (() => void) | null;
}

const listboxBridges = new WeakMap<SelectPrimitiveInstance, ListboxBridge>();

export const selectPrimitive = definePrimitive({
  name: 'select',
  options: {
    options: 'list',
    open: 'boolean',
    defaultOpen: 'boolean',
    dismissOnEscape: 'boolean',
    dismissOnOutsidePress: 'boolean',
    anchor: 'string',
    onOpenChange: 'callback',
    value: 'value',
    defaultValue: 'value',
    onValueChange: 'callback',
    highlightedKey: 'value',
    defaultHighlightedKey: 'value',
    placeholder: 'string',
    clearable: 'boolean',
    clearAriaLabel: 'string',
    disabled: 'boolean',
    readOnly: 'boolean',
    invalid: 'boolean',
    invalidMessage: 'string',
    required: 'boolean',
    ariaLabel: 'string',
    ariaLabelledBy: 'string',
    listboxAriaLabel: 'string',
    typeaheadTimeoutMs: 'number',
    onReturnFocus: 'callback',
    controller: 'value',
  },
  state: (o: SelectPrimitiveOptions): SelectStoreState => {
    const sel = initialSelectionState(toSelectionOptions(o));
    return {
      ...initialPopupState(o, 'bottom_left'),
      returnFocusTarget: formatPartAddress(o.id ?? 'select', 'trigger', ''),
      ...sel,
      value: sel.selectedKeys[0] ?? null,
      highlightedKey: o.highlightedKey ?? o.defaultHighlightedKey ?? sel.highlightedKey,
      ...syncSelectFields(o),
    };
  },
  controlled: ['open', 'value'],
  sync: (o: SelectPrimitiveOptions): Partial<SelectStoreState> => ({
    ...syncPopupState(o, 'bottom_left'),
    ...syncSelectionState(toSelectionOptions(o)),
    ...(o.value !== undefined ? { value: o.value } : {}),
    ...(o.highlightedKey !== undefined ? { highlightedKey: o.highlightedKey } : {}),
    ...syncSelectFields(o),
  }),
  api: (context): SelectApi => {
    const popup = createPopup(context, {
      openOnArrowKeys: true,
      onReturnFocus: (targetId) => context.options().onReturnFocus?.(targetId),
    });
    const selection = createSelection<SelectionBehaviorOptions, SelectStoreState>({
      store: context.store,
      isControlled: (key) =>
        key === 'selectedKeys' ? context.isControlled('value') : context.isControlled(key),
      options: () => toSelectionOptions(context.options()),
    });
    const typeahead = createTypeahead({ timeoutMs: context.options().typeaheadTimeoutMs });
    const opts = () => context.options().options;
    const canEdit = () => !(context.store.get().disabled || context.store.get().readOnly);
    const match = (ev: KitKeyEvent, cur: string | null, nowMs?: number) =>
      typeahead.matchFromEvent(
        ev,
        opts().map((o) => ({ key: o.value, text: o.textValue ?? o.label, disabled: o.disabled })),
        cur,
        nowMs,
      );

    const openWith = (
      reason: PopupChangeReason,
      source: ChangeSource,
      invokerId: string | undefined,
      edge: 'first' | 'last',
    ): boolean => {
      if (!canEdit()) return false;
      typeahead.reset();
      if (!popup.openPopup(reason, source, invokerId)) return false;
      selection.setHighlightedKey(resolveOpenHighlight(opts(), selection.getPrimaryValue(), edge));
      return true;
    };

    const selectValue = (v: string, d?: ChangeDispatchOptions<SelectionChangeReason>): boolean => {
      if (!(canEdit() && isEnabledOption(opts(), v))) return false;
      const ok = selection.selectKey(v, d);
      if (ok) selection.setHighlightedKey(v);
      return ok;
    };

    const commitOption = (v: string, d?: ChangeDispatchOptions<SelectionChangeReason>): boolean => {
      if (!(canEdit() && isEnabledOption(opts(), v))) return false;
      if (selection.getPrimaryValue() !== v && !selection.selectKey(v, d)) return false;
      selection.setHighlightedKey(v);
      popup.closePopup('item-select', d?.source ?? 'pointer');
      return true;
    };

    const clear = (d?: ChangeDispatchOptions<SelectionChangeReason>, focusId?: string): boolean => {
      if (!canEdit()) return false;
      typeahead.reset();
      const source = d?.source ?? 'pointer';
      if (!selection.clearSelection({ reason: d?.reason ?? 'clear', source })) return false;
      selection.setHighlightedKey(null);
      if (popup.isOpen()) popup.closePopup('close-press', source);
      else if (focusId !== undefined) context.options().onReturnFocus?.(focusId);
      return true;
    };

    const handleTriggerPress = (invokerId: string, source: ChangeSource): boolean => {
      if (!canEdit()) return false;
      const reason: PopupChangeReason = source === 'keyboard' ? 'trigger-key' : 'trigger-press';
      if (popup.isOpen()) {
        typeahead.reset();
        return popup.closePopup(reason, source);
      }
      return openWith(reason, source, invokerId, 'first');
    };

    const handleTriggerKeyDown = (ev: KitKeyEvent, invokerId?: string, nowMs?: number): boolean => {
      const s = context.store.get();
      if (s.disabled) return false;
      if (popup.isOpen()) {
        if (ev.key === 'Escape') {
          typeahead.reset();
          return popup.handleTriggerKeyDown(ev, invokerId);
        }
        if (
          ev.key === 'ArrowDown' ||
          ev.key === 'ArrowUp' ||
          ev.key === 'Home' ||
          ev.key === 'End'
        ) {
          ev.stopPropagation();
          typeahead.reset();
          const next = stepEnabledOption(opts(), selection.getHighlightedKey(), ev.key);
          if (next !== null) selection.setHighlightedKey(next);
          return next !== null;
        }
        if (ev.key === 'Enter' || ev.key === 'Space') {
          ev.stopPropagation();
          typeahead.reset();
          if (s.readOnly) return false;
          const active = selection.getHighlightedKey();
          return active !== null && isEnabledOption(opts(), active)
            ? commitOption(active, { reason: 'item-key', source: 'keyboard' })
            : popup.closePopup('trigger-key', 'keyboard');
        }
        const hit = match(ev, selection.getHighlightedKey(), nowMs);
        if (hit === null) return false;
        ev.stopPropagation();
        selection.setHighlightedKey(hit);
        return true;
      }
      if (s.readOnly) return false;
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        typeahead.reset();
        if (!popup.handleTriggerKeyDown(ev, invokerId)) return false;
        selection.setHighlightedKey(
          resolveOpenHighlight(
            opts(),
            selection.getPrimaryValue(),
            ev.key === 'ArrowUp' ? 'last' : 'first',
          ),
        );
        return true;
      }
      if (ev.key === 'Enter' || ev.key === 'Space') {
        ev.stopPropagation();
        return openWith('trigger-key', 'keyboard', invokerId, 'first');
      }
      const hit = match(ev, selection.getPrimaryValue(), nowMs);
      if (hit === null) return false;
      ev.stopPropagation();
      return selectValue(hit, { reason: 'item-key', source: 'keyboard' });
    };

    return {
      isOpen: popup.isOpen,
      setOpen: popup.setOpen,
      open: popup.openPopup,
      close: popup.closePopup,
      toggle: popup.togglePopup,
      handleSurfaceKeyDown: (ev) => {
        typeahead.reset();
        return popup.handleSurfaceKeyDown(ev);
      },
      handleOutsidePress: popup.handleOutsidePress,
      getValue: selection.getPrimaryValue,
      getHighlightedKey: selection.getHighlightedKey,
      getAnchor: () => context.store.get().anchor,
      selectValue,
      commitOption,
      clear,
      setHighlightedKey: selection.setHighlightedKey,
      hasOption: (key) => opts().some((o) => o.value === key),
      hasCommittedGlyph: () => {
        const cur = findOption(opts(), selection.getPrimaryValue());
        return Boolean(cur?.glyphZone || cur?.glyphIcon || cur?.glyphText);
      },
      handleTriggerPress,
      handleTriggerKeyDown,
      resetTypeahead: () => typeahead.reset(),
    };
  },
  slots: (slot) => {
    const part = slot<BaseSlotProps, SelectPartState>;
    const flags = (s: SelectStoreState) => ({
      'data-state': s.open ? 'open' : 'closed',
      ...(s.disabled ? { 'data-disabled': '' } : {}),
      ...(s.readOnly ? { 'data-readonly': '' } : {}),
      ...(s.invalid ? { 'data-invalid': '' } : {}),
    });
    return {
      root: part({ state: projectPartState, attrs: flags }),
      controlRow: part({ state: projectPartState, attrs: flags }),
      trigger: part({
        role: 'combobox',
        focus: 'tab-stop',
        keys: SELECT_KEYS,
        state: projectPartState,
        attrs: (s, { id, api }) => ({
          id: `${id}-trigger`,
          'aria-haspopup': 'listbox',
          'aria-expanded': s.open ? 'true' : 'false',
          ...(s.open ? { 'aria-controls': `${id}-listbox` } : {}),
          ...(s.open && s.highlightedKey !== null && api.hasOption(s.highlightedKey)
            ? { 'aria-activedescendant': `${id}-listbox-option-${sanitizeKey(s.highlightedKey)}` }
            : {}),
          ...(s.ariaLabel ? { 'aria-label': s.ariaLabel } : {}),
          ...(s.ariaLabelledBy ? { 'aria-labelledby': s.ariaLabelledBy } : {}),
          ...(s.invalidMessage.length > 0 ? { 'aria-describedby': `${id}-status` } : {}),
          ...(s.disabled ? { 'aria-disabled': 'true' } : {}),
          ...(s.readOnly ? { 'aria-readonly': 'true' } : {}),
          ...(s.invalid ? { 'aria-invalid': 'true' } : {}),
          ...(s.required ? { 'aria-required': 'true', 'data-required': '' } : {}),
          ...(s.selectedKeys.length === 0 ? { 'data-placeholder': '' } : {}),
          ...flags(s),
        }),
        press: ({ api, id }, ev) => {
          api.handleTriggerPress(formatPartAddress(id, 'trigger', ''), ev?.source ?? 'pointer');
        },
        on: {
          keyDown: (ev, { api, id }) => {
            api.handleTriggerKeyDown(ev, formatPartAddress(id, 'trigger', ''));
          },
        },
      }),
      valueGlyph: part({
        role: 'presentation',
        present: (_s, { api }) => api.hasCommittedGlyph(),
        state: projectPartState,
      }),
      valueText: part({
        state: projectPartState,
        attrs: (s) => (s.selectedKeys.length === 0 ? { 'data-placeholder': '' } : {}),
      }),
      indicator: part({
        role: 'presentation',
        state: projectPartState,
        attrs: (s) => ({ 'data-state': s.open ? 'open' : 'closed' }),
      }),
      clearButton: part({
        role: 'button',
        focus: 'tab-stop',
        present: (s) => s.clearable && s.selectedKeys.length > 0 && !s.disabled && !s.readOnly,
        state: projectPartState,
        attrs: (s, { id }) => ({ id: `${id}-clear`, 'aria-label': s.clearAriaLabel }),
        press: ({ api, id }, ev) => {
          api.clear(
            { reason: 'clear', source: ev?.source ?? 'pointer' },
            formatPartAddress(id, 'trigger', ''),
          );
        },
      }),
      surface: part({
        present: (s) => s.open,
        keys: ['Escape'],
        state: projectPartState,
        attrs: (s, { id }) => ({
          id: `${id}-surface`,
          'data-state': 'open',
          'data-anchor': s.anchor,
        }),
        on: { keyDown: (ev, { api }) => api.handleSurfaceKeyDown(ev) },
      }),
      status: part({
        role: 'alert',
        present: (s) => s.invalidMessage.length > 0,
        state: projectPartState,
        attrs: (_s, { id }) => ({ id: `${id}-status` }),
      }),
    };
  },
  agent: { actions: ['open', 'close', 'toggle', 'selectValue', 'clear', 'setHighlightedKey'] },
});

type SelectPrimitiveInstance = ReturnType<typeof selectPrimitive.create>;

/** Creates an external imperative controller for a `select` instance. */
export const createSelectController = (): SelectController => createController<SelectApi>();

/** Renders a `select` component into a GPUI `NativeElement` using the active skin. */
export function renderSelect(
  context: KitRenderContext | undefined,
  options: SelectOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const density: KitDensity = options.density ?? env.density ?? 'regular';
  const {
    emptyLabel,
    emptyZone,
    focused,
    tooltip,
    density: _d,
    tone,
    instance: ext,
    ...primOpts
  } = options;
  const instance = mountPrimitive(
    selectPrimitive,
    {
      ...primOpts,
      onReturnFocus: (addr) => {
        restoreTriggerFocus(env.host, addr);
        getListboxBridge(instance).pendingFocusRestore = addr;
        primOpts.onReturnFocus?.(addr);
      },
    },
    env,
    ext,
  );

  const s = instance.getState();
  const bridge = getListboxBridge(instance);
  if (!s.open && bridge.pendingFocusRestore !== null) {
    restoreTriggerFocus(env.host, bridge.pendingFocusRestore);
    bridge.pendingFocusRestore = null;
  }
  const committed = findOption(options.options, s.selectedKeys[0] ?? null);
  const glyphNode =
    committed?.glyphZone ??
    (committed?.glyphIcon
      ? svg(committed.glyphIcon).size(env.tokens.density[density].glyph)
      : committed?.glyphText);
  const emit = (
    name: Parameters<typeof instance.part>[0],
    extra?: Omit<RenderPartOptions, 'instance' | 'part' | 'context'>,
  ) => renderPart({ instance, context, density, tone, part: instance.part(name), ...extra });

  const triggerEl = emit('trigger', {
    container: 'row',
    focused,
    tooltip,
    tabIndex: s.disabled ? -1 : undefined,
    notifyOnActivation: true,
    children: [
      emit('valueGlyph', { container: 'row', children: glyphNode ? [glyphNode] : [] }),
      emit('valueText', {
        variant: committed !== undefined ? 'value' : 'placeholder',
        children: [committed !== undefined ? committed.label : s.placeholder],
      }),
      emit('indicator', { container: 'row', children: [s.open ? '▴' : '▾'] }),
    ],
  });
  const controlRowEl = emit('controlRow', {
    container: 'row',
    children: [
      triggerEl,
      emit('clearButton', { container: 'row', notifyOnActivation: true, children: ['×'] }),
    ],
  });

  const surfaceEl = s.open
    ? renderOpenSurface(
        context,
        env.host,
        instance,
        s,
        options,
        density,
        tone,
        emptyLabel,
        emptyZone,
        emit,
      )
    : null;

  const anchoredEl = renderAnchoredPopup({
    motion: { owner: instance, env },
    id: `${instance.id}-popup`,
    trigger: controlRowEl ?? div().id(`${instance.id}-control-fallback`),
    open: s.open,
    surface: surfaceEl,
    anchor: s.anchor,
    dismissOnOutsidePress: s.dismissOnOutsidePress,
    onOutsidePress: () => instance.api.handleOutsidePress(),
  });

  return (
    emit('root', {
      container: 'column',
      children: [
        anchoredEl,
        emit('status', { children: s.invalidMessage ? [s.invalidMessage] : [] }),
      ],
    }) ?? div().id(options.id)
  );
}

function renderOpenSurface(
  context: KitRenderContext | undefined,
  host: ReturnType<typeof resolveRenderEnvironment>['host'],
  instance: SelectPrimitiveInstance,
  s: SelectStoreState,
  options: SelectOptions,
  density: KitDensity,
  tone: KitTone | undefined,
  emptyLabel: string | undefined,
  emptyZone: NativeElement | null | undefined,
  emit: (
    name: Parameters<SelectPrimitiveInstance['part']>[0],
    extra?: Omit<RenderPartOptions, 'instance' | 'part' | 'context'>,
  ) => NativeElement | null,
): NativeElement | null {
  const bridge = getListboxBridge(instance);
  const listboxId = `${instance.id}-listbox`;
  if (s.highlightedKey !== bridge.lastSyncedHighlight) {
    bridge.controller.call((lb) => lb.setHighlightedKey(s.highlightedKey));
    bridge.lastSyncedHighlight = s.highlightedKey;
  }
  const listboxEl = renderListbox(context, {
    id: listboxId,
    options: options.options,
    mode: 'single',
    deselectable: true,
    selectedKeys: s.selectedKeys,
    defaultHighlightedKey: s.highlightedKey,
    disabled: s.disabled,
    readOnly: s.readOnly,
    emptyLabel,
    emptyZone,
    density,
    tone,
    typeaheadTimeoutMs: s.typeaheadTimeoutMs,
    ariaLabel: s.listboxAriaLabel ?? s.ariaLabel ?? (s.ariaLabelledBy ? undefined : 'Options'),
    ariaLabelledBy: s.listboxAriaLabel || s.ariaLabel ? undefined : s.ariaLabelledBy,
    controller: bridge.controller,
    onSelectedKeysChange: (nextKeys, details) => {
      const chosen = nextKeys[0];
      if (chosen === undefined) {
        details.cancel();
        if (!(s.disabled || s.readOnly)) instance.api.close('item-select', details.source);
        return;
      }
      if (!instance.api.commitOption(chosen, { reason: details.reason, source: details.source })) {
        details.cancel();
      }
    },
  });
  const lbInst = host?.getInstance('listbox', listboxId);
  if (lbInst !== undefined && bridge.unsubListbox === null) {
    bridge.unsubListbox = lbInst.subscribe((lbState) => {
      const key = (lbState as { highlightedKey?: string | null }).highlightedKey ?? null;
      if (key !== bridge.lastSyncedHighlight) {
        bridge.lastSyncedHighlight = key;
        instance.api.setHighlightedKey(key);
      }
    });
  }
  return emit('surface', {
    container: 'column',
    variant: s.anchor,
    notifyOnActivation: true,
    children: [listboxEl],
  });
}

function toSelectedKeys(value: string | null | undefined): readonly string[] | undefined {
  return value === undefined ? undefined : value === null || value.length === 0 ? [] : [value];
}

function toSelectionOptions(o: SelectPrimitiveOptions): SelectionBehaviorOptions {
  return {
    mode: 'single',
    selectedKeys: toSelectedKeys(o.value),
    defaultSelectedKeys: toSelectedKeys(o.defaultValue),
    deselectable: o.clearable === true,
    disabled: o.disabled,
    readOnly: o.readOnly,
    onSelectedKeysChange: (keys, details) => o.onValueChange?.(keys[0] ?? null, details),
  };
}

function syncSelectFields(o: SelectPrimitiveOptions) {
  const invalidMessage = o.invalidMessage?.trim() ?? '';
  return {
    placeholder: o.placeholder ?? 'Select an option',
    clearable: o.clearable === true,
    clearAriaLabel: o.clearAriaLabel?.trim() || 'Clear selection',
    invalid: o.invalid === true || invalidMessage.length > 0,
    invalidMessage,
    required: o.required === true,
    ariaLabel: o.ariaLabel?.trim() || undefined,
    ariaLabelledBy: o.ariaLabelledBy?.trim() || undefined,
    listboxAriaLabel: o.listboxAriaLabel?.trim() || undefined,
    typeaheadTimeoutMs: o.typeaheadTimeoutMs,
  };
}

function projectPartState(s: SelectStoreState): SelectPartState {
  return {
    open: s.open,
    hasValue: s.selectedKeys.length > 0,
    disabled: s.disabled,
    readOnly: s.readOnly,
    invalid: s.invalid,
  };
}

function findOption(
  options: readonly ListboxOption[],
  value: string | null,
): ListboxOption | undefined {
  return value === null ? undefined : options.find((opt) => opt.value === value);
}

function isEnabledOption(options: readonly ListboxOption[], value: string): boolean {
  const match = options.find((opt) => opt.value === value);
  return match !== undefined && match.disabled !== true;
}

function resolveOpenHighlight(
  options: readonly ListboxOption[],
  committed: string | null,
  edge: 'first' | 'last',
): string | null {
  if (committed !== null && isEnabledOption(options, committed)) return committed;
  const enabled = options.filter((opt) => opt.disabled !== true);
  return (edge === 'last' ? enabled[enabled.length - 1] : enabled[0])?.value ?? null;
}

function stepEnabledOption(
  options: readonly ListboxOption[],
  currentKey: string | null,
  key: 'ArrowDown' | 'ArrowUp' | 'Home' | 'End',
): string | null {
  const enabled = options.filter((opt) => opt.disabled !== true);
  if (enabled.length === 0) return null;
  if (key === 'Home') return enabled[0]?.value ?? null;
  if (key === 'End') return enabled[enabled.length - 1]?.value ?? null;
  const idx = currentKey !== null ? enabled.findIndex((opt) => opt.value === currentKey) : -1;
  const next =
    key === 'ArrowDown'
      ? idx < 0
        ? 0
        : (idx + 1) % enabled.length
      : idx < 0
        ? enabled.length - 1
        : (idx - 1 + enabled.length) % enabled.length;
  return enabled[next]?.value ?? null;
}

function getListboxBridge(instance: SelectPrimitiveInstance): ListboxBridge {
  let bridge = listboxBridges.get(instance);
  if (bridge === undefined) {
    bridge = {
      controller: createListboxController(),
      lastSyncedHighlight: instance.getState().highlightedKey,
      pendingFocusRestore: null,
      unsubListbox: null,
    };
    listboxBridges.set(instance, bridge);
  }
  return bridge;
}

function sanitizeKey(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, '_');
}
