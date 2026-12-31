/**
 * Host GPUI text-entry adapter bridge (`renderHostedInputEditor`, `renderHostedTextareaEditor`).
 *
 * Enforces GPUI's live-host render rules:
 * - `InputState.new`, `TextareaState.new`, `set_selected_range`, `replace`,
 *   `replace_with_token`, and `replace_range_with_token` are NEVER called during `render`.
 * - While a native editor is active and focused, it owns the caret and selection; the kit
 *   reads `state.selected_range()` on native `change`, `focus`, `blur`, and `submit` events.
 * - Explicit kit selection requests (such as `selectAll`, `setSelection`, `defaultSelection`,
 *   or a combobox/autocomplete completion) carry a monotonic request id and are applied once
 *   from an event handler or task, never repeated by subsequent renders.
 */

import {
  h_flex,
  Input,
  type InputEvent,
  type InputState,
  Textarea,
  type TextareaState,
  v_flex,
} from 'gpui-base';
import { type Color, type Context, div, type NativeElement } from 'gpui-kit';
import type { KitTokens } from '../skins/tokens.ts';
import type { KitHost } from './host.ts';
import { hasHostFocusActivity, markHostFocusActivity } from './render-part.ts';
import { recordElementTabStops } from './tab-order.ts';

interface HostedSelectionRequest {
  readonly id: number;
  readonly range: readonly [number, number];
}

interface HostedSelectionSource {
  readonly subscribe: (listener: () => void) => () => void;
  readonly read: () => {
    readonly value: string;
    readonly request: HostedSelectionRequest | null;
  };
}

interface HostedEditorCallbacks {
  readonly onValueChange: (next: string) => void;
  readonly onSelectionChange?: ((range: readonly [number, number]) => void) | undefined;
  readonly onSubmit?: ((modifiers: { readonly shift: boolean }) => void) | undefined;
  readonly onFocusChange?: ((focused: boolean) => void) | undefined;
  readonly onPointerDown?: (() => void) | undefined;
}

interface HostedEditorVisuals {
  readonly tokens: KitTokens;
  readonly textColor?: Color | undefined;
  readonly placeholderColor?: Color | undefined;
  readonly selectionBg?: Color | undefined;
  readonly caretColor?: Color | undefined;
}

export interface HostedInputEditorOptions extends HostedEditorCallbacks, HostedEditorVisuals {
  readonly id: string;
  readonly address: string;
  readonly host: KitHost | undefined;
  readonly inputState?: InputState | undefined;
  readonly value: string;
  readonly placeholder?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly masked?: boolean | undefined;
  readonly loading?: boolean | undefined;
  readonly step?: number | null | undefined;
  readonly min?: number | null | undefined;
  readonly max?: number | null | undefined;
  /** Visual selection range for the pre-activation preview line only. */
  readonly selectionRange?: readonly [number, number] | undefined;
  /** One-shot kit selection request applied only in event handlers or tasks. */
  readonly selectionRequest?: HostedSelectionRequest | undefined;
  /** Reactive store bridge so imperative event-handler selection requests apply immediately. */
  readonly selectionSource?: HostedSelectionSource | undefined;
}

export interface HostedTextareaEditorOptions extends HostedEditorCallbacks, HostedEditorVisuals {
  readonly id: string;
  readonly address: string;
  readonly host: KitHost | undefined;
  readonly textareaState?: TextareaState | undefined;
  readonly value: string;
  readonly placeholder?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly focused?: boolean | undefined;
  readonly rows?: number | undefined;
  readonly autoGrow?: readonly [number, number] | undefined;
  readonly softWrap?: boolean | undefined;
  /** Visual selection range for the pre-activation preview line only. */
  readonly selectionRange?: readonly [number, number] | undefined;
  /** One-shot kit selection request applied only in event handlers or tasks. */
  readonly selectionRequest?: HostedSelectionRequest | undefined;
  /** Reactive store bridge so imperative event-handler selection requests apply immediately. */
  readonly selectionSource?: HostedSelectionSource | undefined;
}

interface WiredBinding {
  syncing: boolean;
  readOnly: boolean;
  committedValue: string;
  appliedSelectionRequestId: number;
  pendingSelectionRequest: HostedSelectionRequest | null;
  selectionSourceSub: ((listener: () => void) => () => void) | null;
  unsubscribeSelectionSource: (() => void) | null;
  selectionSourceRead: HostedSelectionSource['read'] | undefined;
  onValueChange: (next: string) => void;
  onSelectionChange: ((range: readonly [number, number]) => void) | undefined;
  onSubmit: ((modifiers: { readonly shift: boolean }) => void) | undefined;
  onFocusChange: ((focused: boolean) => void) | undefined;
}

const WIRED_INPUT_STATES = new WeakMap<object, WiredBinding>();
const ACTIVE_HOST_TEXT_BINDING = new WeakMap<
  KitHost,
  { readonly address: string; readonly binding: WiredBinding }
>();

/**
 * Resolves whether a hosted text editor's visual container should show focus.
 * Once any control on `host` receives focus, only the currently focused editor
 * keeps the focus outline; static showcase `focused: true` props yield immediately.
 */
export function isHostedEditorFocused(
  host: KitHost | undefined,
  address: string,
  disabled: boolean,
  stateFocused: boolean,
  showcaseFocused: boolean | undefined,
): boolean {
  if (disabled) return false;
  if (host !== undefined && hasHostFocusActivity(host)) {
    return host.isPartFocused(address);
  }
  return showcaseFocused === true || stateFocused;
}

/**
 * Builds a `HostedSelectionSource` that observes a `TextEntryStateSlice` store so
 * imperative selection requests (`selectAll`, `setSelection`, completions) apply
 * immediately inside the originating event handler or task.
 */
export function createHostedSelectionSource<
  State extends {
    readonly selectionStart: number;
    readonly selectionEnd: number;
    readonly selectionRequestId: number;
  },
>(
  instance: {
    readonly subscribe: (listener: () => void) => () => void;
    readonly getState: () => State;
  },
  readValue: (state: State) => string,
): HostedSelectionSource {
  return {
    subscribe: instance.subscribe,
    read: () => {
      const cur = instance.getState();
      return {
        value: readValue(cur),
        request:
          cur.selectionRequestId > 0
            ? { id: cur.selectionRequestId, range: [cur.selectionStart, cur.selectionEnd] }
            : null,
      };
    },
  };
}

/**
 * Renders a single-line hosted editor (`Input.new(state)`) or a pre-activation
 * token-styled value/placeholder/selection/caret display that upgrades on click.
 */
export function renderHostedInputEditor(options: HostedInputEditorOptions): NativeElement {
  const { tokens, host, address } = options;
  const disabled = options.disabled === true;
  const readOnly = options.readOnly === true;
  const placeholder = options.placeholder ?? '';
  const activeState = options.inputState ?? host?.getInputState(address);

  if (!disabled && host !== undefined) {
    host.registerTabStop({
      address,
      isTextEditor: true,
      onFocus: () => {
        const state =
          options.inputState ??
          host.ensureInputState(address, {
            placeholder,
            value: options.value,
          });
        const binding = syncInputStateInEvent(state, options);
        claimHostTextFocus(host, address, binding);
        host.focusEditorPart(address);
        state.focus();
        options.onFocusChange?.(true);
      },
      onBlur: () => {
        const current = options.inputState ?? host.getInputState(address);
        releaseHostTextFocus(host, address);
        current?.blur();
        options.onFocusChange?.(false);
      },
    });
  }

  if (activeState !== undefined && !disabled) {
    const binding = syncInputStateForRender(activeState, options);
    const liveEl = h_flex()
      .id(options.id)
      .flex_1()
      .min_w(tokens.space.s0)
      .items_center()
      .on_mouse_down('left', (_ev, cx) => {
        cx.stop_propagation();
        options.onPointerDown?.();
        if (host !== undefined) {
          claimHostTextFocus(host, address, binding);
          host.focusEditorPart(address);
          host.recordInteraction(address, 'pointer');
        }
        options.onFocusChange?.(true);
        cx.notify();
      })
      .child(Input.new(activeState).flex_1().min_w(tokens.space.s0));
    recordElementTabStops(liveEl, address);
    return liveEl;
  }

  const display = renderPreviewLine(options, false);
  if (!disabled && host !== undefined) {
    display.on_mouse_down('left', (_ev, cx) => {
      cx.stop_propagation();
      options.onPointerDown?.();
      const created = host.ensureInputState(address, {
        placeholder,
        value: options.value,
      });
      const binding = syncInputStateInEvent(created, options);
      claimHostTextFocus(host, address, binding);
      host.focusEditorPart(address);
      host.recordInteraction(address, 'pointer');
      created.focus();
      options.onFocusChange?.(true);
      cx.notify();
    });
  }
  if (readOnly && !disabled) {
    display.cursor_default();
  }
  recordElementTabStops(display, disabled ? null : address);
  return display;
}

/**
 * Renders a multiline hosted editor (`Textarea.new(state)`) or a pre-activation
 * wrapping value/placeholder/selection/caret display that upgrades on click.
 */
export function renderHostedTextareaEditor(options: HostedTextareaEditorOptions): NativeElement {
  const { tokens, host, address } = options;
  const disabled = options.disabled === true;
  const readOnly = options.readOnly === true;
  const placeholder = options.placeholder ?? '';
  const activeState = options.textareaState ?? host?.getTextareaState(address);

  if (!disabled && host !== undefined) {
    host.registerTabStop({
      address,
      isTextEditor: true,
      onFocus: () => {
        const state =
          options.textareaState ??
          host.ensureTextareaState(address, {
            placeholder,
            value: options.value,
            rows: options.rows,
          });
        const binding = syncTextareaStateInEvent(state, options);
        claimHostTextFocus(host, address, binding);
        host.focusEditorPart(address);
        state.focus();
        options.onFocusChange?.(true);
      },
      onBlur: () => {
        const current = options.textareaState ?? host.getTextareaState(address);
        releaseHostTextFocus(host, address);
        current?.blur();
        options.onFocusChange?.(false);
      },
    });
  }

  if (activeState !== undefined && !disabled) {
    const binding = syncTextareaStateForRender(activeState, options);
    const liveEl = div()
      .id(options.id)
      .w_full()
      .min_w(tokens.space.s0)
      .on_mouse_down('left', (_ev, cx) => {
        cx.stop_propagation();
        options.onPointerDown?.();
        if (host !== undefined) {
          claimHostTextFocus(host, address, binding);
          host.focusEditorPart(address);
          host.recordInteraction(address, 'pointer');
        }
        options.onFocusChange?.(true);
        cx.notify();
      })
      .child(Textarea.new(activeState).w_full());
    recordElementTabStops(liveEl, address);
    return liveEl;
  }

  const display = renderPreviewLine(options, options.softWrap !== false);
  if (!disabled && host !== undefined) {
    display.on_mouse_down('left', (_ev, cx) => {
      cx.stop_propagation();
      options.onPointerDown?.();
      const created = host.ensureTextareaState(address, {
        placeholder,
        value: options.value,
        rows: options.rows,
      });
      const binding = syncTextareaStateInEvent(created, options);
      claimHostTextFocus(host, address, binding);
      host.focusEditorPart(address);
      host.recordInteraction(address, 'pointer');
      created.focus();
      options.onFocusChange?.(true);
      cx.notify();
    });
  }
  if (readOnly && !disabled) {
    display.cursor_default();
  }
  recordElementTabStops(display, disabled ? null : address);
  return display;
}

function claimHostTextFocus(
  host: KitHost | undefined,
  address: string,
  binding: WiredBinding,
): void {
  if (host === undefined) return;
  markHostFocusActivity(host);
  const prev = ACTIVE_HOST_TEXT_BINDING.get(host);
  if (prev !== undefined && prev.address !== address) {
    prev.binding.onFocusChange?.(false);
  }
  ACTIVE_HOST_TEXT_BINDING.set(host, { address, binding });
}

function releaseHostTextFocus(host: KitHost | undefined, address: string): void {
  if (host === undefined) return;
  if (ACTIVE_HOST_TEXT_BINDING.get(host)?.address === address) {
    ACTIVE_HOST_TEXT_BINDING.delete(host);
  }
}

function ensureWiredState(
  state: InputState | TextareaState,
  host: KitHost | undefined,
  address: string,
  options: HostedEditorCallbacks & {
    readonly value: string;
    readonly readOnly?: boolean | undefined;
    readonly selectionRequest?: HostedSelectionRequest | undefined;
    readonly selectionSource?: HostedSelectionSource | undefined;
  },
): WiredBinding {
  const existing = WIRED_INPUT_STATES.get(state);
  if (existing !== undefined) {
    existing.readOnly = options.readOnly === true;
    existing.committedValue = options.value;
    existing.pendingSelectionRequest = options.selectionRequest ?? null;
    existing.onValueChange = options.onValueChange;
    existing.onSelectionChange = options.onSelectionChange;
    existing.onSubmit = options.onSubmit;
    existing.onFocusChange = options.onFocusChange;
    wireSelectionSource(state, existing, options.selectionSource);
    return existing;
  }

  const binding: WiredBinding = {
    syncing: false,
    readOnly: options.readOnly === true,
    committedValue: options.value,
    appliedSelectionRequestId: 0,
    pendingSelectionRequest: options.selectionRequest ?? null,
    selectionSourceSub: null,
    unsubscribeSelectionSource: null,
    selectionSourceRead: undefined,
    onValueChange: options.onValueChange,
    onSelectionChange: options.onSelectionChange,
    onSubmit: options.onSubmit,
    onFocusChange: options.onFocusChange,
  };
  WIRED_INPUT_STATES.set(state, binding);
  wireSelectionSource(state, binding, options.selectionSource);

  state.on('change', (_ev: InputEvent, cx: Context) => {
    if (binding.syncing) return;
    if (binding.readOnly) {
      binding.syncing = true;
      try {
        state.set_value(binding.committedValue);
      } finally {
        binding.syncing = false;
      }
      cx.notify();
      return;
    }
    const next = state.value();
    const sel = state.selected_range();
    binding.committedValue = next;
    host?.recordInteraction(address, 'keyboard');
    binding.onValueChange(next);
    binding.onSelectionChange?.([sel.start, sel.end]);
    cx.notify();
  });

  state.on('submit', (ev: InputEvent, cx: Context) => {
    const sel = state.selected_range();
    binding.onSelectionChange?.([sel.start, sel.end]);
    host?.recordInteraction(address, 'keyboard');
    binding.onSubmit?.({ shift: ev.shift === true });
    cx.notify();
  });

  state.on('focus', (_ev: InputEvent, cx: Context) => {
    claimHostTextFocus(host, address, binding);
    host?.focusEditorPart(address);
    applyPendingSelectionInEvent(state, binding, binding.pendingSelectionRequest);
    const sel = state.selected_range();
    binding.onSelectionChange?.([sel.start, sel.end]);
    binding.onFocusChange?.(true);
    cx.notify();
  });

  state.on('blur', (_ev: InputEvent, cx: Context) => {
    const sel = state.selected_range();
    binding.onSelectionChange?.([sel.start, sel.end]);
    releaseHostTextFocus(host, address);
    host?.blurPart(address);
    binding.onFocusChange?.(false);
    cx.notify();
  });

  return binding;
}

function wireSelectionSource(
  state: InputState | TextareaState,
  binding: WiredBinding,
  source: HostedSelectionSource | undefined,
): void {
  binding.selectionSourceRead = source?.read;
  const nextSub = source?.subscribe ?? null;
  if (binding.selectionSourceSub === nextSub) return;
  binding.unsubscribeSelectionSource?.();
  binding.unsubscribeSelectionSource = null;
  binding.selectionSourceSub = nextSub;
  if (nextSub === null) return;
  binding.unsubscribeSelectionSource = nextSub(() => {
    const snap = binding.selectionSourceRead?.();
    if (snap === undefined || snap.request === null) return;
    if (snap.request.id <= binding.appliedSelectionRequestId) return;
    if (state.value() !== snap.value) {
      binding.syncing = true;
      try {
        state.set_value(snap.value);
      } finally {
        binding.syncing = false;
      }
    }
    applyPendingSelectionInEvent(state, binding, snap.request);
  });
}

function applyPendingSelectionInEvent(
  state: InputState | TextareaState,
  binding: WiredBinding,
  request: HostedSelectionRequest | null,
): void {
  if (request === null || request.id <= binding.appliedSelectionRequestId) return;
  const [start, end] = clampSelection(state.value().length, request.range);
  state.set_selected_range({ start, end });
  binding.appliedSelectionRequestId = request.id;
}

function syncInputStateForRender(
  state: InputState,
  options: HostedInputEditorOptions,
): WiredBinding {
  const binding = ensureWiredState(state, options.host, options.address, options);
  if (state.value() !== options.value) {
    binding.syncing = true;
    try {
      state.set_value(options.value);
    } finally {
      binding.syncing = false;
    }
  }
  state.set_masked(options.masked === true);
  state.set_loading(options.loading === true);
  if (options.step !== undefined) {
    state.set_step(options.step);
  }
  if (options.min !== undefined) {
    state.set_min(options.min);
  }
  if (options.max !== undefined) {
    state.set_max(options.max);
  }
  return binding;
}

function syncInputStateInEvent(state: InputState, options: HostedInputEditorOptions): WiredBinding {
  const binding = syncInputStateForRender(state, options);
  applyPendingSelectionInEvent(state, binding, options.selectionRequest ?? null);
  const sel = state.selected_range();
  options.onSelectionChange?.([sel.start, sel.end]);
  return binding;
}

function syncTextareaStateForRender(
  state: TextareaState,
  options: HostedTextareaEditorOptions,
): WiredBinding {
  const binding = ensureWiredState(state, options.host, options.address, options);
  if (state.value() !== options.value) {
    binding.syncing = true;
    try {
      state.set_value(options.value);
    } finally {
      binding.syncing = false;
    }
  }
  if (options.autoGrow !== undefined) {
    state.set_auto_grow(options.autoGrow[0], options.autoGrow[1]);
  } else if (options.rows !== undefined) {
    state.set_rows(options.rows);
  }
  state.set_soft_wrap(options.softWrap !== false);
  return binding;
}

function syncTextareaStateInEvent(
  state: TextareaState,
  options: HostedTextareaEditorOptions,
): WiredBinding {
  const binding = syncTextareaStateForRender(state, options);
  applyPendingSelectionInEvent(state, binding, options.selectionRequest ?? null);
  const sel = state.selected_range();
  options.onSelectionChange?.([sel.start, sel.end]);
  return binding;
}

function renderPreviewLine(
  options: HostedEditorVisuals & {
    readonly id: string;
    readonly value: string;
    readonly placeholder?: string | undefined;
    readonly disabled?: boolean | undefined;
    readonly readOnly?: boolean | undefined;
    readonly focused?: boolean | undefined;
    readonly masked?: boolean | undefined;
    readonly selectionRange?: readonly [number, number] | undefined;
  },
  multilineWrap: boolean,
): NativeElement {
  const { tokens } = options;
  const disabled = options.disabled === true;
  const readOnly = options.readOnly === true;
  const focused = options.focused === true && !disabled;
  const textColor =
    options.textColor ?? (disabled ? tokens.colors.disabled : tokens.colors.foreground);
  const placeholderColor =
    options.placeholderColor ?? (disabled ? tokens.colors.disabled : tokens.colors.dim);
  const selectionBg = options.selectionBg ?? tokens.colors.selected;
  const caretColor = options.caretColor ?? tokens.colors.accent;
  const shownValue = options.masked === true ? '•'.repeat(options.value.length) : options.value;
  const placeholder = options.placeholder ?? '';

  const caretNode = () =>
    div()
      .id(`${options.id}-caret`)
      .w(tokens.stroke.strong)
      .h(tokens.fontSize.md)
      .bg(caretColor)
      .flex_shrink(tokens.space.s0);

  if (shownValue.length === 0) {
    const row = h_flex()
      .id(options.id)
      .flex_1()
      .min_w(tokens.space.s0)
      .items_center()
      .gap(tokens.space.s1);
    if (focused && !readOnly) {
      row.child(caretNode());
    }
    if (placeholder.length > 0) {
      const ph = div().text_color(placeholderColor).child(placeholder);
      row.child(multilineWrap ? ph.whitespace_normal() : ph.truncate());
    }
    return row;
  }

  const [selStart, selEnd] =
    options.selectionRange !== undefined
      ? clampSelection(shownValue.length, options.selectionRange)
      : [shownValue.length, shownValue.length];

  if (multilineWrap && shownValue.includes('\n')) {
    return renderMultilinePreview({
      id: options.id,
      tokens,
      shownValue,
      selStart,
      selEnd,
      focused: focused && !readOnly,
      textColor,
      selectionBg,
      caretNode,
    });
  }

  if (selEnd > selStart) {
    const before = shownValue.slice(0, selStart);
    const mid = shownValue.slice(selStart, selEnd);
    const after = shownValue.slice(selEnd);
    const row = h_flex().id(options.id).flex_1().min_w(tokens.space.s0).items_center();
    if (multilineWrap) {
      row.flex_wrap();
    }
    if (before.length > 0) {
      row.child(div().text_color(textColor).child(before));
    }
    row.child(
      div()
        .id(`${options.id}-selection`)
        .bg(selectionBg)
        .text_color(tokens.colors.foreground)
        .px(tokens.space.s1)
        .child(mid),
    );
    if (after.length > 0) {
      row.child(div().text_color(textColor).child(after));
    }
    return row;
  }

  if (focused && !readOnly) {
    const before = shownValue.slice(0, selStart);
    const after = shownValue.slice(selStart);
    const row = h_flex().id(options.id).flex_1().min_w(tokens.space.s0).items_center();
    if (before.length > 0) {
      const beforeEl = div().text_color(textColor).child(before);
      row.child(multilineWrap ? beforeEl.whitespace_normal() : beforeEl.truncate());
    }
    row.child(caretNode());
    if (after.length > 0) {
      const afterEl = div().text_color(textColor).child(after);
      row.child(multilineWrap ? afterEl.whitespace_normal() : afterEl.truncate());
    }
    return row;
  }

  const plain = div().id(options.id).flex_1().min_w(tokens.space.s0).text_color(textColor);
  if (multilineWrap) {
    plain.whitespace_normal();
  } else {
    plain.truncate();
  }
  return plain.child(shownValue);
}

function renderMultilinePreview(params: {
  readonly id: string;
  readonly tokens: KitTokens;
  readonly shownValue: string;
  readonly selStart: number;
  readonly selEnd: number;
  readonly focused: boolean;
  readonly textColor: Color;
  readonly selectionBg: Color;
  readonly caretNode: () => NativeElement;
}): NativeElement {
  const { id, tokens, shownValue, selStart, selEnd, focused, textColor, selectionBg, caretNode } =
    params;
  const lines = shownValue.split('\n');
  const col = v_flex().id(id).w_full().min_w(tokens.space.s0);
  let offset = 0;
  let selectionIdUsed = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const lineStart = offset;
    const lineEnd = lineStart + line.length;
    offset = lineEnd + 1;

    if (selEnd > selStart && selStart < lineEnd && selEnd > lineStart) {
      const localStart = Math.max(0, selStart - lineStart);
      const localEnd = Math.min(line.length, selEnd - lineStart);
      const before = line.slice(0, localStart);
      const mid = line.slice(localStart, localEnd);
      const after = line.slice(localEnd);
      const row = h_flex().w_full().min_w(tokens.space.s0).items_center().flex_wrap();
      if (before.length > 0) row.child(div().text_color(textColor).child(before));
      const selEl = div()
        .bg(selectionBg)
        .text_color(tokens.colors.foreground)
        .px(tokens.space.s1)
        .child(mid);
      if (!selectionIdUsed) {
        selEl.id(`${id}-selection`);
        selectionIdUsed = true;
      }
      row.child(selEl);
      if (after.length > 0) row.child(div().text_color(textColor).child(after));
      col.child(row);
      continue;
    }

    if (focused && selEnd === selStart && selStart >= lineStart && selStart <= lineEnd) {
      const localCaret = selStart - lineStart;
      const before = line.slice(0, localCaret);
      const after = line.slice(localCaret);
      const row = h_flex().w_full().min_w(tokens.space.s0).items_center().flex_wrap();
      if (before.length > 0) {
        row.child(div().text_color(textColor).whitespace_normal().child(before));
      }
      row.child(caretNode());
      if (after.length > 0) {
        row.child(div().text_color(textColor).whitespace_normal().child(after));
      }
      col.child(row);
      continue;
    }

    col.child(
      div()
        .w_full()
        .min_w(tokens.space.s0)
        .text_color(textColor)
        .whitespace_normal()
        .child(line.length > 0 ? line : ' '),
    );
  }
  return col;
}

function clampSelection(
  length: number,
  range: readonly [number, number],
): readonly [number, number] {
  const a = Math.max(0, Math.min(length, Math.trunc(range[0])));
  const b = Math.max(0, Math.min(length, Math.trunc(range[1])));
  return a <= b ? [a, b] : [b, a];
}
