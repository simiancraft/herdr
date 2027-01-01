/** Invented content for the zones of a part: a labelled box, and a button that stops its click. */

import { createNode, type RecordedNode } from '../kit-standin.ts';

export function makeZone(id: string, text: string): RecordedNode {
  const node = createNode('div');
  (node as unknown as { id: (v: string) => { child: (c: string) => unknown } }).id(id).child(text);
  return node;
}

/** With `stopProp` false, the click goes on to the parts around the button. */
export function makeButton(
  id: string,
  label: string,
  onClick: (cx: { stop_propagation: () => void }) => void,
  stopProp = true,
): RecordedNode {
  const node = createNode('div');
  (
    node as unknown as {
      id: (v: string) => {
        on_click: (fn: (_e: unknown, cx: { stop_propagation: () => void }) => void) => {
          child: (c: string) => unknown;
        };
      };
    }
  )
    .id(id)
    .on_click((_e, cx) => {
      if (stopProp) cx.stop_propagation();
      onClick(cx);
    })
    .child(label);
  return node;
}
