import type { MountedTreeDriver } from '../../../src/lib/simian-herdr-ui/testing/tree.ts';
import type { RecordedNode } from '../../mods/simian-space/kit-standin.ts';
import { makeFakeContext, setupKitTestEnv } from './standin.ts';

await setupKitTestEnv();

const { requireNode } = await import('../../../src/lib/simian-herdr-ui/testing/tree.ts');

type Lookup = (view: MountedTreeDriver, id: string) => RecordedNode;

export interface PartPointer {
  readonly move: (x: number, y: number) => void;
  /** Moves to a pixel and presses there, like a hand does. */
  readonly press: (x: number, y: number) => void;
  readonly leave: () => void;
}

const NO_MODIFIERS = { shift: false, control: false, alt: false, platform: false };

/** The part with this id, as the stand-in host has recorded it; an error says which one is missing. */
export function need(view: MountedTreeDriver, id: string): RecordedNode {
  return requireNode(view.root(), id) as RecordedNode;
}

/** Presses the left button on one part of a mounted view and lets it go there. */
export function pressPart(
  view: MountedTreeDriver,
  id: string,
  find: Lookup,
  at: { readonly x: number; readonly y: number } = { x: 1, y: 1 },
): void {
  const cx = makeFakeContext();
  const event = { button: 'left', click_count: 1, ...pixel(at.x, at.y) };
  find(view, id).mouseDown.get('left')?.(event, cx);
  view.rerender();
  find(view, id).mouseUp.get('left')?.(event, cx);
  view.rerender();
}

/** Moves a pointer over one part of a mounted view, in pixels from its top left corner. */
export function pointerOver(view: MountedTreeDriver, id: string, find: Lookup): PartPointer {
  const send = (method: string, event: unknown): void => {
    const handlers = find(view, id).calls.filter((call) => call.method === method);
    if (handlers.length === 0) throw new Error(`${id} does not listen to ${method}`);
    for (const { args } of handlers) {
      const [handler] = args;
      if (typeof handler === 'function') handler(event, makeFakeContext());
    }
    view.rerender();
  };
  const move = (x: number, y: number): void => {
    send('on_mouse_move', { pressed_button: undefined, ...pixel(x, y) });
  };
  return {
    move,
    press: (x, y) => {
      move(x, y);
      pressPart(view, id, find, { x, y });
    },
    leave: () => send('on_hover', false),
  };
}

function pixel(x: number, y: number) {
  return { position: { x, y }, local_position: { x, y }, modifiers: NO_MODIFIERS };
}
