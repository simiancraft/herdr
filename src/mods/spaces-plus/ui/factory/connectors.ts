import { type Color, type NativeElement, PathBuilder } from 'gpui-kit';
import type { DiagramEdge } from '../../model/factory/routes.ts';
import type { DiagramRoute } from '../../model/geometry.ts';
import type { Phase } from '../../model/types.ts';
import type { UiTokens } from '../theme.ts';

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

/**
 * Draws all orthogonal factory connectors batched by semantic color so each color
 * group paints in a single native `paint_path` pass rather than one element per edge.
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
    const isDashedRework = focused && edge?.rework === true;
    const map = isDashedRework ? dashedByColor : solidByColor;
    const bucket = map.get(color);
    if (bucket !== undefined) {
      bucket.push(route);
    } else {
      map.set(color, [route]);
    }
  }

  const layers: NativeElement[] = [];
  for (const [color, group] of solidByColor.entries()) {
    const path = PathBuilder.stroke(1.5);
    let hasSegment = false;
    for (const route of group) {
      const first = route.points[0];
      const end = route.points.at(-1);
      const prior = route.points.at(-2);
      if (!(first && end && prior)) continue;
      hasSegment = true;
      path.move_to(first[0], first[1]);
      for (const [x, y] of route.points.slice(1)) {
        path.line_to(x, y);
      }
      const [x, y] = end;
      const dx = Math.sign(x - prior[0]);
      const dy = Math.sign(y - prior[1]);
      path
        .move_to(x - dx * 6 + dy * 4, y - dy * 6 + dx * 4)
        .line_to(x, y)
        .line_to(x - dx * 6 - dy * 4, y - dy * 6 - dx * 4);
    }
    if (hasSegment) {
      layers.push(globalThis.window.paint_path(path.build(), color).absolute().inset_0());
    }
  }

  for (const [color, group] of dashedByColor.entries()) {
    const dashedPath = PathBuilder.stroke(1.5).dash_array([6, 4]);
    const arrowPath = PathBuilder.stroke(1.5);
    let hasSegment = false;
    for (const route of group) {
      const first = route.points[0];
      const end = route.points.at(-1);
      const prior = route.points.at(-2);
      if (!(first && end && prior)) continue;
      hasSegment = true;
      dashedPath.move_to(first[0], first[1]);
      for (const [x, y] of route.points.slice(1)) {
        dashedPath.line_to(x, y);
      }
      const [x, y] = end;
      const dx = Math.sign(x - prior[0]);
      const dy = Math.sign(y - prior[1]);
      arrowPath
        .move_to(x - dx * 6 + dy * 4, y - dy * 6 + dx * 4)
        .line_to(x, y)
        .line_to(x - dx * 6 - dy * 4, y - dy * 6 - dx * 4);
    }
    if (hasSegment) {
      layers.push(globalThis.window.paint_path(dashedPath.build(), color).absolute().inset_0());
      layers.push(globalThis.window.paint_path(arrowPath.build(), color).absolute().inset_0());
    }
  }

  return layers;
}
