/** Finds parts in a tree that the stand-in host has drawn, and clicks them. */

import { makeFakeContext, type RecordedNode } from './mods/simian-space/kit-standin.ts';

/** Reports whether a method of the host was called on this part. */
export function hasCall(node: RecordedNode, method: string): boolean {
  return node.calls.some((call) => call.method === method);
}

/** Returns every part that fits, each before the parts inside it. */
export function findNodes(
  root: RecordedNode,
  fits: (node: RecordedNode) => boolean,
): RecordedNode[] {
  return [
    ...(fits(root) ? [root] : []),
    ...root.childNodes.flatMap((child) => findNodes(child, fits)),
  ];
}

/** Clicks the first part, then the parts around it, until one stops the click. */
export function dispatchBubblingClick(innerToOuter: readonly RecordedNode[]): {
  stopPropagationCount: number;
} {
  let stopPropagationCount = 0;
  const cx = {
    ...makeFakeContext(),
    stop_propagation: () => {
      stopPropagationCount += 1;
    },
  };
  for (const node of innerToOuter) {
    node.onClick?.({ click_count: 1 }, cx);
    if (stopPropagationCount > 0) break;
  }
  return { stopPropagationCount };
}
