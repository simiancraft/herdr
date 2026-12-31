/**
 * Host GPUI text-entry adapter bridge (`renderHostedInputEditor`, `renderHostedTextareaEditor`).
 *
 * Enforces GPUI's live-host rule (`InputState.new` and `TextareaState.new` are NEVER
 * called during `render`):
 * - Uses an explicit pre-allocated `InputState` / `TextareaState` from `View.init()` when
 *   supplied, or looks up an already-retained handle from `KitHost` (`getInputState` /
 *   `getTextareaState`).
 * - Before activation (or when disabled / rendered without a live handle), renders a
 *   token-styled text preview showing placeholder ink, masked bullets, active selection
 *   highlight, and a visible caret bar when focused.
 * - On pointer activation (`on_mouse_down`, an event context where GPUI permits `.new()`),
 *   lazily allocates and retains the native state on `KitHost`, wires `change`, `submit`,
 *   `focus`, and `blur` listeners once via WeakMap guards, focuses the native editor, and
 *   triggers `cx.notify()` so subsequent frames mount `Input.new(state)` / `Textarea.new(state)`.
 */

import {
  h_flex,
  Input,
  type InputEvent,
  type InputState,
  Textarea,
  type TextareaState,
} from 'gpui-base';
import { type Color, type Context, div, type NativeElement } from 'gpui-kit';
import type { KitTokens } from '../skins/tokens.ts';
import type { KitHost } from './host.ts';
import { recordElementTabStops } from './tab-order.ts';

interface HostedEditorCallbacks {
  readonly onValueChange: (next: string) => void;
  readonly onSubmit?: ((modifiers: { readonly shift: boolean }) => void) | undefined;
  readonly onFocusChange?: ((focused: boolean) => void) | undefined;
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
  readonly selectionRange?: readonly [number, number] | undefined;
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
  readonly selectionRange?: readonly [number, number] | undefined;
}

interface WiredBinding {
  syncing: boolean;
  readOnly: boolean;
  committedValue: string;
  onValueChange: (next: string) => void;
  onSubmit: ((modifiers: { readonly shift: boolean }) => void) | undefined;
  onFocusChange: ((focused: boolean) => void) | undefined;
}

const WIRED_INPUT_STATES = new WeakMap<object, WiredBinding>();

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
        syncInputState(state, options);
        host.focusEditorPart(address);
        state.focus();
        options.onFocusChange?.(true);
      },
      onBlur: () => {
        const current = options.inputState ?? host.getInputState(address);
        current?.blur();
        options.onFocusChange?.(false);
      },
    });
  }

  if (activeState !== undefined && !disabled) {
    syncInputState(activeState, options);
    const liveEl = h_flex()
      .id(options.id)
      .flex_1()
      .min_w(tokens.space.s0)
      .items_center()
      .on_mouse_down('left', (_ev, cx) => {
        cx.stop_propagation();
      })
      .child(Input.new(activeState).flex_1().min_w(tokens.space.s0));
    recordElementTabStops(liveEl, address);
    return liveEl;
  }

  const display = renderPreviewLine(options, false);
  if (!disabled && host !== undefined) {
    display.on_mouse_down('left', (_ev, cx) => {
      cx.stop_propagation();
      const created = host.ensureInputState(address, {
        placeholder,
        value: options.value,
      });
      syncInputState(created, options);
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
        syncTextareaState(state, options);
        host.focusEditorPart(address);
        state.focus();
        options.onFocusChange?.(true);
      },
      onBlur: () => {
        const current = options.textareaState ?? host.getTextareaState(address);
        current?.blur();
        options.onFocusChange?.(false);
      },
    });
  }

  if (activeState !== undefined && !disabled) {
    syncTextareaState(activeState, options);
    const liveEl = div()
      .id(options.id)
      .w_full()
      .min_w(tokens.space.s0)
      .on_mouse_down('left', (_ev, cx) => {
        cx.stop_propagation();
      })
      .child(Textarea.new(activeState).w_full());
    recordElementTabStops(liveEl, address);
    return liveEl;
  }

  const display = renderPreviewLine(options, options.softWrap !== false);
  if (!disabled && host !== undefined) {
    display.on_mouse_down('left', (_ev, cx) => {
      cx.stop_propagation();
      const created = host.ensureTextareaState(address, {
        placeholder,
        value: options.value,
        rows: options.rows,
      });
      syncTextareaState(created, options);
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

function ensureWiredState(
  state: InputState | TextareaState,
  host: KitHost | undefined,
  address: string,
  options: HostedEditorCallbacks & {
    readonly value: string;
    readonly readOnly?: boolean | undefined;
  },
): WiredBinding {
  const existing = WIRED_INPUT_STATES.get(state);
  if (existing !== undefined) {
    existing.readOnly = options.readOnly === true;
    existing.committedValue = options.value;
    existing.onValueChange = options.onValueChange;
    existing.onSubmit = options.onSubmit;
    existing.onFocusChange = options.onFocusChange;
    return existing;
  }

  const binding: WiredBinding = {
    syncing: false,
    readOnly: options.readOnly === true,
    committedValue: options.value,
    onValueChange: options.onValueChange,
    onSubmit: options.onSubmit,
    onFocusChange: options.onFocusChange,
  };
  WIRED_INPUT_STATES.set(state, binding);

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
    binding.committedValue = next;
    host?.recordInteraction(address, 'keyboard');
    binding.onValueChange(next);
    cx.notify();
  });

  state.on('submit', (ev: InputEvent, cx: Context) => {
    host?.recordInteraction(address, 'keyboard');
    binding.onSubmit?.({ shift: ev.shift === true });
    cx.notify();
  });

  state.on('focus', (_ev: InputEvent, cx: Context) => {
    host?.focusEditorPart(address);
    binding.onFocusChange?.(true);
    cx.notify();
  });

  state.on('blur', (_ev: InputEvent, cx: Context) => {
    host?.blurPart(address);
    binding.onFocusChange?.(false);
    cx.notify();
  });

  return binding;
}

function syncInputState(state: InputState, options: HostedInputEditorOptions): void {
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
  if (options.selectionRange !== undefined) {
    const [start, end] = clampSelection(options.value.length, options.selectionRange);
    state.set_selected_range({ start, end });
  }
}

function syncTextareaState(state: TextareaState, options: HostedTextareaEditorOptions): void {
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
  if (options.selectionRange !== undefined) {
    const [start, end] = clampSelection(options.value.length, options.selectionRange);
    state.set_selected_range({ start, end });
  }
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

function clampSelection(
  length: number,
  range: readonly [number, number],
): readonly [number, number] {
  const a = Math.max(0, Math.min(length, Math.trunc(range[0])));
  const b = Math.max(0, Math.min(length, Math.trunc(range[1])));
  return a <= b ? [a, b] : [b, a];
}
