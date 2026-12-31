/**
 * Declarative skin contract for `simian-herdr-ui`.
 *
 * Maps `(component, part, states, variant, tone, density, size)` to typed style
 * values resolved against `KitTokens`. Expresses box geometry, independent
 * compact/regular density metrics, compound state sets (`open` + `selected` +
 * `focused` + `disabled` + `busy`), per-side box borders and independent per-side
 * colored edge rules, reserved non-shifting inset focus frames, glyph tint and
 * state-driven orientation, pending indicators with reduced-motion static fallback,
 * solid and linear-gradient fills, gradient strokes, corner radii and chamfered
 * notches, glows, shadows, hover/active pseudo-states, native GPUI transitions,
 * springs, loops, and declarative vector path decorations.
 */

import type { Color } from 'gpui-kit';
import type { KitTokens } from './tokens.ts';

export type KitTone = 'neutral' | 'accent' | 'info' | 'success' | 'warning' | 'danger';
export type KitSize = 'xs' | 'sm' | 'md' | 'lg';
export type KitDensity = 'compact' | 'regular';

const SKIN_STATE_ORDER = [
  'icon-only',
  'closed',
  'open',
  'unchecked',
  'checked',
  'indeterminate',
  'selected',
  'readonly',
  'invalid',
  'busy',
  'highlighted',
  'active',
  'pressed',
  'disabled',
  'focused',
] as const;

export type SkinStateKey = (typeof SKIN_STATE_ORDER)[number];

export type SkinShadow = 'none' | '2xs' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
type SkinCursor = 'default' | 'pointer' | 'not-allowed';
export type SkinAlign = 'start' | 'center' | 'end' | 'stretch';
export type SkinJustify = 'start' | 'center' | 'end' | 'between' | 'around';
export type SkinCorner = 'top-left' | 'top-right' | 'bottom-right' | 'bottom-left';
type SkinMotionProperty = 'opacity' | 'width' | 'height' | 'left' | 'top';
type SkinMotionEasing = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out';
export type SkinCoordinate = number | `${number}%`;
export type SkinGlyphOrientation = 'right' | 'down' | 'left' | 'up';

export interface SkinBoxEdges {
  readonly x?: number | undefined;
  readonly y?: number | undefined;
  readonly top?: number | undefined;
  readonly right?: number | undefined;
  readonly bottom?: number | undefined;
  readonly left?: number | undefined;
}

export interface SkinEdgeRule {
  readonly width: number;
  readonly color: Color;
  readonly inset?: number | undefined;
}

export interface SkinEdgeRules {
  readonly top?: SkinEdgeRule | null | undefined;
  readonly right?: SkinEdgeRule | null | undefined;
  readonly bottom?: SkinEdgeRule | null | undefined;
  readonly left?: SkinEdgeRule | null | undefined;
}

interface SkinCornerRadii {
  readonly topLeft?: number | undefined;
  readonly topRight?: number | undefined;
  readonly bottomRight?: number | undefined;
  readonly bottomLeft?: number | undefined;
}

export interface SkinLinearGradient {
  readonly angle: number;
  readonly from: Color;
  readonly to: Color;
  readonly colorSpace?: 'srgb' | 'oklab' | undefined;
  readonly opacity?: number | undefined;
}

export interface SkinGradientStroke {
  readonly width: number;
  readonly gradient: SkinLinearGradient;
  readonly dashArray?: readonly number[] | undefined;
}

export interface SkinNotchSpec {
  readonly size: number;
  readonly corners?: readonly SkinCorner[] | undefined;
  readonly fill?: Color | SkinLinearGradient | undefined;
  readonly strokeColor?: Color | undefined;
  readonly strokeWidth?: number | undefined;
}

export interface SkinGlowSpec {
  readonly color: Color;
  readonly width: number;
  readonly inset?: number | undefined;
  readonly opacity?: number | undefined;
}

export interface SkinFocusRingSpec {
  readonly frameColor: Color;
  readonly frameWidth: number;
  readonly separatorColor?: Color | undefined;
  readonly separatorWidth?: number | undefined;
  /** Inset offset in px so outer selection rules remain visible outside the frame. */
  readonly inset?: number | undefined;
  /** Explicit corner radius (`0` for a square inset frame even on round controls). */
  readonly radius?: number | undefined;
}

interface SkinGlyphSpec {
  readonly color?: Color | undefined;
  readonly size?: number | undefined;
  readonly orientation?: SkinGlyphOrientation | undefined;
  readonly svgPath?: string | undefined;
  readonly text?: string | undefined;
  readonly strokeWidth?: number | undefined;
}

interface SkinPendingIndicatorSpec {
  readonly frames?: readonly string[] | undefined;
  readonly frameMs?: number | undefined;
  /** Non-animated mark rendered when `reducedMotion` is active. */
  readonly staticMark?: string | undefined;
  readonly svgPath?: string | undefined;
  readonly spinMs?: number | undefined;
  readonly size?: number | undefined;
  readonly color?: Color | undefined;
}

interface SkinTransitionSpec {
  readonly property: SkinMotionProperty;
  readonly duration: number;
  readonly delay?: number | undefined;
  readonly easing?: SkinMotionEasing | undefined;
}

interface SkinSpringSpec {
  readonly property: SkinMotionProperty;
  readonly response?: number | undefined;
  readonly damping?: number | undefined;
  readonly epsilon?: number | undefined;
}

interface SkinLoopSpec {
  readonly property: SkinMotionProperty;
  readonly from: number;
  readonly to: number;
  readonly period?: number | undefined;
  readonly easing?: SkinMotionEasing | undefined;
}

export interface SkinVectorDecoration {
  readonly kind: 'polygon' | 'polyline';
  readonly points: ReadonlyArray<readonly [SkinCoordinate, SkinCoordinate]>;
  readonly fill?: Color | SkinLinearGradient | undefined;
  readonly stroke?:
    | {
        readonly width: number;
        readonly paint: Color | SkinLinearGradient;
        readonly dashArray?: readonly number[] | undefined;
      }
    | undefined;
}

export interface SkinInteractivePatch {
  readonly bg?: Color | undefined;
  readonly borderColor?: Color | undefined;
  readonly borderWidth?: number | SkinBoxEdges | undefined;
  readonly textColor?: Color | undefined;
  readonly opacity?: number | undefined;
  readonly shadow?: SkinShadow | undefined;
}

export interface SkinPartStyle {
  readonly position?: 'relative' | 'absolute' | undefined;
  readonly width?: number | 'full' | 'auto' | undefined;
  readonly height?: number | 'full' | 'auto' | undefined;
  readonly minWidth?: number | undefined;
  readonly minHeight?: number | undefined;
  readonly maxWidth?: number | undefined;
  readonly maxHeight?: number | undefined;
  readonly padding?: number | SkinBoxEdges | undefined;
  readonly margin?: number | SkinBoxEdges | undefined;
  readonly gap?: number | undefined;
  readonly inset?: number | SkinBoxEdges | undefined;
  readonly flexGrow?: number | undefined;
  readonly flexShrink?: number | undefined;
  readonly alignItems?: SkinAlign | undefined;
  readonly justifyContent?: SkinJustify | undefined;
  readonly overflowHidden?: boolean | undefined;

  readonly bg?: Color | undefined;
  readonly gradient?: SkinLinearGradient | undefined;
  readonly borderWidth?: number | SkinBoxEdges | undefined;
  readonly borderColor?: Color | undefined;
  readonly borderStyle?: 'solid' | 'dashed' | undefined;
  /** Independent per-side colored stroke overlays without shifting layout. */
  readonly edgeRules?: SkinEdgeRules | null | undefined;
  /** Selection-only strokes, kept available for native fades in both directions. */
  readonly selectionEdges?: SkinEdgeRules | undefined;
  readonly gradientStroke?: SkinGradientStroke | undefined;
  readonly radius?: number | SkinCornerRadii | undefined;
  readonly notch?: SkinNotchSpec | undefined;

  readonly shadow?: SkinShadow | undefined;
  readonly glow?: SkinGlowSpec | undefined;
  readonly focusRing?: SkinFocusRingSpec | null | undefined;
  readonly glyph?: SkinGlyphSpec | null | undefined;
  readonly pendingIndicator?: SkinPendingIndicatorSpec | null | undefined;

  readonly textColor?: Color | undefined;
  readonly textSize?: number | undefined;
  /** Pixel line height (formatted as `${n}px` for GPUI) or explicit length string. */
  readonly lineHeight?: number | `${number}px` | undefined;
  readonly fontWeight?: number | undefined;
  readonly fontFamily?: string | undefined;
  readonly truncate?: boolean | 'end' | 'start' | undefined;
  readonly opacity?: number | undefined;
  readonly cursor?: SkinCursor | undefined;

  readonly hover?: SkinInteractivePatch | null | undefined;
  readonly active?: SkinInteractivePatch | null | undefined;

  readonly transitions?: readonly SkinTransitionSpec[] | undefined;
  readonly springs?: readonly SkinSpringSpec[] | undefined;
  readonly loops?: readonly SkinLoopSpec[] | undefined;
  readonly decorations?: readonly SkinVectorDecoration[] | undefined;
}

interface SkinCompoundStateRule {
  /** Every state in `all` must be active simultaneously for this rule to match. */
  readonly all: readonly SkinStateKey[];
  /** None of the states in `none` may be active when this rule matches. */
  readonly none?: readonly SkinStateKey[] | undefined;
  readonly variant?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly style: SkinPartStyle;
}

interface SkinPartRule {
  readonly base?: SkinPartStyle | undefined;
  readonly densities?: Readonly<Partial<Record<KitDensity, SkinPartStyle>>> | undefined;
  readonly sizes?: Readonly<Partial<Record<KitSize, SkinPartStyle>>> | undefined;
  readonly variants?: Readonly<Record<string, SkinPartStyle>> | undefined;
  readonly tones?: Readonly<Partial<Record<KitTone, SkinPartStyle>>> | undefined;
  /** Compound `variant:tone` overrides (for example `'solid:danger'`). */
  readonly compound?: Readonly<Record<string, SkinPartStyle>> | undefined;
  readonly states?: Readonly<Partial<Record<SkinStateKey, SkinPartStyle>>> | undefined;
  /** Compound `${variantOrToneOrDensity}:${state}` overrides (for example `'solid:checked'`). */
  readonly compoundStates?: Readonly<Record<string, SkinPartStyle>> | undefined;
  /** Multi-state set predicates (for example `['open', 'selected']` or `['checked', 'disabled']`). */
  readonly whenStates?: readonly SkinCompoundStateRule[] | undefined;
}

export type ComponentSkinParts = Readonly<Record<string, SkinPartRule>>;

type ComponentSkinFactory = (tokens: KitTokens) => ComponentSkinParts;

export interface KitSkin {
  readonly name: string;
  readonly components: Readonly<Record<string, ComponentSkinFactory>>;
  readonly fallback?: ComponentSkinFactory | undefined;
}

export interface SkinStyleQuery {
  readonly component: string;
  readonly part: string;
  readonly variant?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly density?: KitDensity | undefined;
  readonly size?: KitSize | undefined;
  readonly states?: ReadonlySet<SkinStateKey> | readonly SkinStateKey[] | undefined;
}

/**
 * Typed identity helper for defining a `KitSkin`.
 */
export function defineSkin(skin: KitSkin): KitSkin {
  return skin;
}

/**
 * Merges two `SkinPartStyle` records cleanly, allowing later specificity tiers
 * (density, size, variant, tone, compound, state, whenStates) to override earlier
 * fields and merge nested `hover`, `active`, `edgeRules`, `glyph`, and
 * `pendingIndicator` patches.
 */
export function mergeSkinPartStyle(
  base: SkinPartStyle,
  patch: SkinPartStyle | undefined,
): SkinPartStyle {
  if (patch === undefined) return base;
  const mergedHover =
    patch.hover === null
      ? undefined
      : patch.hover !== undefined
        ? { ...base.hover, ...patch.hover }
        : (base.hover ?? undefined);
  const mergedActive =
    patch.active === null
      ? undefined
      : patch.active !== undefined
        ? { ...base.active, ...patch.active }
        : (base.active ?? undefined);
  const mergedFocusRing =
    patch.focusRing === null
      ? undefined
      : patch.focusRing !== undefined
        ? patch.focusRing
        : (base.focusRing ?? undefined);
  const mergedEdgeRules =
    patch.edgeRules === null
      ? undefined
      : patch.edgeRules !== undefined
        ? { ...base.edgeRules, ...patch.edgeRules }
        : (base.edgeRules ?? undefined);
  const mergedGlyph =
    patch.glyph === null
      ? undefined
      : patch.glyph !== undefined
        ? { ...base.glyph, ...patch.glyph }
        : (base.glyph ?? undefined);
  const mergedPending =
    patch.pendingIndicator === null
      ? undefined
      : patch.pendingIndicator !== undefined
        ? { ...base.pendingIndicator, ...patch.pendingIndicator }
        : (base.pendingIndicator ?? undefined);

  return {
    ...base,
    ...patch,
    hover: mergedHover,
    active: mergedActive,
    focusRing: mergedFocusRing,
    edgeRules: mergedEdgeRules,
    glyph: mergedGlyph,
    pendingIndicator: mergedPending,
  };
}

/**
 * Resolves the concrete `SkinPartStyle` for `(component, part, states, variant, tone, density, size)`
 * against `skin` and `tokens`, falling back to `fallbackSkin` when `skin` does not
 * define a rule for the requested component or part.
 *
 * Memoizes both component part tables (`(skin, tokens) -> component -> ComponentSkinParts`)
 * and resolved query styles (`(skin, tokens) -> queryKey -> SkinPartStyle`) so repeated
 * controls resolve in O(1) without reconstructing skin factories on every frame.
 */
export function resolvePartStyle(
  skin: KitSkin,
  tokens: KitTokens,
  query: SkinStyleQuery,
  fallbackSkin?: KitSkin,
): SkinPartStyle {
  const queryCache = getResolvedStyleCache(skin, tokens, fallbackSkin);
  const stateMask = encodeSkinStateMask(query.states);
  const cacheKey = `${query.component}\0${query.part}\0${query.variant ?? ''}\0${query.tone ?? ''}\0${query.density ?? ''}\0${query.size ?? ''}\0${stateMask}`;
  const cached = queryCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const rule =
    findPartRule(skin, tokens, query.component, query.part) ??
    (fallbackSkin !== undefined
      ? findPartRule(fallbackSkin, tokens, query.component, query.part)
      : undefined) ??
    findFallbackRule(skin, tokens, query.part) ??
    (fallbackSkin !== undefined ? findFallbackRule(fallbackSkin, tokens, query.part) : undefined);

  if (rule === undefined) {
    queryCache.set(cacheKey, EMPTY_PART_STYLE);
    return EMPTY_PART_STYLE;
  }

  let acc: SkinPartStyle = rule.base ?? EMPTY_PART_STYLE;

  if (query.density !== undefined && rule.densities !== undefined) {
    acc = mergeSkinPartStyle(acc, rule.densities[query.density]);
  }
  if (query.size !== undefined && rule.sizes !== undefined) {
    acc = mergeSkinPartStyle(acc, rule.sizes[query.size]);
  }
  if (query.variant !== undefined && rule.variants !== undefined) {
    acc = mergeSkinPartStyle(acc, rule.variants[query.variant]);
  }
  if (query.tone !== undefined && rule.tones !== undefined) {
    acc = mergeSkinPartStyle(acc, rule.tones[query.tone]);
  }
  if (query.variant !== undefined && query.tone !== undefined && rule.compound !== undefined) {
    acc = mergeSkinPartStyle(acc, rule.compound[`${query.variant}:${query.tone}`]);
  }

  if (stateMask !== 0) {
    const activeSet = toSkinStateSet(query.states);
    for (const orderedState of SKIN_STATE_ORDER) {
      if (!activeSet.has(orderedState)) continue;
      if (rule.states !== undefined) {
        acc = mergeSkinPartStyle(acc, rule.states[orderedState]);
      }
      if (rule.compoundStates !== undefined) {
        if (query.density !== undefined) {
          acc = mergeSkinPartStyle(acc, rule.compoundStates[`${query.density}:${orderedState}`]);
        }
        if (query.size !== undefined) {
          acc = mergeSkinPartStyle(acc, rule.compoundStates[`${query.size}:${orderedState}`]);
        }
        if (query.variant !== undefined) {
          acc = mergeSkinPartStyle(acc, rule.compoundStates[`${query.variant}:${orderedState}`]);
        }
        if (query.tone !== undefined) {
          acc = mergeSkinPartStyle(acc, rule.compoundStates[`${query.tone}:${orderedState}`]);
        }
      }
    }

    if (rule.whenStates !== undefined) {
      for (const compoundRule of rule.whenStates) {
        if (matchesCompoundStateRule(compoundRule, activeSet, query)) {
          acc = mergeSkinPartStyle(acc, compoundRule.style);
        }
      }
    }

    // Disabled state suppresses hover and press interaction patches while retaining value and focus.
    if (activeSet.has('disabled')) {
      acc = {
        ...acc,
        hover: undefined,
        active: undefined,
      };
    }
  }

  const selectionEdges = rule.states?.selected?.edgeRules;
  if (selectionEdges) acc = { ...acc, selectionEdges };
  queryCache.set(cacheKey, acc);
  return acc;
}

const EMPTY_PART_STYLE: SkinPartStyle = {};
const EMPTY_STATE_SET: ReadonlySet<SkinStateKey> = new Set<SkinStateKey>();
const STATE_BIT_BY_NAME: Readonly<Record<SkinStateKey, number>> = {
  'icon-only': 1 << 0,
  closed: 1 << 1,
  open: 1 << 2,
  unchecked: 1 << 3,
  checked: 1 << 4,
  indeterminate: 1 << 5,
  selected: 1 << 6,
  readonly: 1 << 7,
  invalid: 1 << 8,
  busy: 1 << 9,
  highlighted: 1 << 10,
  active: 1 << 11,
  pressed: 1 << 12,
  disabled: 1 << 13,
  focused: 1 << 14,
};

const PART_TABLE_CACHE = new WeakMap<
  KitSkin,
  WeakMap<KitTokens, Map<string, ComponentSkinParts | null>>
>();
const FALLBACK_TABLE_CACHE = new WeakMap<KitSkin, WeakMap<KitTokens, ComponentSkinParts | null>>();
const NO_FALLBACK_SENTINEL: object = {};
const RESOLVED_STYLE_CACHE = new WeakMap<
  KitSkin,
  WeakMap<KitTokens, WeakMap<object, Map<string, SkinPartStyle>>>
>();

function encodeSkinStateMask(
  input: ReadonlySet<SkinStateKey> | readonly SkinStateKey[] | undefined,
): number {
  if (input === undefined) return 0;
  let mask = 0;
  if (Array.isArray(input)) {
    for (let i = 0; i < input.length; i += 1) {
      const key = input[i] as SkinStateKey | undefined;
      if (key !== undefined) {
        mask |= STATE_BIT_BY_NAME[key] ?? 0;
      }
    }
    return mask;
  }
  const setInput = input as ReadonlySet<SkinStateKey>;
  if (setInput.size === 0) return 0;
  for (const key of setInput) {
    mask |= STATE_BIT_BY_NAME[key] ?? 0;
  }
  return mask;
}

function getResolvedStyleCache(
  skin: KitSkin,
  tokens: KitTokens,
  fallbackSkin: KitSkin | undefined,
): Map<string, SkinPartStyle> {
  let byTokens = RESOLVED_STYLE_CACHE.get(skin);
  if (byTokens === undefined) {
    byTokens = new WeakMap<KitTokens, WeakMap<object, Map<string, SkinPartStyle>>>();
    RESOLVED_STYLE_CACHE.set(skin, byTokens);
  }
  let byFallback = byTokens.get(tokens);
  if (byFallback === undefined) {
    byFallback = new WeakMap<object, Map<string, SkinPartStyle>>();
    byTokens.set(tokens, byFallback);
  }
  const fbKey: object = fallbackSkin ?? NO_FALLBACK_SENTINEL;
  let map = byFallback.get(fbKey);
  if (map === undefined) {
    map = new Map<string, SkinPartStyle>();
    byFallback.set(fbKey, map);
  }
  return map;
}

function toSkinStateSet(
  input: ReadonlySet<SkinStateKey> | readonly SkinStateKey[] | undefined,
): ReadonlySet<SkinStateKey> {
  if (input === undefined) return EMPTY_STATE_SET;
  if (input instanceof Set) return input;
  return (input as readonly SkinStateKey[]).length === 0
    ? EMPTY_STATE_SET
    : new Set<SkinStateKey>(input);
}

function matchesCompoundStateRule(
  rule: SkinCompoundStateRule,
  activeSet: ReadonlySet<SkinStateKey>,
  query: SkinStyleQuery,
): boolean {
  if (rule.variant !== undefined && rule.variant !== query.variant) return false;
  if (rule.tone !== undefined && rule.tone !== query.tone) return false;
  if (rule.density !== undefined && rule.density !== query.density) return false;
  if (rule.size !== undefined && rule.size !== query.size) return false;
  for (const needed of rule.all) {
    if (!activeSet.has(needed)) return false;
  }
  if (rule.none !== undefined) {
    for (const excluded of rule.none) {
      if (activeSet.has(excluded)) return false;
    }
  }
  return true;
}

function findPartRule(
  skin: KitSkin,
  tokens: KitTokens,
  component: string,
  part: string,
): SkinPartRule | undefined {
  let byTokens = PART_TABLE_CACHE.get(skin);
  if (byTokens === undefined) {
    byTokens = new WeakMap<KitTokens, Map<string, ComponentSkinParts | null>>();
    PART_TABLE_CACHE.set(skin, byTokens);
  }
  let byComp = byTokens.get(tokens);
  if (byComp === undefined) {
    byComp = new Map<string, ComponentSkinParts | null>();
    byTokens.set(tokens, byComp);
  }
  let table = byComp.get(component);
  if (table === undefined) {
    const factory = skin.components[component];
    table = factory !== undefined ? factory(tokens) : null;
    byComp.set(component, table);
  }
  return table !== null ? table[part] : undefined;
}

function findFallbackRule(
  skin: KitSkin,
  tokens: KitTokens,
  part: string,
): SkinPartRule | undefined {
  if (skin.fallback === undefined) return undefined;
  let byTokens = FALLBACK_TABLE_CACHE.get(skin);
  if (byTokens === undefined) {
    byTokens = new WeakMap<KitTokens, ComponentSkinParts | null>();
    FALLBACK_TABLE_CACHE.set(skin, byTokens);
  }
  let table = byTokens.get(tokens);
  if (table === undefined) {
    table = skin.fallback(tokens);
    byTokens.set(tokens, table);
  }
  return table !== null ? table[part] : undefined;
}
