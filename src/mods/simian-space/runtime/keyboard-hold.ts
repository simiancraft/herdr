import { type AsyncContext, div, type NativeElement } from 'gpui-kit';

/** The window is up and the dialog that opened it is gone by then. */
const HOLD_DELAY_MS = 100;

/**
 * Takes the keyboard once, so that what is typed before the terminal is clicked goes
 * nowhere. Herdr offers no way to give a terminal in a window the keyboard.
 */
export function holdKeyboard(cx: AsyncContext): {
  render: () => NativeElement;
  close: () => void;
} {
  const handle = cx.focus_handle();
  const timer = cx.timer.every(HOLD_DELAY_MS, (tickCx) => {
    timer.cancel();
    handle.focus();
    tickCx.notify();
  });
  return {
    render: () => div().id('keyboard-hold').size_full().overflow_hidden().track_focus(handle),
    close: () => {
      timer.cancel();
      handle.release();
    },
  };
}
