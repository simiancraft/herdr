/**
 * Orthogonal factory route connector paint pass batched by semantic color so each
 * color group paints in one native `paint_path` layer rather than one element per edge.
 */

import { type Color, type NativeElement, PathBuilder } from 'gpui-kit';
import type { DiagramEdge } from '../../../model/factory/routes.ts';
import type { DiagramRoute } from '../../../model/geometry.ts';
import type { Phase } from '../../../model/types.ts';
import type { UiTokens } from '../../../ui/tokens.ts';

const CONNECTOR_STROKE_W = 1.5;
const ARROW_LEN = 6;
const ARROW_HALF_W = 4;
const REWORK_DASH_PATTERN: readonly number[] = [6, 4];

/**
 * Draws all orthogonal factory connectors batched by semantic color.
 */
export function renderDiagramConnectors(
  t: UiTokens,
  routes: readonly DiagramRoute[],
  edgeByKey: ReadonlyMap<string, DiagramEdge>,
  phaseById: ReadonlyMap<string, Phase>,
  focused: boolean,
): NativeElement[] {
  const solidByColor = new Map<Color, DiagramRoute[]>();
  const dashedByColor = new Map<Color, DiagramRoute[]>();

  for (const route of routes) {
    const edge = edgeByKey.get(`${route.from}->${route.to}`);
    const color = routeColor(t, route, edge, phaseById, focused);
    const targetMap = edge?.rework === true ? dashedByColor : solidByColor;
    const bucket = targetMap.get(color);
    if (bucket !== undefined) {
      bucket.push(route);
    } else {
      targetMap.set(color, [route]);
    }
  }

  return [...paintSolidGroups(solidByColor), ...paintDashedGroups(dashedByColor)];
}

function routeColor(
  t: UiTokens,
  route: DiagramRoute,
  edge: DiagramEdge | undefined,
  phaseById: ReadonlyMap<string, Phase>,
  focused: boolean,
): Color {
  if (edge?.subdued === true) {
    return t.textDim;
  }
  if (focused) {
    return t.cyan;
  }
  const fromPhase = phaseById.get(route.from);
  const toPhase = phaseById.get(route.to);
  const involvesDeadLetters =
    route.from === 'phase-dead-letters' ||
    route.to === 'phase-dead-letters' ||
    route.from === 'phase-dlq' ||
    route.to === 'phase-dlq';
  if (involvesDeadLetters) {
    return t.discrepancy;
  }
  const involvesHoldOrDecision =
    route.from === 'phase-human' ||
    route.to === 'phase-human' ||
    route.from === 'phase-waits' ||
    route.to === 'phase-waits' ||
    route.from === 'phase-parked' ||
    route.to === 'phase-parked' ||
    fromPhase?.column === 'decisions' ||
    toPhase?.column === 'decisions';
  if (involvesHoldOrDecision) {
    return t.decision;
  }
  return t.cyanMuted;
}

function appendRouteSegment(
  linePath: ReturnType<typeof PathBuilder.stroke>,
  arrowPath: ReturnType<typeof PathBuilder.stroke>,
  route: DiagramRoute,
): boolean {
  const first = route.points[0];
  const end = route.points.at(-1);
  const prior = route.points.at(-2);
  if (!(first && end && prior)) return false;

  linePath.move_to(first[0], first[1]);
  for (const [x, y] of route.points.slice(1)) {
    linePath.line_to(x, y);
  }
  const [x, y] = end;
  const dx = Math.sign(x - prior[0]);
  const dy = Math.sign(y - prior[1]);
  arrowPath
    .move_to(x - dx * ARROW_LEN + dy * ARROW_HALF_W, y - dy * ARROW_LEN + dx * ARROW_HALF_W)
    .line_to(x, y)
    .line_to(x - dx * ARROW_LEN - dy * ARROW_HALF_W, y - dy * ARROW_LEN - dx * ARROW_HALF_W);
  return true;
}

function paintSolidGroups(
  solidByColor: ReadonlyMap<Color, readonly DiagramRoute[]>,
): NativeElement[] {
  const layers: NativeElement[] = [];
  for (const [color, group] of solidByColor.entries()) {
    const path = PathBuilder.stroke(CONNECTOR_STROKE_W);
    let hasSegment = false;
    for (const route of group) {
      if (appendRouteSegment(path, path, route)) {
        hasSegment = true;
      }
    }
    if (hasSegment) {
      layers.push(globalThis.window.paint_path(path.build(), color).absolute().inset_0());
    }
  }
  return layers;
}

function paintDashedGroups(
  dashedByColor: ReadonlyMap<Color, readonly DiagramRoute[]>,
): NativeElement[] {
  const layers: NativeElement[] = [];
  for (const [color, group] of dashedByColor.entries()) {
    const dashedPath = PathBuilder.stroke(CONNECTOR_STROKE_W).dash_array([...REWORK_DASH_PATTERN]);
    const arrowPath = PathBuilder.stroke(CONNECTOR_STROKE_W);
    let hasSegment = false;
    for (const route of group) {
      if (appendRouteSegment(dashedPath, arrowPath, route)) {
        hasSegment = true;
      }
    }
    if (hasSegment) {
      layers.push(globalThis.window.paint_path(dashedPath.build(), color).absolute().inset_0());
      layers.push(globalThis.window.paint_path(arrowPath.build(), color).absolute().inset_0());
    }
  }
  return layers;
}
