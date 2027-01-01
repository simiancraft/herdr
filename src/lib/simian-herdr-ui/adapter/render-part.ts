/**
 * Host GPUI adapter (`renderPart`): turns an `EvaluatedPart` from a
 * `PrimitiveInstance` into a styled, accessible, focus-tracked GPUI
 * `NativeElement` (`div`, `h_flex`, or `v_flex`) with event listeners.
 */

import { h_flex, v_flex } from 'gpui-base';
import {
  type ClickEvent,
  type Context,
  div,
  type Role as GpuiRole,
  type KeyEvent,
  type MouseButtonEvent,
  type MouseMoveEvent,
  type NativeElement,
  type ScrollWheelEvent,
} from 'gpui-kit';
import type {
  DefinedPrimitive,
  EvaluatedPart,
  KitModifiers,
  KitPointerEvent,
  KitWheelEvent,
  PrimitiveBaseOptions,
  PrimitiveInstance,
  SlotDescriptor,
} from '../define-primitive.ts';
import type { KitRole } from '../roles.ts';
import {
  type KitDensity,
  type KitSize,
  type KitSkin,
  type KitTone,
  resolvePartStyle,
  type SkinGlyphOrientation,
  type SkinPartStyle,
  type SkinStateKey,
  type SkinStyleQuery,
} from '../skins/contract.ts';
import { NEUTRAL_SKIN } from '../skins/neutral.ts';
import { type KitTokens, resolveKitTokens } from '../skins/tokens.ts';
import {
  applySkinStyle,
  renderSkinGlyph,
  renderSkinPendingIndicator,
  renderSkinSign,
} from './apply-skin.ts';
import { clearClickGesture, onPressClick } from './click-gesture.ts';
import { formatPartAddress, type KeysTarget, type KitHost } from './host.ts';
import { toKitKeyEvent, toKitModifiers } from './key-event.ts';
import { attachPartMeta, isPartMetaTrackingEnabled } from './meta.ts';
import type { KitSign } from './sign.ts';
import {
  collectZoneTabStops,
  recordElementEscapeHandler,
  recordElementModalLayer,
  recordElementTabStops,
} from './tab-order.ts';

type PartLayoutContainer = 'div' | 'row' | 'column';

interface PartOwnerInstance {
  readonly store: { readonly version: () => number };
  readonly getState: () => object;
  readonly subscribe: (listener: () => void) => () => void;
}

export interface KitRenderContext {
  readonly canvasWidth?: number | undefined;
  readonly tokens?: KitTokens | undefined;
  readonly skin?: KitSkin | undefined;
  readonly host?: KitHost | undefined;
  readonly density?: KitDensity | undefined;
  readonly reducedMotion?: boolean | undefined;
  /** False when an enclosing scroll container knows the anchor lies outside its viewport. */
  readonly anchorVisible?: boolean | undefined;
}

export interface RenderPartOptions {
  readonly instance: PartOwnerInstance;
  readonly part: EvaluatedPart<object, object>;
  readonly context?: KitRenderContext | undefined;
  readonly container?: PartLayoutContainer | undefined;
  readonly variant?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly reducedMotion?: boolean | undefined;
  readonly tabIndex?: number | undefined;
  readonly focused?: boolean | undefined;
  /** Draws no focus mark although the part has the focus, as after a press with the pointer. */
  readonly quietFocus?: boolean | undefined;
  /**
   * The part that gets the keys from a press on this one. Name it where the press takes this part
   * away, as with the button that clears a text field; the keys would reach nobody otherwise.
   */
  readonly passKeysTo?: KeysTarget | undefined;
  readonly extraStates?: readonly SkinStateKey[] | undefined;
  readonly styleOverride?: SkinPartStyle | undefined;
  /**
   * Observe movement and release outside the part during an active drag. With `over-presses` the
   * part holds things one presses: a release leaves their press alone, so the part itself has to
   * cancel it after a drag.
   */
  readonly windowDrag?: boolean | 'over-presses' | undefined;
  readonly notifyOnActivation?: boolean | undefined;
  readonly tooltip?: string | undefined;
  readonly glyphOrientation?: SkinGlyphOrientation | undefined;
  /** Draws this sign in the part, in the color and size that the skin gives its glyph. */
  readonly sign?: KitSign | undefined;
  readonly pendingIndicator?: boolean | undefined;
  readonly children?: readonly (NativeElement | string | null | undefined)[] | undefined;
}

export const KIT_ROLE_TO_GPUI_ROLE: Readonly<Record<KitRole, GpuiRole | null>> = {
  alert: 'alert',
  alertdialog: 'alert_dialog',
  application: 'application',
  article: 'article',
  banner: 'banner',
  blockquote: 'blockquote',
  button: 'button',
  caption: 'caption',
  cell: 'cell',
  checkbox: 'check_box',
  code: 'code',
  columnheader: 'column_header',
  combobox: 'combo_box',
  complementary: 'complementary',
  contentinfo: 'content_info',
  definition: 'definition',
  deletion: 'content_deletion',
  dialog: 'dialog',
  document: 'document',
  emphasis: 'emphasis',
  feed: 'feed',
  figure: 'figure',
  form: 'form',
  generic: null,
  grid: 'grid',
  gridcell: 'grid_cell',
  group: 'group',
  heading: 'heading',
  img: 'image',
  insertion: 'content_insertion',
  link: 'link',
  list: 'list',
  listbox: 'list_box',
  listitem: 'list_item',
  log: 'log',
  main: 'main',
  marquee: 'marquee',
  math: 'math',
  menu: 'menu',
  menubar: 'menu_bar',
  menuitem: 'menu_item',
  menuitemcheckbox: 'menu_item_check_box',
  menuitemradio: 'menu_item_radio',
  meter: 'meter',
  navigation: 'navigation',
  none: null,
  note: 'note',
  option: 'list_box_option',
  paragraph: 'paragraph',
  presentation: null,
  progressbar: 'progress_indicator',
  radio: 'radio_button',
  radiogroup: 'radio_group',
  region: 'region',
  row: 'row',
  rowgroup: 'row_group',
  rowheader: 'row_header',
  scrollbar: 'scroll_bar',
  search: 'search',
  searchbox: 'search_input',
  separator: null,
  slider: 'slider',
  spinbutton: 'spin_button',
  status: 'status',
  strong: 'strong',
  subscript: 'text_run',
  superscript: 'text_run',
  switch: 'switch',
  tab: 'tab',
  table: 'table',
  tablist: 'tab_list',
  tabpanel: 'tab_panel',
  term: 'term',
  textbox: 'text_input',
  time: 'time',
  timer: 'timer',
  toolbar: 'toolbar',
  tooltip: 'tooltip',
  tree: 'tree',
  treegrid: 'tree_grid',
  treeitem: 'tree_item',
};

type CanonicalActivationKey = 'space' | 'enter';

const SPACE_ONLY_PRESS_ROLES: ReadonlySet<string> = new Set(['switch', 'checkbox', 'radio']);
const HOSTS_WITH_FOCUS_ACTIVITY = new WeakSet<KitHost>();
const HELD_KEYBOARD_ACTIVATIONS = new Map<string, CanonicalActivationKey>();
const SUPPRESSED_KEYBOARD_CLICKS = new Map<string, number>();
const CROSS_FOCUS_HOLD_MAX_GAP_MS = 1100;
let nextKeyboardActivationSeq = 1;
let activeHeldKey: CanonicalActivationKey | null = null;
let lastHeldKeyDownMs = 0;

/** Clears pending keyboard-activation click and hold guards before pointer or synthetic clicks. */
export function clearSuppressedKeyboardClicks(partAddress?: string): void {
  activeHeldKey = null;
  if (partAddress !== undefined) {
    HELD_KEYBOARD_ACTIVATIONS.delete(partAddress);
    SUPPRESSED_KEYBOARD_CLICKS.delete(partAddress);
    return;
  }
  HELD_KEYBOARD_ACTIVATIONS.clear();
  SUPPRESSED_KEYBOARD_CLICKS.clear();
}

/** Records that live keyboard or pointer focus has been placed on `host`, superseding static showcase `focused` props. */
export function markHostFocusActivity(host: KitHost | undefined): void {
  if (host !== undefined) {
    HOSTS_WITH_FOCUS_ACTIVITY.add(host);
  }
}

/** Returns true when `host` currently holds focus or has already received live focus activity. */
export function hasHostFocusActivity(host: KitHost | undefined): boolean {
  if (host === undefined) return false;
  if (host.hasFocusedPart()) {
    HOSTS_WITH_FOCUS_ACTIVITY.add(host);
    return true;
  }
  return HOSTS_WITH_FOCUS_ACTIVITY.has(host);
}

/** Releases held-key repeat suppression on `KeyUp` and clears unconsumed click guards after the `KeyUp` turn. */
export function releaseHeldKeyboardActivation(key?: string, partAddress?: string): void {
  if (key === undefined) {
    activeHeldKey = null;
    HELD_KEYBOARD_ACTIVATIONS.clear();
  } else {
    const normalized = key.toLowerCase();
    const canonical: CanonicalActivationKey | null =
      normalized === 'space' || normalized === ' '
        ? 'space'
        : normalized === 'enter' || normalized === 'return'
          ? 'enter'
          : null;
    if (canonical !== null) {
      if (activeHeldKey === canonical) {
        activeHeldKey = null;
      }
      for (const [addr, heldKey] of HELD_KEYBOARD_ACTIVATIONS) {
        if (heldKey === canonical) {
          HELD_KEYBOARD_ACTIVATIONS.delete(addr);
        }
      }
    }
  }
  scheduleClickGuardCleanup(partAddress);
}

/**
 * True for a repeat of a key that was pressed on another part, which has since passed the keys on.
 * Herdr does not mark repeats; they come close together until the release.
 */
export function isHeldFromAnotherPart(key: CanonicalActivationKey): boolean {
  const now = Date.now();
  if (activeHeldKey !== key || !isWithinRepeatGap(now)) return false;
  lastHeldKeyDownMs = now;
  return true;
}

/**
 * Resolves `KitTokens` and `KitSkin` from an optional `KitRenderContext`.
 */
export function resolveRenderEnvironment(ctx?: KitRenderContext): {
  readonly tokens: KitTokens;
  readonly skin: KitSkin;
  readonly host: KitHost | undefined;
  readonly density: KitDensity | undefined;
  readonly reducedMotion: boolean;
  readonly anchorVisible: boolean;
} {
  return {
    tokens: ctx?.tokens ?? resolveKitTokens(),
    skin: ctx?.skin ?? NEUTRAL_SKIN,
    host: ctx?.host,
    density: ctx?.density,
    reducedMotion: ctx?.reducedMotion === true,
    anchorVisible: ctx?.anchorVisible !== false,
  };
}

/**
 * Resolves a retained or ephemeral `PrimitiveInstance`, synchronizes explicit
 * caller instances with `options`, and resets part registration order for the
 * current render pass.
 */
export function mountPrimitive<
  Options extends PrimitiveBaseOptions,
  State extends object,
  Api extends object,
  Slots extends Record<string, SlotDescriptor>,
>(
  primitive: DefinedPrimitive<Options, State, Api, Slots>,
  options: Options,
  env: { readonly host: KitHost | undefined },
  explicitInstance?: PrimitiveInstance<Options, State, Api, Slots>,
): PrimitiveInstance<Options, State, Api, Slots> {
  const instance =
    explicitInstance ??
    (env.host !== undefined ? env.host.use(primitive, options) : primitive.create(options));
  if (explicitInstance !== undefined) {
    instance.setOptions(options);
  }
  instance.beginRenderPass();
  return instance;
}

/**
 * Resolves a skin-controlled pending indicator node for a component slot,
 * respecting `reducedMotion` and custom `pendingIndicator` skin settings.
 */
export function renderSlotPendingMark(
  env: ReturnType<typeof resolveRenderEnvironment>,
  query: SkinStyleQuery,
): NativeElement {
  const style = resolvePartStyle(env.skin, env.tokens, query, NEUTRAL_SKIN);
  return renderSkinPendingIndicator(style, env.tokens, env.reducedMotion);
}

/**
 * Renders one evaluated primitive slot as a GPUI `NativeElement`, or returns `null`
 * when the slot's `present` predicate evaluates to `false`.
 */
export function renderPart(options: RenderPartOptions): NativeElement | null {
  const { instance, part } = options;
  if (!part.present) {
    if (options.children !== undefined) {
      const hiddenEnv = resolveRenderEnvironment(options.context);
      hiddenEnv.host?.unregisterTabStops(collectZoneTabStops(options.children));
    }
    return null;
  }

  const env = resolveRenderEnvironment(options.context);
  const container: PartLayoutContainer = options.container ?? 'div';
  const el: NativeElement =
    container === 'row' ? h_flex() : container === 'column' ? v_flex() : div();

  const domId = resolvePartDomId(part);
  el.id(domId);

  const gpuiRole: GpuiRole | null =
    part.role !== undefined ? (KIT_ROLE_TO_GPUI_ROLE[part.role] ?? null) : null;
  if (gpuiRole !== null) {
    el.role(gpuiRole);
  }

  const stateRecord = part.state as Readonly<Record<string, unknown>>;
  const isNativeDisabled = stateRecord.disabled === true && part.attrs['aria-disabled'] !== 'true';
  const isSemanticallyDisabled =
    stateRecord.disabled === true || part.attrs['aria-disabled'] === 'true';

  const isFocusable = part.focusMode !== undefined;
  const hasAnyEvents =
    isFocusable ||
    options.tabIndex !== undefined ||
    part.hasPress ||
    part.onKeyDown !== undefined ||
    part.onKeyUp !== undefined ||
    part.onPointerDown !== undefined ||
    part.onPointerUp !== undefined ||
    part.onPointerMove !== undefined ||
    part.onHoverChange !== undefined ||
    part.onWheel !== undefined ||
    part.onFocus !== undefined ||
    part.onBlur !== undefined;

  const partAddress = hasAnyEvents ? formatPartAddress(part.instanceId, part.slot, part.key) : '';

  const isKeyboardFocusable =
    part.focusMode === 'tab-stop' || part.focusMode === 'roving' || part.focusMode === 'native';
  const hostHasLiveFocus = hasHostFocusActivity(env.host);
  const isFocused = hostHasLiveFocus
    ? isKeyboardFocusable
      ? env.host?.isPartFocused(partAddress) === true
      : part.focusMode === 'active-descendant'
        ? options.focused === true || stateRecord.focused === true
        : options.focused === true
    : options.focused === true ||
      stateRecord.focused === true ||
      (isFocusable && env.host !== undefined ? env.host.isPartFocused(partAddress) : false);

  let registeredTabStopAddress: string | null = null;
  // Herdr gives a pressed part with a tab index the keyboard. Without a host nobody knows that or
  // can take it back, so such a part gets a tab index only when the caller asks for one.
  const resolvedTabOrder =
    (isFocusable && env.host !== undefined) || options.tabIndex !== undefined
      ? resolveTabOrder(part, options.tabIndex, isNativeDisabled)
      : TAB_ORDER_NONE;
  if (resolvedTabOrder.tabIndex !== null) {
    el.tab_index(resolvedTabOrder.tabIndex);
    el.tab_stop(resolvedTabOrder.tabStop);
    if (resolvedTabOrder.tabStop && partAddress.length > 0) {
      registeredTabStopAddress = partAddress;
      if (env.host !== undefined) {
        env.host.registerTabStop({
          address: partAddress,
          onFocus: () => {
            // A part that went away with its press heard no release; it starts anew when it is back.
            HELD_KEYBOARD_ACTIVATIONS.delete(partAddress);
            part.onFocus?.();
          },
          onBlur: () => {
            HELD_KEYBOARD_ACTIVATIONS.delete(partAddress);
            scheduleClickGuardCleanup(partAddress);
            part.onBlur?.();
          },
        });
      }
    }
  } else if (isNativeDisabled && isFocusable) {
    el.tab_stop(false);
  }

  if (isFocusable && env.host !== undefined) {
    const existingHandle = env.host.getFocusHandle(partAddress);
    if (existingHandle !== undefined) {
      el.track_focus(existingHandle);
      env.host.settleFocusSync(partAddress);
    }
  }

  applyAriaSemanticsToElement(el, part, isFocused, isSemanticallyDisabled);

  if (options.tooltip !== undefined && options.tooltip.length > 0) {
    el.tooltip(options.tooltip);
  }

  const effectiveDensity = options.density ?? env.density;
  const effectiveReducedMotion = env.reducedMotion || options.reducedMotion === true;
  const skinStates = deriveSkinStates(
    part,
    stateRecord,
    isFocused && options.quietFocus !== true,
    options.extraStates,
  );
  const resolvedStyle = resolvePartStyle(
    env.skin,
    env.tokens,
    {
      component: part.component,
      part: part.slot,
      variant: options.variant,
      tone: options.tone,
      density: effectiveDensity,
      size: options.size,
      states: skinStates,
    },
    NEUTRAL_SKIN,
  );

  // Checked controls have their own marks. Keep dense grids free of per-cell overlays.
  const selectable =
    resolvedStyle.selectionEdges &&
    part.role !== 'gridcell' &&
    part.attrs['aria-checked'] === undefined &&
    (part.attrs['aria-selected'] !== undefined ||
      part.attrs['aria-pressed'] !== undefined ||
      (part.key.length > 0 && typeof stateRecord.selected === 'boolean'));
  applySkinStyle(el, resolvedStyle, domId, {
    reducedMotion: effectiveReducedMotion,
    selectionTokens: selectable ? env.tokens : undefined,
  });
  if (options.styleOverride !== undefined) {
    applySkinStyle(el, options.styleOverride, `${domId}-override`, {
      reducedMotion: effectiveReducedMotion,
    });
  }

  if (hasAnyEvents) {
    wirePartEvents(
      el,
      instance,
      part,
      partAddress,
      env.host,
      options.notifyOnActivation,
      options.windowDrag,
      options.passKeysTo,
    );
  }

  if (
    (options.glyphOrientation !== undefined || resolvedStyle.glyph?.text !== undefined) &&
    options.children === undefined
  ) {
    el.child(renderSkinGlyph(resolvedStyle, options.glyphOrientation));
  }
  if (options.sign !== undefined) el.child(renderSkinSign(resolvedStyle, options.sign));
  if (options.pendingIndicator === true && options.children === undefined) {
    el.child(renderSkinPendingIndicator(resolvedStyle, env.tokens, effectiveReducedMotion));
  }
  if (options.children !== undefined) {
    for (const child of options.children) {
      if (child !== null && child !== undefined) {
        el.child(child);
      }
    }
  }

  let escapeHandler: (() => boolean) | null = null;
  if (part.onKeyDown !== undefined && part.handledKeys.includes('Escape')) {
    const keyDownFn = part.onKeyDown;
    escapeHandler = (): boolean => {
      const revBefore = instance.store.version();
      let stopped = false;
      keyDownFn({
        key: 'Escape',
        keystroke: 'escape',
        keyChar: undefined,
        isHeld: false,
        modifiers: NO_MODIFIERS,
        stopPropagation: () => {
          stopped = true;
        },
        isPropagationStopped: () => stopped,
      });
      return stopped || instance.store.version() !== revBefore;
    };
    env.host?.registerPartEscapeHandler(partAddress, escapeHandler);
  }

  recordElementTabStops(el, registeredTabStopAddress, options.children);
  recordElementModalLayer(el, null, options.children);
  recordElementEscapeHandler(el, escapeHandler, options.children);

  if (isPartMetaTrackingEnabled()) {
    attachPartMeta(el, {
      component: part.component,
      instanceId: part.instanceId,
      slot: part.slot,
      dataSlot: part.dataSlot,
      domId,
      key: part.key,
      role: part.role,
      gpuiRole,
      focusMode: part.focusMode,
      tabIndex: resolvedTabOrder.tabIndex,
      tabStop: resolvedTabOrder.tabStop,
      focused: isFocused,
      disabled: isSemanticallyDisabled,
      attrs: part.attrs,
      state: stateRecord,
      skinStates,
      handledKeys: part.handledKeys,
    });
  }

  return el;
}

/**
 * Arms the keyboard-activation guard for `partAddress` on `KeyDown`, returning `true`
 * when this `KeyDown` is a held repeat of an un-released activation key.
 */
function armKeyboardActivationGuard(partAddress: string, keyEv: KeyEvent): boolean | null {
  const canonical = canonicalKeyboardActivationKey(keyEv);
  if (canonical === null) {
    return null;
  }
  const now = Date.now();
  const samePartHeld = HELD_KEYBOARD_ACTIVATIONS.get(partAddress) === canonical;
  const crossFocusHeld = activeHeldKey === canonical && isWithinRepeatGap(now);
  const alreadyHeld = keyEv.is_held === true || samePartHeld || crossFocusHeld;
  HELD_KEYBOARD_ACTIVATIONS.set(partAddress, canonical);
  activeHeldKey = canonical;
  lastHeldKeyDownMs = now;
  if (!(alreadyHeld && SUPPRESSED_KEYBOARD_CLICKS.has(partAddress))) {
    SUPPRESSED_KEYBOARD_CLICKS.set(partAddress, nextKeyboardActivationSeq);
    nextKeyboardActivationSeq += 1;
  }
  return alreadyHeld;
}

/** A clock that was set back says nothing about a hold. */
function isWithinRepeatGap(now: number): boolean {
  return now >= lastHeldKeyDownMs && now - lastHeldKeyDownMs <= CROSS_FOCUS_HOLD_MAX_GAP_MS;
}

/**
 * Consumes and returns `true` when `on_click` is the synthetic release half of a keyboard
 * activation (GPUI converts `KeyUp('space' | 'enter')` on a focused clickable element into `on_click`).
 */
function consumeSuppressedKeyboardClick(partAddress: string): boolean {
  HELD_KEYBOARD_ACTIVATIONS.delete(partAddress);
  activeHeldKey = null;
  if (SUPPRESSED_KEYBOARD_CLICKS.delete(partAddress)) {
    return true;
  }
  clearSuppressedKeyboardClicks();
  return false;
}

function resolvePartDomId(part: EvaluatedPart<object, object>): string {
  const explicitAttrId = part.attrs.id;
  if (typeof explicitAttrId === 'string' && explicitAttrId.length > 0) {
    return explicitAttrId;
  }
  const base = part.slot === 'root' ? part.instanceId : `${part.instanceId}-${part.slot}`;
  return part.key.length > 0 ? `${base}-${part.key}` : base;
}

const TAB_ORDER_NONE = { tabIndex: null, tabStop: false } as const;
const TAB_ORDER_ZERO = { tabIndex: 0, tabStop: true } as const;
const TAB_ORDER_MINUS_ONE = { tabIndex: -1, tabStop: false } as const;
const NO_MODIFIERS: KitModifiers = {
  shift: false,
  control: false,
  alt: false,
  platform: false,
};

function resolveTabOrder(
  part: EvaluatedPart<object, object>,
  explicitTabIndex: number | undefined,
  isNativeDisabled: boolean,
): { readonly tabIndex: number | null; readonly tabStop: boolean } {
  if (isNativeDisabled) {
    return TAB_ORDER_NONE;
  }
  if (explicitTabIndex !== undefined) {
    if (explicitTabIndex === 0) return TAB_ORDER_ZERO;
    if (explicitTabIndex === -1) return TAB_ORDER_MINUS_ONE;
    return { tabIndex: explicitTabIndex, tabStop: explicitTabIndex >= 0 };
  }
  if (part.focusMode === 'tab-stop') {
    return TAB_ORDER_ZERO;
  }
  if (part.focusMode === 'roving') {
    const attrTab = part.attrs.tabindex;
    if (attrTab === undefined || attrTab === '0') return TAB_ORDER_ZERO;
    if (attrTab === '-1') return TAB_ORDER_MINUS_ONE;
    const parsed = Number.parseInt(attrTab, 10);
    const idx = Number.isNaN(parsed) ? 0 : parsed;
    return { tabIndex: idx, tabStop: idx >= 0 };
  }
  return TAB_ORDER_NONE;
}

function applyAriaSemanticsToElement(
  el: NativeElement,
  part: EvaluatedPart<object, object>,
  isFocused: boolean,
  isDisabled: boolean,
): void {
  const attrs = part.attrs;
  if (typeof attrs['aria-label'] === 'string' && attrs['aria-label'].length > 0) {
    el.accessibility_label(attrs['aria-label']);
  }

  if (typeof attrs['aria-level'] === 'string') {
    const level = Number.parseInt(attrs['aria-level'], 10);
    if (!Number.isNaN(level) && level >= 1) {
      el.aria_level(level);
    }
  }

  if (isDisabled) {
    el.disabled(true);
  }

  if (attrs['aria-checked'] === 'true') {
    el.checked(true);
  } else if (attrs['aria-checked'] === 'false') {
    el.checked(false);
  } else if (attrs['aria-checked'] === 'mixed') {
    el.indeterminate(true);
  }

  if (attrs['aria-selected'] === 'true') {
    el.selected(true);
    el.aria_selected(true);
  } else if (attrs['aria-selected'] === 'false') {
    el.aria_selected(false);
  }

  if (attrs['aria-pressed'] === 'true') {
    el.pressed(true);
  } else if (attrs['aria-pressed'] === 'false') {
    el.pressed(false);
  }

  if (typeof attrs['aria-posinset'] === 'string' && typeof attrs['aria-setsize'] === 'string') {
    const pos = Number.parseInt(attrs['aria-posinset'], 10);
    const total = Number.parseInt(attrs['aria-setsize'], 10);
    if (!(Number.isNaN(pos) || Number.isNaN(total)) && pos >= 1 && total >= pos) {
      el.set_position(pos, total);
    }
  }

  if (part.focusMode === 'active-descendant' && isFocused) {
    el.aria_active_descendant();
  }
}

const EMPTY_SKIN_STATES: readonly SkinStateKey[] = [];

function pushUniqueState(list: SkinStateKey[], key: SkinStateKey): void {
  if (!list.includes(key)) {
    list.push(key);
  }
}

function deriveSkinStates(
  part: EvaluatedPart<object, object>,
  stateRecord: Readonly<Record<string, unknown>>,
  isFocused: boolean,
  extraStates: readonly SkinStateKey[] | undefined,
): readonly SkinStateKey[] {
  let states: SkinStateKey[] | null =
    extraStates !== undefined && extraStates.length > 0 ? [...extraStates] : null;
  const add = (key: SkinStateKey): void => {
    if (states === null) {
      states = [key];
    } else if (extraStates !== undefined && extraStates.length > 0) {
      pushUniqueState(states, key);
    } else {
      states.push(key);
    }
  };
  const attrs = part.attrs;

  if (stateRecord.iconOnly === true || attrs['data-icon-only'] !== undefined) {
    add('icon-only');
  }

  if (stateRecord.open === true || attrs['aria-expanded'] === 'true') {
    add('open');
  } else if (stateRecord.open === false || attrs['aria-expanded'] === 'false') {
    add('closed');
  }

  if (attrs['aria-checked'] === 'mixed' || stateRecord.indeterminate === true) {
    add('indeterminate');
  } else if (stateRecord.checked === true || attrs['aria-checked'] === 'true') {
    add('checked');
  } else if (stateRecord.checked === false || attrs['aria-checked'] === 'false') {
    add('unchecked');
  }

  if (
    stateRecord.selected === true ||
    attrs['aria-selected'] === 'true' ||
    attrs['data-selected'] !== undefined
  ) {
    add('selected');
  }
  if (stateRecord.pressed === true || attrs['aria-pressed'] === 'true') {
    add('pressed');
  }
  if (stateRecord.active === true) {
    add('active');
  }
  if (stateRecord.highlighted === true) {
    add('highlighted');
  }
  if (stateRecord.readOnly === true || attrs['aria-readonly'] === 'true') {
    add('readonly');
  }
  if (stateRecord.invalid === true || attrs['aria-invalid'] === 'true') {
    add('invalid');
  }
  if (stateRecord.pending === true || stateRecord.busy === true || attrs['aria-busy'] === 'true') {
    add('busy');
  }
  if (isFocused) {
    add('focused');
  }
  if (stateRecord.disabled === true || attrs['aria-disabled'] === 'true') {
    add('disabled');
  }

  return states ?? EMPTY_SKIN_STATES;
}

function wirePartEvents(
  el: NativeElement,
  instance: PartOwnerInstance,
  part: EvaluatedPart<object, object>,
  partAddress: string,
  host: KitHost | undefined,
  notifyOnActivation = false,
  windowDrag: boolean | 'over-presses' = false,
  passKeysTo?: KeysTarget,
): void {
  const stateRecord = part.state as Readonly<Record<string, unknown>>;
  const isNativeDisabled = stateRecord.disabled === true && part.attrs['aria-disabled'] !== 'true';
  const canTakeKeyboard =
    !isNativeDisabled &&
    (part.focusMode === 'tab-stop' || part.focusMode === 'roving' || part.focusMode === 'native');
  const canKeyboardActivate = part.hasPress && canTakeKeyboard;
  const isTextField = host?.getInputState(partAddress) !== undefined;
  const needsKeyHandler = part.onKeyDown !== undefined || canKeyboardActivate;

  if (part.hasPress) {
    const ptrDownFn = part.onPointerDown;
    const ptrUpFn = part.onPointerUp;
    onPressClick(
      el,
      partAddress,
      (clickEv: ClickEvent, cx: Context) => {
        if (part.focusMode !== undefined) {
          markHostFocusActivity(host);
          // Before the press: a text field that gets the keys takes over the text of the last drawing.
          if (passKeysTo === undefined) host?.focusPressedPart(partAddress, cx);
          else host?.passKeys(passKeysTo, cx);
          part.onFocus?.();
        }
        host?.recordInteraction(partAddress, 'pointer');
        const revBefore = instance.store.version();
        part.press({
          source: 'pointer',
          clickCount: clickEv.click_count,
          modifiers: toKitModifiers(clickEv.modifiers),
          stopPropagation: () => cx.stop_propagation(),
          context: cx,
        });
        notifyIfChangedOrPending(instance, revBefore, cx, notifyOnActivation, host);
      },
      {
        suppressNativeClick: () => consumeSuppressedKeyboardClick(partAddress),
        onMouseDown:
          ptrDownFn !== undefined || canKeyboardActivate
            ? (ev: MouseButtonEvent, cx: Context) => {
                if (canKeyboardActivate) clearSuppressedKeyboardClicks(partAddress);
                if (ptrDownFn !== undefined) {
                  const revBefore = instance.store.version();
                  ptrDownFn(toKitPointerButtonEvent(ev, cx));
                  notifyIfChangedOrPending(instance, revBefore, cx, false, host);
                }
              }
            : undefined,
        onMouseUp:
          ptrUpFn !== undefined && !windowDrag
            ? (ev: MouseButtonEvent, cx: Context) => {
                const revBefore = instance.store.version();
                ptrUpFn(toKitPointerButtonEvent(ev, cx));
                notifyIfChangedOrPending(instance, revBefore, cx, false, host);
              }
            : undefined,
      },
    );
  }

  if (needsKeyHandler) {
    el.on_key_down((keyEv: KeyEvent, cx: Context) => {
      clearClickGesture();
      if (canKeyboardActivate) {
        const alreadyHeld = armKeyboardActivationGuard(partAddress, keyEv);
        if (alreadyHeld === true) {
          cx.stop_propagation();
          return;
        }
      } else if (isTextField) {
        const key = canonicalKeyboardActivationKey(keyEv);
        if (key !== null && isHeldFromAnotherPart(key)) {
          cx.stop_propagation();
          return;
        }
      }

      const kitEv = toKitKeyEvent(keyEv, cx);
      const revBefore = instance.store.version();
      const prevFocusedKey = readInstanceFocusedKey(instance);
      const prevFocusedPart = host?.focusedPartAddress();
      let activated = false;

      part.onKeyDown?.(kitEv);

      if (
        !kitEv.isPropagationStopped() &&
        canKeyboardActivate &&
        shouldPressOnKey(part.role, keyEv)
      ) {
        cx.stop_propagation();
        if (keyEv.is_held !== true) {
          markHostFocusActivity(host);
          if (passKeysTo === undefined) host?.focusPart(partAddress, cx);
          else host?.passKeys(passKeysTo, cx);
          host?.recordInteraction(partAddress, 'keyboard');
          activated = true;
          part.press({
            source: 'keyboard',
            clickCount: 1,
            modifiers: kitEv.modifiers,
            stopPropagation: () => cx.stop_propagation(),
            context: cx,
          });
        }
      }

      const nextFocusedKey = readInstanceFocusedKey(instance);
      if (nextFocusedKey !== null && nextFocusedKey !== prevFocusedKey) {
        const movedAddress = formatPartAddress(part.instanceId, part.slot, nextFocusedKey);
        const ownParts = [prevFocusedPart, partAddress, movedAddress];
        HELD_KEYBOARD_ACTIVATIONS.delete(movedAddress);
        markHostFocusActivity(host);
        // A choice that closed its list has already given the focus back to the trigger.
        if (ownParts.includes(host?.focusedPartAddress())) host?.focusPart(movedAddress, cx);
        host?.recordInteraction(movedAddress, 'keyboard');
      }

      notifyIfChangedOrPending(
        instance,
        revBefore,
        cx,
        notifyOnActivation && (activated || kitEv.isPropagationStopped()),
        host,
      );
    });
  }

  if (part.onKeyUp !== undefined || canKeyboardActivate || isTextField) {
    const keyUpFn = part.onKeyUp;
    el.on_key_up((keyEv: KeyEvent, cx: Context) => {
      releaseHeldKeyboardActivation(keyEv.key, partAddress);
      if (keyUpFn !== undefined) {
        const revBefore = instance.store.version();
        keyUpFn(toKitKeyEvent(keyEv, cx));
        notifyIfChangedOrPending(instance, revBefore, cx, false, host);
      }
    });
  }

  if (!part.hasPress && (part.onPointerDown !== undefined || canKeyboardActivate)) {
    const ptrDownFn = part.onPointerDown;
    el.on_mouse_down('left', (ev: MouseButtonEvent, cx: Context) => {
      clearSuppressedKeyboardClicks(partAddress);
      if (ptrDownFn !== undefined) {
        // A part that answers keys takes them after a press, also when the press becomes a drag.
        // What stands around it does not hear the press, or it would take the keys back.
        if (canTakeKeyboard && part.focusMode === 'tab-stop' && part.onKeyDown !== undefined) {
          markHostFocusActivity(host);
          host?.focusPressedPart(partAddress, cx);
          host?.recordInteraction(partAddress, 'pointer');
          part.onFocus?.();
          cx.stop_propagation();
        }
        const revBefore = instance.store.version();
        ptrDownFn(toKitPointerButtonEvent(ev, cx));
        notifyIfChangedOrPending(instance, revBefore, cx, false, host);
      }
    });
  }

  if (part.onPointerUp !== undefined && (!part.hasPress || windowDrag)) {
    const ptrUpFn = part.onPointerUp;
    const up = (ev: MouseButtonEvent, cx: Context) => {
      if (windowDrag === true) clearClickGesture();
      const revBefore = instance.store.version();
      ptrUpFn(toKitPointerButtonEvent(ev, cx));
      notifyIfChangedOrPending(instance, revBefore, cx, false, host);
    };
    if (windowDrag) el.on_window_mouse_up('left', up);
    else el.on_mouse_up('left', up);
  }

  if (part.onPointerMove !== undefined) {
    const ptrMoveFn = part.onPointerMove;
    const move = (ev: MouseMoveEvent, cx: Context) => {
      const revBefore = instance.store.version();
      ptrMoveFn(toKitPointerMoveEvent(ev, cx));
      notifyIfChangedOrPending(instance, revBefore, cx);
    };
    if (windowDrag) el.on_window_mouse_move(move);
    else el.on_mouse_move(move);
  }

  if (part.onHoverChange !== undefined) {
    const hoverFn = part.onHoverChange;
    el.on_hover((hovered: boolean, cx: Context) => {
      const revBefore = instance.store.version();
      hoverFn(hovered);
      notifyIfChangedOrPending(instance, revBefore, cx);
    });
  }

  if (part.onWheel !== undefined) {
    const wheelFn = part.onWheel;
    el.on_scroll_wheel((ev: ScrollWheelEvent, cx: Context) => {
      const revBefore = instance.store.version();
      wheelFn(toKitWheelEvent(ev, cx));
      notifyIfChangedOrPending(instance, revBefore, cx);
    });
  }
}

function canonicalKeyboardActivationKey(keyEv: KeyEvent): CanonicalActivationKey | null {
  const normalized = keyEv.key.toLowerCase();
  if (normalized === 'space' || normalized === ' ') {
    return 'space';
  }
  if (normalized === 'enter' || normalized === 'return') {
    return 'enter';
  }
  return null;
}

function scheduleClickGuardCleanup(partAddress?: string): void {
  if (partAddress !== undefined) {
    const seq = SUPPRESSED_KEYBOARD_CLICKS.get(partAddress);
    if (seq === undefined) return;
    Promise.resolve()
      .then(() => {
        if (SUPPRESSED_KEYBOARD_CLICKS.get(partAddress) === seq) {
          SUPPRESSED_KEYBOARD_CLICKS.delete(partAddress);
        }
      })
      .catch(() => {});
    return;
  }
  const snapshot = new Map(SUPPRESSED_KEYBOARD_CLICKS);
  Promise.resolve()
    .then(() => {
      for (const [addr, seq] of snapshot) {
        if (SUPPRESSED_KEYBOARD_CLICKS.get(addr) === seq) {
          SUPPRESSED_KEYBOARD_CLICKS.delete(addr);
        }
      }
    })
    .catch(() => {});
}

function shouldPressOnKey(role: KitRole | undefined, keyEv: KeyEvent): boolean {
  const normalized = keyEv.key.toLowerCase();
  const isSpace = normalized === 'space' || normalized === ' ';
  const isEnter = normalized === 'enter' || normalized === 'return';
  if (role !== undefined && SPACE_ONLY_PRESS_ROLES.has(role)) {
    return isSpace;
  }
  return isSpace || isEnter;
}

function readInstanceFocusedKey(instance: PartOwnerInstance): string | null {
  const state = instance.getState() as Record<string, unknown>;
  if (typeof state.focusedKey === 'string') return state.focusedKey;
  if (typeof state.focusedValue === 'string') return state.focusedValue;
  return null;
}

// Controlled presses can update the parent without changing the local store version.
function notifyIfChangedOrPending(
  instance: PartOwnerInstance,
  revBefore: number,
  cx: Context,
  activated = false,
  host?: KitHost,
): void {
  const changedNow = instance.store.version() !== revBefore;
  const stateNow = instance.getState() as { pending?: unknown };
  if (stateNow.pending === true && typeof cx.spawn === 'function') {
    cx.spawn(async (asyncCx) => {
      await new Promise<void>((resolve) => {
        const unsub = instance.subscribe(() => {
          asyncCx.notify();
          if ((instance.getState() as { pending?: unknown }).pending !== true) {
            unsub();
            resolve();
          }
        });
      });
    });
  }
  // Herdr takes the keys from a focus handle that the next drawing does not tie to an element, so a
  // part that has just got them is drawn again even when nothing else about it changes.
  const gotKeys = host?.isFocusSyncPending() === true;
  if ((changedNow || activated || gotKeys) && typeof cx.notify === 'function') {
    host?.scheduleFocusSync(cx);
    cx.notify();
  }
}

function toKitPointerButtonEvent(ev: MouseButtonEvent, cx: Context): KitPointerEvent {
  return {
    button: ev.button,
    clickCount: ev.click_count,
    x: ev.position.x,
    y: ev.position.y,
    localX: ev.local_position?.x,
    localY: ev.local_position?.y,
    modifiers: toKitModifiers(ev.modifiers),
    stopPropagation: () => cx.stop_propagation(),
  };
}

function toKitPointerMoveEvent(ev: MouseMoveEvent, cx: Context): KitPointerEvent {
  return {
    button: ev.pressed_button,
    x: ev.position.x,
    y: ev.position.y,
    localX: ev.local_position.x,
    localY: ev.local_position.y,
    modifiers: toKitModifiers(ev.modifiers),
    stopPropagation: () => cx.stop_propagation(),
  };
}

function toKitWheelEvent(ev: ScrollWheelEvent, cx: Context): KitWheelEvent {
  return {
    deltaX: ev.delta.x,
    deltaY: ev.delta.y,
    x: ev.position.x,
    y: ev.position.y,
    localX: ev.local_position?.x,
    localY: ev.local_position?.y,
    modifiers: toKitModifiers(ev.modifiers),
    stopPropagation: () => cx.stop_propagation(),
  };
}
