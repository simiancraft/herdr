import type { Context } from 'gpui-kit';
import { WholeWindow } from '../../../../src/mods/simian-space/runtime/whole-window.ts';

/** The window that `cx` speaks for. */
export function wholeWindow(cx: unknown): WholeWindow {
  const window = new WholeWindow();
  window.keep(cx as Context);
  return window;
}
