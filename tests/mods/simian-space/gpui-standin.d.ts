/**
 * Minimal ambient declarations for `gpui-kit` and `gpui-base` under `tsconfig.json` (`tests/`).
 *
 * Production code under `src/` is checked exclusively against the real `types/gpui-kit.d.ts` via
 * `src/tsconfig.json`. Declaring only the two GPUI modules here lets tests use literal dynamic
 * `import(...)` paths to `src/mods/simian-space/` primitives without colliding with Bun or Node
 * globals declared at the bottom of `types/gpui-kit.d.ts`.
 */

declare module 'gpui-kit' {
  export type Color = `#${string}`;
  export type Role = string;

  export interface ClickEvent {
    readonly click_count?: number;
  }

  export interface Context {
    stop_propagation(): void;
    write_to_clipboard(text: string): void;
  }

  export interface NativeElement {
    id(name: string): this;
    role(role: Role): this;
    aria_active_descendant(): this;
    relative(): this;
    absolute(): this;
    inset_0(): this;
    top(px: number): this;
    right(px: number): this;
    bottom(px: number): this;
    left(px: number): this;
    w(px: number): this;
    h(px: number): this;
    w_full(): this;
    h_full(): this;
    min_w(px: number): this;
    min_h(px: number): this;
    max_w_full(): this;
    max_w(px: number): this;
    max_h(px: number): this;
    size(px: number): this;
    size_full(): this;
    flex(): this;
    flex_col(): this;
    flex_1(): this;
    flex_grow(value: number): this;
    flex_none(): this;
    flex_wrap(): this;
    items_start(): this;
    items_center(): this;
    items_end(): this;
    items_baseline(): this;
    items_stretch(): this;
    justify_between(): this;
    justify_center(): this;
    text_center(): this;
    text_right(): this;
    gap(px: number): this;
    mt(px: number): this;
    p(px: number): this;
    px(px: number): this;
    py(px: number): this;
    pt(px: number): this;
    pr(px: number): this;
    pb(px: number): this;
    pl(px: number): this;
    bg(color: Color): this;
    border(px: number): this;
    border_t(px: number): this;
    border_r(px: number): this;
    border_b(px: number): this;
    border_l(px: number): this;
    border_color(color: Color): this;
    rounded(px: number): this;
    rounded_full(): this;
    opacity(value: number): this;
    text_size(px: number): this;
    text_color(color: Color): this;
    font_medium(): this;
    font_semibold(): this;
    font_bold(): this;
    underline(): this;
    truncate(): this;
    text_ellipsis_start(): this;
    overflow_hidden(): this;
    overflow_y_scroll(): this;
    overflow_y_scrollbar(): this;
    overflow_x_scroll(): this;
    overflow_x_scrollbar(): this;
    whitespace_normal(): this;
    whitespace_nowrap(): this;
    cursor_pointer(): this;
    disabled(value: boolean): this;
    tooltip(text: string): this;
    hover(fn: (style: NativeElement) => NativeElement): this;
    active(fn: (style: NativeElement) => NativeElement): this;
    when(condition: boolean, fn: (el: this) => this): this;
    loop(
      property: string,
      options: {
        readonly from: number;
        readonly to: number;
        readonly period: number;
        readonly easing?: string;
      },
    ): this;
    transition(
      property: string,
      options: { readonly duration: number; readonly delay?: number; readonly easing?: string },
    ): this;
    spin(periodMs: number): this;
    track_scroll(handle: unknown): this;
    on_click(fn: (event: ClickEvent, cx: Context) => void): this;
    on_item_click(fn: (key: string, cx: Context) => void): this;
    on_mouse_down(button: string, fn: (event: unknown, cx: Context) => void): this;
    on_mouse_up(button: string, fn: (event: unknown, cx: Context) => void): this;
    on_scroll_wheel(fn: (event: unknown, cx: Context) => void): this;
    child(content: NativeElement | string | number | null | undefined): this;
    children(items: readonly (NativeElement | string | number | null | undefined)[]): this;
  }

  export interface Path {
    readonly __pathBrand?: undefined;
  }

  export class PathBuilder {
    static stroke(width: number): PathBuilder;
    dash_array(values: readonly number[]): this;
    move_to(x: number, y: number): this;
    arc_to(
      rx: number,
      ry: number,
      xAxisRotation: number,
      largeArc: boolean,
      sweep: boolean,
      x: number,
      y: number,
    ): this;
    close(): this;
    build(): Path;
  }

  export function div(): NativeElement;
  export function svg(path: string): NativeElement;
  export function image(path: string): NativeElement;
}

interface Window {
  paint_path(
    path: import('gpui-kit').Path,
    color: import('gpui-kit').Color,
  ): import('gpui-kit').NativeElement;
}

declare module 'gpui-base' {
  import type { NativeElement } from 'gpui-kit';

  export interface InputState {
    value(): string;
    set_value(next: string): void;
  }

  export interface ScrollHandle {
    offset(): { readonly x: number; readonly y: number };
    content_size(): { readonly width: number; readonly height: number };
    viewport_size(): { readonly width: number; readonly height: number };
    scroll_to_item(index: number): void;
    release(): boolean;
  }

  export const ScrollHandle: {
    readonly new: () => ScrollHandle;
  };

  export interface VirtualListScrollHandle {
    scroll_to_item(index: number, strategy?: unknown): void;
  }

  export function h_flex(): NativeElement;
  export function v_flex(): NativeElement;

  export const Input: {
    readonly new: (state: InputState) => NativeElement;
  };

  export const Scrollbar: {
    vertical(id: string): NativeElement;
    horizontal(id: string): NativeElement;
  };

  export function v_virtual_list(
    id: string,
    count: number,
    itemSizes: number | number[],
    getKey: (index: number) => string,
    renderRange: (range: { readonly start: number; readonly end: number }) => NativeElement[],
  ): NativeElement;
}
