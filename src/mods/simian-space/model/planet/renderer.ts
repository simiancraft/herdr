import { type Element, element } from './graph.ts';

export type Renderer = 'plain' | 'host';

/** Renderer corrections apply after the complete graph has been assembled. */
export function adaptRenderer(root: Element, renderer: Renderer, pixelSize: number): Element {
  if (Number.isFinite(pixelSize) === false || pixelSize <= 0)
    throw new RangeError('Expected a positive finite pixel size');
  return adapt(root, renderer, pixelSize, true);
}

// At the top level: a local function that calls itself is freed only in a clean-up of the
// engine, and a clean-up in the middle of a render can pass Herdr's time limit.
function adapt(node: Element, renderer: Renderer, pixelSize: number, isRoot: boolean): Element {
  const attrs = { ...node.attributes };
  if (isRoot) {
    attrs.width = String(renderer === 'host' ? pixelSize / 2 : pixelSize);
    attrs.height = attrs.width;
  }
  if (renderer === 'host' && node.kind === 'feDisplacementMap') {
    const scale = Number(attrs.scale);
    if (Number.isFinite(scale) === false || scale < 0)
      throw new RangeError('Host displacement requires a nonnegative finite scale');
    attrs.scale = String(Math.sqrt(scale));
  }
  return element(
    node.kind,
    attrs,
    node.children.map((child) => adapt(child, renderer, pixelSize, false)),
    node.text,
  );
}
