import { type Element, element } from './graph.ts';

export type Renderer = 'plain' | 'host';

/** Renderer corrections apply after the complete graph has been assembled. */
export function adaptRenderer(root: Element, renderer: Renderer, pixelSize: number): Element {
  if (Number.isFinite(pixelSize) === false || pixelSize <= 0)
    throw new RangeError('Expected a positive finite pixel size');
  const adapt = (node: Element, isRoot: boolean): Element => {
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
      node.children.map((child) => adapt(child, false)),
      node.text,
    );
  };
  return adapt(root, true);
}
