/**
 * Ambient `gpui-kit` declaration extensions for `tests/lib/simian-herdr-ui/` under root `tsconfig.json`.
 *
 * Production files under `src/` are already checked against the full `types/gpui-kit.d.ts` via
 * `src/tsconfig.json`; this file merges the additional GPUI surface used by `simian-herdr-ui` into
 * the test-only ambient module without pulling in global runtime identifiers from `types/gpui-kit.d.ts`.
 */

declare module 'gpui-kit' {
  export type MouseButton = 'left' | 'right' | 'middle' | 'back' | 'forward';
  export type PathCoordinate = number | `${number}%`;
  export type Anchor =
    | 'top_left'
    | 'top_right'
    | 'bottom_left'
    | 'bottom_right'
    | 'top_center'
    | 'bottom_center'
    | 'left_center'
    | 'right_center';

  export interface Point {
    readonly x: number;
    readonly y: number;
  }

  export interface Size {
    readonly width: number;
    readonly height: number;
  }

  export interface Modifiers {
    readonly shift: boolean;
    readonly control: boolean;
    readonly alt: boolean;
    readonly platform: boolean;
    readonly function: boolean;
  }

  export interface ClickEvent {
    readonly modifiers?: Modifiers;
  }

  export interface KeyEvent {
    readonly key: string;
    readonly keystroke: string;
    readonly key_char?: string;
    readonly modifiers: Modifiers;
    readonly is_held?: boolean;
  }

  export interface MouseMoveEvent {
    readonly position: Point;
    readonly local_position: Point;
    readonly bounds: Point & { readonly width: number; readonly height: number };
    readonly modifiers: Modifiers;
    readonly pressed_button?: MouseButton;
  }

  export interface MouseButtonEvent {
    readonly button: MouseButton;
    readonly click_count: number;
    readonly position: Point;
    readonly local_position?: Point;
    readonly modifiers: Modifiers;
  }

  export interface ScrollWheelEvent {
    readonly delta: Point;
    readonly delta_lines?: Point;
    readonly touch_phase: 'started' | 'moved' | 'ended' | 'cancelled';
    readonly position: Point;
    readonly local_position?: Point;
    readonly modifiers: Modifiers;
  }

  export interface FocusHandle {
    focus(): void;
    is_focused(): boolean;
    release(): boolean;
  }

  export interface Task {
    cancel(): void;
    is_done(): boolean;
  }

  export interface Context {
    notify(target?: unknown): void;
    propagate(): void;
    focus_handle(): FocusHandle;
    spawn(body: (cx: AsyncContext) => unknown, opts?: unknown): Task;
    readonly timer: {
      after(ms: number, handler: (cx: AsyncContext) => void): Task;
      every(ms: number, handler: (cx: AsyncContext) => void): Task;
    };
    sleep(ms?: number): Promise<void>;
  }

  export interface AsyncContext extends Context {}

  export interface Entity {
    release(): boolean;
  }

  export abstract class View {
    init?(props: unknown): void;
    abstract render(cx: Context): NativeElement;
  }

  export type ViewClass = new () => View;

  export interface BackgroundStop {
    readonly __backgroundStopBrand?: undefined;
  }

  export interface Background {
    opacity(factor: number): Background;
    color_space(space: 'srgb' | 'oklab'): Background;
  }

  export namespace Background {
    function solid(color: Color): Background;
    function stop(color: Color, percentage: number): BackgroundStop;
    function linear_gradient(
      angle: number,
      from: Color | BackgroundStop,
      to: Color | BackgroundStop,
    ): Background;
    function pattern_slash(color: Color, width: number, interval: number): Background;
    function checkerboard(color: Color, size: number): Background;
  }

  export interface Path {
    readonly __pathBrand?: undefined;
  }

  export interface PathBuilder {
    move_to(x: PathCoordinate, y: PathCoordinate): PathBuilder;
    line_to(x: PathCoordinate, y: PathCoordinate): PathBuilder;
    arc_to(
      rx: PathCoordinate,
      ry: PathCoordinate,
      xAxisRotation: number,
      largeArc: boolean,
      sweep: boolean,
      x: PathCoordinate,
      y: PathCoordinate,
    ): PathBuilder;
    add_polygon(
      points: ReadonlyArray<readonly [PathCoordinate, PathCoordinate]>,
      closed?: boolean,
    ): PathBuilder;
    close(): PathBuilder;
    dash_array(values: readonly number[]): PathBuilder;
    build(): Path;
  }

  export namespace PathBuilder {
    function fill(): PathBuilder;
    function stroke(width: number): PathBuilder;
  }

  export interface NativeElement {
    child(content: Entity): this;
    self_start(): this;
    w(px: number | `${number}%`): this;
    h(px: number | `${number}%`): this;
    left(px: number | `${number}%`): this;
    right(px: number | `${number}%`): this;
    top(px: number | `${number}%`): this;
    bottom(px: number | `${number}%`): this;
    inset(px: number): this;
    w_auto(): this;
    h_auto(): this;
    max_h(px: number): this;
    flex_shrink(value: number): this;
    m(px: number): this;
    mx(px: number): this;
    my(px: number): this;
    mr(px: number): this;
    mb(px: number): this;
    ml(px: number): this;
    justify_start(): this;
    justify_end(): this;
    justify_around(): this;
    border_dashed(): this;
    border_x(px: number): this;
    border_y(px: number): this;
    rounded_tl(px: number): this;
    rounded_tr(px: number): this;
    rounded_br(px: number): this;
    rounded_bl(px: number): this;
    shadow_none(): this;
    shadow_2xs(): this;
    shadow_xs(): this;
    shadow_sm(): this;
    shadow_md(): this;
    shadow_lg(): this;
    shadow_xl(): this;
    shadow_2xl(): this;
    line_height(px: number | `${number}px` | `${number}rem` | `${number}%`): this;
    font_weight(weight: number): this;
    font_family(name: string): this;
    cursor_default(): this;
    cursor_not_allowed(): this;
    active(fn: (style: NativeElement) => NativeElement): this;
    spring(
      property: string,
      options: {
        readonly stiffness?: number | undefined;
        readonly damping?: number | undefined;
        readonly mass?: number | undefined;
      },
    ): this;
    loop(
      property: string,
      options: {
        readonly from: number;
        readonly to: number;
        readonly period?: number | undefined;
        readonly easing?: string | undefined;
      },
    ): this;
    frames(frames: readonly string[], intervalMs?: number): this;
    tab_index(index: number): this;
    tab_stop(enabled: boolean): this;
    track_focus(handle: FocusHandle): this;
    accessibility_label(label: string): this;
    aria_level(level: number): this;
    checked(value: boolean): this;
    indeterminate(value: boolean): this;
    selected(value: boolean): this;
    aria_selected(value: boolean): this;
    pressed(value: boolean): this;
    set_position(index: number, count: number): this;
    on_key_down(fn: (event: KeyEvent, cx: Context) => void): this;
    on_key_up(fn: (event: KeyEvent, cx: Context) => void): this;
    on_mouse_down(button: MouseButton, fn: (event: MouseButtonEvent, cx: Context) => void): this;
    on_mouse_up(button: MouseButton, fn: (event: MouseButtonEvent, cx: Context) => void): this;
    on_mouse_down_out(fn: (event: MouseButtonEvent, cx: Context) => void): this;
    on_item_secondary_click(fn: (key: string, event: MouseButtonEvent, cx: Context) => void): this;
    anchor(value: Anchor): this;
    content(element: NativeElement): this;
    keep_mounted(value?: boolean): this;
    on_window_mouse_move(fn: (event: MouseMoveEvent, cx: Context) => void): this;
    on_window_mouse_up(
      button: MouseButton,
      fn: (event: MouseButtonEvent, cx: Context) => void,
    ): this;
    on_mouse_move(fn: (event: MouseMoveEvent, cx: Context) => void): this;
    on_size_change(handler: (size: { width: number; height: number }, cx: Context) => void): this;
    on_hover(fn: (hovered: boolean, cx: Context) => void): this;
    on_scroll_wheel(fn: (event: ScrollWheelEvent, cx: Context) => void): this;
    on_drop(fn: (event: { readonly paths: string[] }, cx: Context) => void): this;
    drag_paths(paths: string[], options?: { readonly on?: string | null }): this;
    caret_style(fn: (el: NativeElement) => void): this;
    token(
      render: (token: import('gpui-base').InlineTokenContext, cx: Context) => NativeElement | null,
    ): this;
    on_token_click(
      fn: (event: import('gpui-base').InlineTokenClickEvent, cx: Context) => void,
    ): this;
    on_token_hover(
      fn: (event: import('gpui-base').InlineTokenHoverEvent, cx: Context) => void,
    ): this;
  }
}

declare module 'gpui-base' {
  import type { Context, NativeElement } from 'gpui-kit';

  export interface InputRange {
    start: number;
    end: number;
  }

  export interface InlineToken {
    id: string;
    text: string;
    label?: string;
  }

  export interface InlineTokenSpan {
    range: InputRange;
    token: InlineToken;
  }

  export interface InputContent {
    text: string;
    tokens: InlineTokenSpan[];
  }

  export interface InlineTokenContext extends InlineTokenSpan {
    selected: boolean;
    disabled: boolean;
    readonly: boolean;
    line_height: number;
    available_width: number;
  }

  export interface InlineTokenClickEvent extends InlineTokenSpan {
    bounds: { x: number; y: number; width: number; height: number };
    modifiers: { shift: boolean; alt: boolean; control: boolean; platform: boolean };
  }

  export interface InlineTokenHoverEvent extends InlineTokenSpan {
    hovered: boolean;
    bounds: { x: number; y: number; width: number; height: number };
  }

  export interface InputEvent {
    readonly secondary?: boolean;
    readonly shift?: boolean;
  }

  export type InputEventName = 'change' | 'submit' | 'focus' | 'blur' | 'paste_other';

  export interface InputState {
    content(): InputContent;
    tokens(): InlineTokenSpan[];
    replace_with_token(token: InlineToken): void;
    replace_range_with_token(range: InputRange, token: InlineToken): void;
    set_selected_range(range: InputRange): void;
    selected_range(): InputRange;
    replace(text: string): void;
    value(): string;
    set_value(next: string | InputContent): void;
    on(event: InputEventName, handler: (event: InputEvent, cx: Context) => void): boolean;
    set_step(step: number | null): void;
    set_min(min: number | null): void;
    set_max(max: number | null): void;
    set_masked(masked: boolean): void;
    set_loading(loading: boolean): void;
    focus(): void;
    blur(): void;
    release(): boolean;
  }

  export const InputState: {
    readonly new: (options?: { placeholder?: string; value?: string }) => InputState;
  };

  export const NumberInput: {
    readonly new: (state: InputState) => NativeElement;
  };

  export interface TextareaState {
    content(): InputContent;
    tokens(): InlineTokenSpan[];
    replace_with_token(token: InlineToken): void;
    replace_range_with_token(range: InputRange, token: InlineToken): void;
    set_selected_range(range: InputRange): void;
    selected_range(): InputRange;
    replace(text: string): void;
    value(): string;
    set_value(next: string | InputContent): void;
    on(event: InputEventName, handler: (event: InputEvent, cx: Context) => void): boolean;
    set_rows(rows: number): void;
    set_auto_grow(minRows: number, maxRows: number): void;
    set_soft_wrap(wrap: boolean): void;
    focus(): void;
    blur(): void;
    release(): boolean;
  }

  export const TextareaState: {
    readonly new: (options?: {
      placeholder?: string;
      value?: string;
      rows?: number;
    }) => TextareaState;
  };

  export const Textarea: {
    readonly new: (state: TextareaState) => NativeElement;
  };

  export const Popup: {
    readonly new: (id: string | number, trigger: NativeElement) => NativeElement;
  };
}

interface Window {
  paint_path(
    path: import('gpui-kit').Path,
    background: import('gpui-kit').Background | import('gpui-kit').Color,
  ): import('gpui-kit').NativeElement;
}
