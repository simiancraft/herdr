/** Finds parts in a tree that the stand-in host has drawn, and clicks them. */

import { createNode, makeFakeContext, type RecordedNode } from './mods/simian-space/kit-standin.ts';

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

/** A part with this id around `child` that can be clicked. */
export function makeClickableParent(
  id: string,
  onClick: () => void,
  child: RecordedNode,
): RecordedNode {
  const parent = createNode('div');
  (parent.id as (name: string) => unknown)(id);
  (parent.on_click as (fn: () => void) => unknown)(onClick);
  (parent.child as (el: unknown) => unknown)(child);
  return parent;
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

/** The way from `root` down to the part with this id, both included, or null. */
export function findPathById(root: RecordedNode, id: string): RecordedNode[] | null {
  if (root.idName === id) return [root];
  for (const child of root.childNodes) {
    const sub = findPathById(child, id);
    if (sub !== null) return [root, ...sub];
  }
  return null;
}

/** Clicks the part with this id, then the parts around it, until one stops the click. */
export function clickById(
  root: RecordedNode,
  targetId: string,
  event: Record<string, unknown> = { click_count: 1 },
): { stopped: boolean } {
  const path = findPathById(root, targetId);
  if (path === null) {
    throw new Error(`Target id not found: ${targetId}`);
  }
  let stopped = false;
  const cx = {
    stop_propagation: () => {
      stopped = true;
    },
  };
  for (let i = path.length - 1; i >= 0; i -= 1) {
    const node = path[i];
    if (node?.onClick) {
      node.onClick(event, cx);
      if (stopped) break;
    }
  }
  return { stopped };
}

/** What the part asked of the host for the time that the pointer is over it. */
export function captureHoverCalls(node: RecordedNode): { method: string; args: unknown[] }[] {
  const hoverEntry = [...node.calls].reverse().find((c) => c.method === 'hover');
  if (hoverEntry === undefined || typeof hoverEntry.args[0] !== 'function') return [];
  const fn = hoverEntry.args[0] as (probe: unknown) => unknown;
  const calls: { method: string; args: unknown[] }[] = [];
  const probe: Record<string, unknown> = new Proxy(
    {},
    {
      get(_target, prop) {
        if (typeof prop === 'symbol') return undefined;
        return (...args: unknown[]) => {
          calls.push({ method: prop, args });
          return probe;
        };
      },
    },
  );
  fn(probe);
  return calls;
}

/** Reports whether a part shows exactly this text and cuts it at its start when there is no room. */
export function hasStartEllipsisDescendant(root: RecordedNode, expectedText: string): boolean {
  if (hasCall(root, 'text_ellipsis_start') && root.texts.includes(expectedText)) {
    return true;
  }
  return root.childNodes.some((child) => hasStartEllipsisDescendant(child, expectedText));
}

/** A context that counts how often a click was stopped. */
export function makeTrackingCx(): { cx: { stop_propagation: () => void }; stopped: () => number } {
  let stopCount = 0;
  return {
    cx: {
      stop_propagation: () => {
        stopCount += 1;
      },
    },
    stopped: () => stopCount,
  };
}
