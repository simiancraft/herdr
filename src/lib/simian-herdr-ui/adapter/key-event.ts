/** What a key press of Herdr becomes before a part of the kit gets it. */

import type { Context, KeyEvent, Modifiers } from 'gpui-kit';
import type { KitKeyEvent, KitModifiers } from '../define-primitive.ts';

export function toKitModifiers(mods: Modifiers | undefined): KitModifiers {
  return {
    shift: mods?.shift === true,
    control: mods?.control === true,
    alt: mods?.alt === true,
    platform: mods?.platform === true,
  };
}

/** A key press as the parts of the kit get it, with one name for each key. */
export function toKitKeyEvent(ev: KeyEvent, cx: Context): KitKeyEvent {
  let stopped = false;
  return {
    key: canonicalizeKeyName(ev.key),
    keystroke: ev.keystroke,
    keyChar: ev.key_char,
    isHeld: ev.is_held === true,
    modifiers: toKitModifiers(ev.modifiers),
    stopPropagation: () => {
      stopped = true;
      cx.stop_propagation();
    },
    isPropagationStopped: () => stopped,
  };
}

function canonicalizeKeyName(rawKey: string): string {
  const lower = rawKey.toLowerCase();
  switch (lower) {
    case 'up':
    case 'arrowup':
      return 'ArrowUp';
    case 'down':
    case 'arrowdown':
      return 'ArrowDown';
    case 'left':
    case 'arrowleft':
      return 'ArrowLeft';
    case 'right':
    case 'arrowright':
      return 'ArrowRight';
    case 'home':
      return 'Home';
    case 'end':
      return 'End';
    case 'pageup':
    case 'page_up':
      return 'PageUp';
    case 'pagedown':
    case 'page_down':
      return 'PageDown';
    case 'enter':
    case 'return':
      return 'Enter';
    case 'space':
    case ' ':
      return 'Space';
    case 'escape':
    case 'esc':
      return 'Escape';
    case 'tab':
      return 'Tab';
    case 'backspace':
      return 'Backspace';
    case 'delete':
      return 'Delete';
    default:
      return rawKey;
  }
}
