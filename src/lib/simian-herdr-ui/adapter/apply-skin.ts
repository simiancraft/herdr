/**
 * Applies a resolved `SkinPartStyle` onto a GPUI `NativeElement`, including
 * box dimensions, spacing, borders, corner radii, shadows, hover/active patches,
 * native transitions/springs/loops, inset focus frames, glows, gradients,
 * gradient strokes, chamfered notches, and custom vector path decorations.
 */

import {
  Background,
  type Color,
  div,
  type NativeElement,
  type Path,
  PathBuilder,
  svg,
} from 'gpui-kit';
import type {
  SkinAlign,
  SkinBoxEdges,
  SkinCoordinate,
  SkinCorner,
  SkinEdgeRule,
  SkinEdgeRules,
  SkinFocusRingSpec,
  SkinGlowSpec,
  SkinGlyphOrientation,
  SkinGradientStroke,
  SkinInteractivePatch,
  SkinJustify,
  SkinLinearGradient,
  SkinNotchSpec,
  SkinPartStyle,
  SkinShadow,
  SkinVectorDecoration,
} from '../skins/contract.ts';
import type { KitTokens } from '../skins/tokens.ts';

export interface ApplySkinOptions {
  readonly reducedMotion?: boolean | undefined;
  readonly selectionTokens?: KitTokens | undefined;
}

interface AmbientPaintWindow {
  readonly paint_path?: (path: Path, background: Background | Color) => NativeElement;
}

const ALL_CORNERS: readonly SkinCorner[] = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];

/**
 * Returns true when the current host exposes `window.paint_path` and `PathBuilder`.
 */
export function hasVectorPaintSupport(): boolean {
  const win = (globalThis as { window?: AmbientPaintWindow }).window;
  return typeof win?.paint_path === 'function' && typeof PathBuilder?.fill === 'function';
}

/**
 * Applies all style, motion, and overlay declarations of `style` onto `element`.
 */
export function applySkinStyle(
  element: NativeElement,
  style: SkinPartStyle,
  partDomId: string,
  options?: ApplySkinOptions,
): NativeElement {
  if (style.position === 'relative') {
    element.relative();
  } else if (style.position === 'absolute') {
    element.absolute();
  }
  applyDimensions(element, style);
  applyBoxSpacing(element, style);
  applyFlexAlignment(element, style);

  if (style.overflowHidden === true) {
    element.overflow_hidden();
  }
  if (style.bg !== undefined) {
    element.bg(style.bg);
  }

  applyBorders(element, style);
  applyRadius(element, style);
  applyShadow(element, style.shadow);
  applyTypography(element, style);
  applyCursor(element, style.cursor);

  if (style.hover !== undefined && style.hover !== null) {
    element.hover(getInteractivePatchCallback(style.hover));
  }

  if (style.active !== undefined && style.active !== null) {
    element.active(getInteractivePatchCallback(style.active));
  }

  applyMotion(element, style, options?.reducedMotion === true);
  applyVisualOverlays(
    element,
    style,
    partDomId,
    options?.reducedMotion ? undefined : options?.selectionTokens,
  );

  return element;
}

const DEFAULT_SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'] as const;
const DEFAULT_STATIC_BUSY_MARK = '…';
const DIRECTIONAL_CHEVRON_TEXT: Readonly<Record<SkinGlyphOrientation, string>> = {
  right: '▸',
  down: '▾',
  left: '◂',
  up: '▴',
};

/**
 * Renders a skin-controlled directional glyph (chevron or custom SVG/text)
 * respecting the resolved `glyph` tint, size, and state-driven orientation.
 * Because GPUI `svg()` has no static rotation transform, directional orientation
 * is drawn via vector `PathBuilder` strokes, state-keyed `svgPath`, or text glyphs.
 */
export function renderSkinGlyph(
  style: SkinPartStyle,
  fallbackOrientation: SkinGlyphOrientation = 'right',
): NativeElement | string {
  const spec = style.glyph ?? undefined;
  const orientation = spec?.orientation ?? fallbackOrientation;
  const tint = spec?.color ?? style.textColor;

  if (spec?.svgPath !== undefined) {
    const icon = svg(spec.svgPath);
    if (spec.size !== undefined) icon.size(spec.size);
    if (tint !== undefined) icon.text_color(tint);
    return icon;
  }

  const glyphText = spec?.text ?? DIRECTIONAL_CHEVRON_TEXT[orientation];
  if (tint !== undefined) {
    return div().text_color(tint).child(glyphText);
  }
  return glyphText;
}

/**
 * Renders a skin-controlled pending indicator, switching automatically to a
 * static mark when `reducedMotion` is enabled.
 */
export function renderSkinPendingIndicator(
  style: SkinPartStyle,
  tokens: KitTokens,
  reducedMotion = false,
): NativeElement {
  const spec = style.pendingIndicator ?? undefined;
  const tint = spec?.color ?? style.textColor ?? tokens.colors.accent;
  const size = spec?.size ?? tokens.control.iconSm;

  if (reducedMotion) {
    return div()
      .text_color(tint)
      .text_size(style.textSize ?? tokens.fontSize.xs)
      .child(spec?.staticMark ?? DEFAULT_STATIC_BUSY_MARK);
  }

  if (spec?.svgPath !== undefined) {
    return svg(spec.svgPath)
      .size(size)
      .text_color(tint)
      .spin(Math.max(100, spec.spinMs ?? tokens.motion.cycleMs));
  }

  const frames = spec?.frames ?? DEFAULT_SPINNER_FRAMES;
  const frameMs = Math.max(16, spec?.frameMs ?? tokens.motion.spinnerFrameMs);
  return div()
    .text_color(tint)
    .text_size(style.textSize ?? tokens.fontSize.xs)
    .frames([...frames], frameMs);
}

function applyDimensions(el: NativeElement, style: SkinPartStyle): void {
  if (style.width === 'full') el.w_full();
  else if (style.width === 'auto') el.w_auto();
  else if (typeof style.width === 'number') el.w(style.width);

  if (style.height === 'full') el.h_full();
  else if (style.height === 'auto') el.h_auto();
  else if (typeof style.height === 'number') el.h(style.height);

  if (style.minWidth !== undefined) el.min_w(style.minWidth);
  if (style.minHeight !== undefined) el.min_h(style.minHeight);
  if (style.maxWidth !== undefined) el.max_w(style.maxWidth);
  if (style.maxHeight !== undefined) el.max_h(style.maxHeight);
  if (style.flexGrow !== undefined) el.flex_grow(style.flexGrow);
  if (style.flexShrink !== undefined) el.flex_shrink(style.flexShrink);
}

function applyBoxSpacing(el: NativeElement, style: SkinPartStyle): void {
  if (typeof style.padding === 'number') {
    el.p(style.padding);
  } else if (style.padding !== undefined) {
    const p = style.padding;
    if (p.x !== undefined) el.px(p.x);
    if (p.y !== undefined) el.py(p.y);
    if (p.top !== undefined) el.pt(p.top);
    if (p.right !== undefined) el.pr(p.right);
    if (p.bottom !== undefined) el.pb(p.bottom);
    if (p.left !== undefined) el.pl(p.left);
  }

  if (typeof style.margin === 'number') {
    el.m(style.margin);
  } else if (style.margin !== undefined) {
    const m = style.margin;
    if (m.x !== undefined) el.mx(m.x);
    if (m.y !== undefined) el.my(m.y);
    if (m.top !== undefined) el.mt(m.top);
    if (m.right !== undefined) el.mr(m.right);
    if (m.bottom !== undefined) el.mb(m.bottom);
    if (m.left !== undefined) el.ml(m.left);
  }

  if (style.gap !== undefined) {
    el.gap(style.gap);
  }

  if (typeof style.inset === 'number') {
    el.inset(style.inset);
  } else if (style.inset !== undefined) {
    if (style.inset.top !== undefined) el.top(style.inset.top);
    if (style.inset.right !== undefined) el.right(style.inset.right);
    if (style.inset.bottom !== undefined) el.bottom(style.inset.bottom);
    if (style.inset.left !== undefined) el.left(style.inset.left);
  }
}

function applyFlexAlignment(el: NativeElement, style: SkinPartStyle): void {
  if (style.alignItems !== undefined) {
    applyAlign(el, style.alignItems);
  }
  if (style.justifyContent !== undefined) {
    applyJustify(el, style.justifyContent);
  }
}

function applyAlign(el: NativeElement, align: SkinAlign): void {
  switch (align) {
    case 'start':
      el.items_start();
      return;
    case 'center':
      el.items_center();
      return;
    case 'end':
      el.items_end();
      return;
    case 'stretch':
      el.items_stretch();
      return;
  }
}

function applyJustify(el: NativeElement, justify: SkinJustify): void {
  switch (justify) {
    case 'start':
      el.justify_start();
      return;
    case 'center':
      el.justify_center();
      return;
    case 'end':
      el.justify_end();
      return;
    case 'between':
      el.justify_between();
      return;
    case 'around':
      el.justify_around();
      return;
  }
}

function applyBorders(el: NativeElement, style: SkinPartStyle): void {
  applyBorderWidth(el, style.borderWidth);
  if (style.borderColor !== undefined) {
    el.border_color(style.borderColor);
  }
  if (style.borderStyle === 'dashed') {
    el.border_dashed();
  }
}

function applyBorderWidth(el: NativeElement, width: number | SkinBoxEdges | undefined): void {
  if (typeof width === 'number') {
    el.border(width);
    return;
  }
  if (width !== undefined) {
    if (width.x !== undefined) el.border_x(width.x);
    if (width.y !== undefined) el.border_y(width.y);
    if (width.top !== undefined) el.border_t(width.top);
    if (width.right !== undefined) el.border_r(width.right);
    if (width.bottom !== undefined) el.border_b(width.bottom);
    if (width.left !== undefined) el.border_l(width.left);
  }
}

function applyRadius(el: NativeElement, style: SkinPartStyle): void {
  if (typeof style.radius === 'number') {
    el.rounded(style.radius);
    return;
  }
  if (style.radius !== undefined) {
    if (style.radius.topLeft !== undefined) el.rounded_tl(style.radius.topLeft);
    if (style.radius.topRight !== undefined) el.rounded_tr(style.radius.topRight);
    if (style.radius.bottomRight !== undefined) el.rounded_br(style.radius.bottomRight);
    if (style.radius.bottomLeft !== undefined) el.rounded_bl(style.radius.bottomLeft);
  }
}

function applyShadow(el: NativeElement, shadow: SkinShadow | undefined): void {
  if (shadow === undefined) return;
  switch (shadow) {
    case 'none':
      el.shadow_none();
      return;
    case '2xs':
      el.shadow_2xs();
      return;
    case 'xs':
      el.shadow_xs();
      return;
    case 'sm':
      el.shadow_sm();
      return;
    case 'md':
      el.shadow_md();
      return;
    case 'lg':
      el.shadow_lg();
      return;
    case 'xl':
      el.shadow_xl();
      return;
    case '2xl':
      el.shadow_2xl();
      return;
  }
}

function applyTypography(el: NativeElement, style: SkinPartStyle): void {
  if (style.textColor !== undefined) el.text_color(style.textColor);
  if (style.textSize !== undefined) el.text_size(style.textSize);
  if (style.lineHeight !== undefined) {
    // GPUI treats bare numbers in `line_height(n)` as multipliers; pixel tokens use `${n}px`.
    const formattedLineHeight: `${number}px` =
      typeof style.lineHeight === 'number' ? `${style.lineHeight}px` : style.lineHeight;
    el.line_height(formattedLineHeight);
  }
  if (style.fontWeight !== undefined) el.font_weight(style.fontWeight);
  if (style.fontFamily !== undefined) el.font_family(style.fontFamily);
  if (style.truncate === 'start') {
    el.text_ellipsis_start();
  } else if (style.truncate === true || style.truncate === 'end') {
    el.truncate();
  }
  if (style.opacity !== undefined) el.opacity(style.opacity);
}

function applyCursor(
  el: NativeElement,
  cursor: 'default' | 'pointer' | 'not-allowed' | undefined,
): void {
  if (cursor === undefined) return;
  switch (cursor) {
    case 'pointer':
      el.cursor_pointer();
      return;
    case 'default':
      el.cursor_default();
      return;
    case 'not-allowed':
      el.cursor_not_allowed();
      return;
  }
}

const INTERACTIVE_PATCH_CALLBACKS = new WeakMap<
  SkinInteractivePatch,
  (el: NativeElement) => NativeElement
>();

function getInteractivePatchCallback(
  patch: SkinInteractivePatch,
): (el: NativeElement) => NativeElement {
  let fn = INTERACTIVE_PATCH_CALLBACKS.get(patch);
  if (fn === undefined) {
    fn = (el: NativeElement) => {
      applyInteractivePatch(el, patch);
      return el;
    };
    INTERACTIVE_PATCH_CALLBACKS.set(patch, fn);
  }
  return fn;
}

function applyInteractivePatch(el: NativeElement, patch: SkinInteractivePatch): void {
  if (patch.bg !== undefined) el.bg(patch.bg);
  if (patch.borderWidth !== undefined) applyBorderWidth(el, patch.borderWidth);
  if (patch.borderColor !== undefined) el.border_color(patch.borderColor);
  if (patch.textColor !== undefined) el.text_color(patch.textColor);
  if (patch.opacity !== undefined) el.opacity(patch.opacity);
  applyShadow(el, patch.shadow);
}

function applyMotion(el: NativeElement, style: SkinPartStyle, reducedMotion: boolean): void {
  if (reducedMotion) return;
  if (style.transitions !== undefined) {
    for (const tr of style.transitions) {
      el.transition(tr.property, {
        duration: tr.duration,
        ...(tr.delay !== undefined ? { delay: tr.delay } : {}),
        ...(tr.easing !== undefined ? { easing: tr.easing } : {}),
      });
    }
  }
  if (style.springs !== undefined) {
    for (const sp of style.springs) {
      el.spring(sp.property, {
        ...(sp.response !== undefined ? { response: sp.response } : {}),
        ...(sp.damping !== undefined ? { damping: sp.damping } : {}),
        ...(sp.epsilon !== undefined ? { epsilon: sp.epsilon } : {}),
      });
    }
  }
  if (style.loops !== undefined) {
    for (const lp of style.loops) {
      el.loop(lp.property, {
        from: lp.from,
        to: lp.to,
        ...(lp.period !== undefined ? { period: lp.period } : {}),
        ...(lp.easing !== undefined ? { easing: lp.easing } : {}),
      });
    }
  }
}

function applyVisualOverlays(
  el: NativeElement,
  style: SkinPartStyle,
  partDomId: string,
  selectionTokens?: KitTokens,
): void {
  const selection = selectionTokens === undefined ? undefined : style.selectionEdges;
  const hasEdgeRules =
    style.edgeRules !== undefined &&
    style.edgeRules !== null &&
    Boolean(
      style.edgeRules.top ||
        style.edgeRules.right ||
        style.edgeRules.bottom ||
        style.edgeRules.left,
    );
  const needsRelative =
    style.gradient !== undefined ||
    style.gradientStroke !== undefined ||
    hasEdgeRules ||
    selection !== undefined ||
    style.notch !== undefined ||
    style.glow !== undefined ||
    (style.focusRing !== undefined && style.focusRing !== null) ||
    (style.decorations !== undefined && style.decorations.length > 0);

  if (!needsRelative) return;
  el.relative();

  if (style.gradient !== undefined) {
    const painted = paintFullBoxFill(style.gradient);
    if (painted !== null) {
      el.child(div().id(`${partDomId}-gradient`).absolute().inset_0().child(painted));
    }
  }

  if (style.gradientStroke !== undefined) {
    const strokeNode = paintGradientStroke(style.gradientStroke);
    if (strokeNode !== null) {
      el.child(div().id(`${partDomId}-gradient-stroke`).absolute().inset_0().child(strokeNode));
    }
  }

  if (hasEdgeRules || selection) {
    appendEdgeRuleOverlays(el, style.edgeRules, partDomId, selection, selectionTokens);
  }

  if (style.notch !== undefined) {
    const notchLayer = buildNotchOverlay(style.notch, `${partDomId}-notch`);
    if (notchLayer !== null) {
      el.child(notchLayer);
    }
  }

  if (style.decorations !== undefined) {
    for (let i = 0; i < style.decorations.length; i += 1) {
      const dec = style.decorations[i];
      if (dec === undefined) continue;
      const decNode = paintVectorDecoration(dec, `${partDomId}-dec-${i}`);
      if (decNode !== null) {
        el.child(decNode);
      }
    }
  }

  if (style.glow !== undefined) {
    el.child(buildGlowOverlay(style.glow, `${partDomId}-glow`));
  }

  if (style.focusRing !== undefined && style.focusRing !== null) {
    el.child(buildFocusRingOverlay(style.focusRing, `${partDomId}-focus-ring`));
  }
}

const EDGE_SIDES = ['top', 'right', 'bottom', 'left'] as const;

function appendEdgeRuleOverlays(
  el: NativeElement,
  edges: SkinEdgeRules | null | undefined,
  partDomId: string,
  selection?: SkinEdgeRules,
  tokens?: KitTokens,
): void {
  for (const side of EDGE_SIDES) {
    const active = edges?.[side];
    const rule = active ?? selection?.[side];
    if (!rule) continue;
    const bar = buildSingleEdgeOverlay(rule, side, `${partDomId}-edge-${side}`);
    if (selection?.[side] && tokens) {
      bar
        .opacity(active ? tokens.opacity.full : tokens.opacity.transparent)
        .transition('opacity', { duration: tokens.motion.fastMs, easing: 'ease-out' });
    }
    el.child(bar);
  }
}

function buildSingleEdgeOverlay(
  rule: SkinEdgeRule,
  side: 'top' | 'right' | 'bottom' | 'left',
  overlayId: string,
): NativeElement {
  const offset = rule.inset ?? 0;
  const bar = div().id(overlayId).absolute().bg(rule.color);
  switch (side) {
    case 'top':
      return bar.top(offset).left(offset).right(offset).h(rule.width);
    case 'bottom':
      return bar.bottom(offset).left(offset).right(offset).h(rule.width);
    case 'left':
      return bar.left(offset).top(offset).bottom(offset).w(rule.width);
    case 'right':
      return bar.right(offset).top(offset).bottom(offset).w(rule.width);
  }
}

function buildGlowOverlay(glow: SkinGlowSpec, overlayId: string): NativeElement {
  const layer = div().id(overlayId).absolute().border(glow.width).border_color(glow.color);
  if (glow.inset !== undefined) {
    layer.inset(glow.inset);
  } else {
    layer.inset_0();
  }
  if (glow.opacity !== undefined) {
    layer.opacity(glow.opacity);
  }
  return layer;
}

function buildFocusRingOverlay(ring: SkinFocusRingSpec, overlayId: string): NativeElement {
  const outer = div()
    .id(overlayId)
    .absolute()
    .border(ring.frameWidth)
    .border_color(ring.frameColor);
  if (ring.inset !== undefined) {
    outer.inset(ring.inset);
  } else {
    outer.inset_0();
  }
  if (ring.radius !== undefined) {
    outer.rounded(ring.radius);
  }
  if (ring.separatorColor !== undefined && ring.separatorWidth !== undefined) {
    const inner = div().size_full().border(ring.separatorWidth).border_color(ring.separatorColor);
    if (ring.radius !== undefined) {
      inner.rounded(Math.max(0, ring.radius - ring.frameWidth));
    }
    outer.child(inner);
  }
  return outer;
}

function resolvePaintBackground(paint: Color | SkinLinearGradient): Background | Color {
  if (typeof paint === 'string') {
    return paint;
  }
  if (typeof Background?.linear_gradient !== 'function') {
    return paint.from;
  }
  let bg = Background.linear_gradient(paint.angle, paint.from, paint.to);
  if (paint.colorSpace !== undefined) {
    bg = bg.color_space(paint.colorSpace);
  }
  if (paint.opacity !== undefined) {
    bg = bg.opacity(paint.opacity);
  }
  return bg;
}

function paintPathWithHost(path: Path, paint: Color | SkinLinearGradient): NativeElement | null {
  const win = (globalThis as { window?: AmbientPaintWindow }).window;
  if (typeof win?.paint_path !== 'function') return null;
  return win.paint_path(path, resolvePaintBackground(paint));
}

function paintFullBoxFill(gradient: SkinLinearGradient): NativeElement | null {
  if (!hasVectorPaintSupport()) return null;
  const rectPoints: ReadonlyArray<readonly [SkinCoordinate, SkinCoordinate]> = [
    ['0%', '0%'],
    ['100%', '0%'],
    ['100%', '100%'],
    ['0%', '100%'],
  ];
  const builder = PathBuilder.fill();
  if (typeof builder.add_polygon === 'function') {
    builder.add_polygon(rectPoints, true);
  } else {
    tracePoints(builder, rectPoints, true);
  }
  return paintPathWithHost(builder.build(), gradient);
}

function paintGradientStroke(spec: SkinGradientStroke): NativeElement | null {
  if (!hasVectorPaintSupport()) return null;
  const rectPoints: ReadonlyArray<readonly [SkinCoordinate, SkinCoordinate]> = [
    ['0%', '0%'],
    ['100%', '0%'],
    ['100%', '100%'],
    ['0%', '100%'],
  ];
  const builder = PathBuilder.stroke(spec.width);
  if (spec.dashArray !== undefined && spec.dashArray.length > 0) {
    builder.dash_array(spec.dashArray);
  }
  if (typeof builder.add_polygon === 'function') {
    builder.add_polygon(rectPoints, true);
  } else {
    tracePoints(builder, rectPoints, true);
  }
  return paintPathWithHost(builder.build(), spec.gradient);
}

function buildNotchOverlay(spec: SkinNotchSpec, overlayId: string): NativeElement | null {
  if (!hasVectorPaintSupport()) return null;
  const corners = new Set<SkinCorner>(spec.corners ?? ALL_CORNERS);
  const cut = spec.size;
  const polygon: Array<readonly [SkinCoordinate, SkinCoordinate]> = [];

  if (corners.has('top-left')) {
    polygon.push([0, cut], [cut, 0]);
  } else {
    polygon.push([0, 0]);
  }

  if (corners.has('top-right')) {
    polygon.push(['100%', 0], ['100%', cut]);
  } else {
    polygon.push(['100%', 0]);
  }

  if (corners.has('bottom-right')) {
    polygon.push(['100%', '100%']);
  } else {
    polygon.push(['100%', '100%']);
  }

  if (corners.has('bottom-left')) {
    polygon.push([cut, '100%'], [0, '100%']);
  } else {
    polygon.push([0, '100%']);
  }

  const wrapper = div().id(overlayId).absolute().inset_0();
  let added = false;

  if (spec.fill !== undefined) {
    const fillBuilder = PathBuilder.fill();
    tracePoints(fillBuilder, polygon, true);
    const fillNode = paintPathWithHost(fillBuilder.build(), spec.fill);
    if (fillNode !== null) {
      wrapper.child(fillNode);
      added = true;
    }
  }

  if (spec.strokeColor !== undefined && (spec.strokeWidth ?? 0) > 0) {
    const strokeBuilder = PathBuilder.stroke(spec.strokeWidth ?? 1);
    tracePoints(strokeBuilder, polygon, true);
    const strokeNode = paintPathWithHost(strokeBuilder.build(), spec.strokeColor);
    if (strokeNode !== null) {
      wrapper.child(strokeNode);
      added = true;
    }
  }

  return added ? wrapper : null;
}

function paintVectorDecoration(dec: SkinVectorDecoration, overlayId: string): NativeElement | null {
  if (!hasVectorPaintSupport() || dec.points.length < 2) return null;
  const closed = dec.kind === 'polygon';
  const wrapper = div().id(overlayId).absolute().inset_0();
  let added = false;

  if (dec.fill !== undefined && closed) {
    const fillBuilder = PathBuilder.fill();
    tracePoints(fillBuilder, dec.points, true);
    const node = paintPathWithHost(fillBuilder.build(), dec.fill);
    if (node !== null) {
      wrapper.child(node);
      added = true;
    }
  }

  if (dec.stroke !== undefined) {
    const strokeBuilder = PathBuilder.stroke(dec.stroke.width);
    if (dec.stroke.dashArray !== undefined && dec.stroke.dashArray.length > 0) {
      strokeBuilder.dash_array(dec.stroke.dashArray);
    }
    tracePoints(strokeBuilder, dec.points, closed);
    const node = paintPathWithHost(strokeBuilder.build(), dec.stroke.paint);
    if (node !== null) {
      wrapper.child(node);
      added = true;
    }
  }

  return added ? wrapper : null;
}

function tracePoints(
  builder: PathBuilder,
  points: ReadonlyArray<readonly [SkinCoordinate, SkinCoordinate]>,
  closed: boolean,
): void {
  if (typeof builder.add_polygon === 'function' && closed) {
    builder.add_polygon(points, true);
    return;
  }
  const first = points[0];
  if (first === undefined) return;
  builder.move_to(first[0], first[1]);
  for (let i = 1; i < points.length; i += 1) {
    const pt = points[i];
    if (pt !== undefined) {
      builder.line_to(pt[0], pt[1]);
    }
  }
  if (closed) {
    builder.close();
  }
}
