import type { KitKeyEvent } from '../../../src/lib/simian-herdr-ui/define-primitive.ts';

/** A key press without modifiers, as a part of the kit gets it. */
export function fakeKey(key: string): KitKeyEvent {
  let stopped = false;
  return {
    key,
    keystroke: key.toLowerCase(),
    isHeld: false,
    modifiers: { shift: false, control: false, alt: false, platform: false },
    stopPropagation: () => {
      stopped = true;
    },
    isPropagationStopped: () => stopped,
  };
}
