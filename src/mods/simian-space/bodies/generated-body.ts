/**
 * Tier-2 domain primitive: renders a computed-pixel celestial body (planet or moon) from a
 * `GeneratedBodySpec` and pre-generated PNG paths.
 *
 * Layer order:
 *   1. Back planetary ring (when `spec.rings`)
 *   2. Surface sphere PNG (with optional native glow pulse)
 *   3. Cumulus cloud PNG (opacity driven by `contextShare`, optional native transition)
 *   4. Overcast cloud PNG (fades in above ~50% context so 1.0 hides surface while preserving rim)
 *   5. "Not reported" vector cues (dashed equatorial band for context, dashed caliper for model size)
 *   6. Front planetary ring (occludes body and clouds)
 */

import { div, image, type NativeElement, PathBuilder } from 'gpui-kit';
import {
  cloudOpacities,
  effectiveDiameterPx,
  type GeneratedBodyPixelPaths,
  type GeneratedBodySpec,
  RING_WIDTH_FRAC,
  SPHERE_RADIUS_FRAC,
} from '../model/body/spec.ts';
import { OPACITY, RULE, SPACE, TEXT_SIZE, type UiTokens } from '../ui/tokens.ts';

export interface GeneratedBodyOptions {
  readonly pixels: GeneratedBodyPixelPaths | null;
  readonly failureReason?: string | null;
  readonly animateClouds?: boolean;
  readonly pulseGlow?: boolean;
  readonly id?: string;
}

/** Renders a runtime-generated planet or moon from computed-pixel PNG layers. */
export function generatedBody(
  t: UiTokens,
  spec: GeneratedBodySpec,
  options: GeneratedBodyOptions,
): NativeElement {
  const slot = spec.size;
  const failure = options.failureReason ?? null;
  if (failure !== null && failure.length > 0) {
    return buildFailureBody(t, slot, failure, options.id);
  }
  const px = options.pixels;
  if (px === null) {
    return div()
      .when(options.id !== undefined, (el) => el.id(options.id ?? ''))
      .w(slot)
      .h(slot)
      .rounded_full()
      .bg(t.cardBg)
      .border(RULE.hairline)
      .border_color(t.hairline);
  }

  const diameter = effectiveDiameterPx(spec);
  const inset = Math.round((slot - diameter) * 0.5);
  const ringW = Math.round(diameter * RING_WIDTH_FRAC);
  const ringLeft = Math.round((slot - ringW) * 0.5);
  const clouds = cloudOpacities(spec.contextShare);
  const animateClouds = options.animateClouds === true;
  const pulseGlow = options.pulseGlow === true;

  const layers: NativeElement[] = [];

  if (spec.rings && px.ringBack !== null) {
    layers.push(image(px.ringBack).w(ringW).h(diameter).absolute().left(ringLeft).top(inset));
  }

  const surfaceEl = image(px.surface).w(diameter).h(diameter).absolute().left(inset).top(inset);
  layers.push(
    pulseGlow
      ? surfaceEl.loop('opacity', {
          from: 0.88,
          to: OPACITY.full,
          period: 2600,
          easing: 'ease-in-out',
        })
      : surfaceEl,
  );

  if (clouds.cumulusOpacity > 0.005 || animateClouds) {
    let cumulusEl = image(px.cumulus)
      .w(diameter)
      .h(diameter)
      .absolute()
      .left(inset)
      .top(inset)
      .opacity(clouds.cumulusOpacity);
    if (animateClouds) {
      cumulusEl = cumulusEl.transition('opacity', { duration: 280, easing: 'ease-out' });
    }
    layers.push(cumulusEl);
  }

  if (clouds.overcastOpacity > 0.005 || animateClouds) {
    let overcastEl = image(px.overcast)
      .w(diameter)
      .h(diameter)
      .absolute()
      .left(inset)
      .top(inset)
      .opacity(clouds.overcastOpacity);
    if (animateClouds) {
      overcastEl = overcastEl.transition('opacity', { duration: 280, easing: 'ease-out' });
    }
    layers.push(overcastEl);
  }

  layers.push(...buildNotReportedOverlays(t, slot, diameter, spec));

  if (spec.rings && px.ringFront !== null) {
    layers.push(image(px.ringFront).w(ringW).h(diameter).absolute().left(ringLeft).top(inset));
  }

  return div()
    .when(options.id !== undefined, (el) => el.id(options.id ?? ''))
    .relative()
    .w(slot)
    .h(slot)
    .children(layers);
}

function buildFailureBody(t: UiTokens, slot: number, reason: string, id?: string): NativeElement {
  const paint = globalThis.window.paint_path.bind(globalThis.window);
  const cx = slot * 0.5;
  const cy = slot * 0.5;
  const r = Math.max(4, slot * SPHERE_RADIUS_FRAC);
  const layers: NativeElement[] = [];

  if (slot >= 32) {
    const dash = Math.max(2, Math.round(r * 0.18));
    const ring = PathBuilder.stroke(Math.max(1.2, r * 0.055))
      .dash_array([dash, dash * 0.8])
      .move_to(cx - r, cy)
      .arc_to(r, r, 0, true, true, cx + r, cy)
      .arc_to(r, r, 0, true, true, cx - r, cy)
      .close()
      .build();
    layers.push(paint(ring, t.error).absolute().inset_0().opacity(OPACITY.ringLegendFront));
  }

  const glyphSize = slot >= 96 ? TEXT_SIZE.titleMd : slot >= 32 ? TEXT_SIZE.body : TEXT_SIZE.mini;
  const centerBox = div()
    .absolute()
    .inset_0()
    .flex()
    .flex_col()
    .items_center()
    .justify_center()
    .gap(SPACE.s2)
    .child(div().text_size(glyphSize).font_semibold().text_color(t.error).child('×'))
    .when(slot >= 96, (el) =>
      el.child(
        div().text_size(TEXT_SIZE.mini).font_medium().text_color(t.error).child('Render failed'),
      ),
    );
  layers.push(centerBox);

  return div()
    .when(id !== undefined, (el) => el.id(id ?? ''))
    .relative()
    .w(slot)
    .h(slot)
    .rounded_full()
    .bg(t.errorFill)
    .border(RULE.hairline)
    .border_color(t.error)
    .tooltip(reason)
    .children(layers);
}

function buildNotReportedOverlays(
  t: UiTokens,
  slot: number,
  diameter: number,
  spec: GeneratedBodySpec,
): NativeElement[] {
  const overlays: NativeElement[] = [];
  const paint = globalThis.window.paint_path.bind(globalThis.window);
  const cx = slot * 0.5;
  const cy = slot * 0.5;
  const r = diameter * SPHERE_RADIUS_FRAC;

  if (spec.contextShare === null) {
    const dash = Math.max(2, Math.round(r * 0.2));
    const eqPath = PathBuilder.stroke(Math.max(1.2, r * 0.055))
      .dash_array([dash, dash * 0.8])
      .move_to(cx - r * 0.92, cy)
      .arc_to(r * 0.92, r * 0.34, 0, false, false, cx + r * 0.92, cy)
      .build();
    overlays.push(paint(eqPath, t.blocked).absolute().inset_0().opacity(OPACITY.ringFront));
  }

  if (spec.modelSize === null) {
    const dash = Math.max(2, Math.round(r * 0.16));
    const caliperR = r * 1.12;
    const caliper = PathBuilder.stroke(Math.max(1, r * 0.04))
      .dash_array([dash, dash * 0.9])
      .move_to(cx - caliperR, cy)
      .arc_to(caliperR, caliperR, 0, true, true, cx + caliperR, cy)
      .arc_to(caliperR, caliperR, 0, true, true, cx - caliperR, cy)
      .close()
      .build();
    overlays.push(paint(caliper, t.textDim).absolute().inset_0().opacity(OPACITY.caliperCue));
  }

  return overlays;
}
