/** The text of a field as drawn before its native editor opens: value, placeholder, selection, and caret. */

import { h_flex, v_flex } from 'gpui-base';
import { type Color, div, type NativeElement } from 'gpui-kit';
import type { KitTokens } from '../skins/tokens.ts';

export interface HostedEditorVisuals {
  readonly tokens: KitTokens;
  readonly textColor?: Color | undefined;
  readonly placeholderColor?: Color | undefined;
  readonly selectionBg?: Color | undefined;
  readonly caretColor?: Color | undefined;
}

export function renderPreviewLine(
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

export function clampSelection(
  length: number,
  range: readonly [number, number],
): readonly [number, number] {
  const a = Math.max(0, Math.min(length, Math.trunc(range[0])));
  const b = Math.max(0, Math.min(length, Math.trunc(range[1])));
  return a <= b ? [a, b] : [b, a];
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
