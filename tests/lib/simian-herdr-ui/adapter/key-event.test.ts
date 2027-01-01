import { expect, test } from 'bun:test';
import { toKitKeyEvent } from '../../../../src/lib/simian-herdr-ui/adapter/key-event.ts';

function press(key: string) {
  let stops = 0;
  const cx = {
    stop_propagation: () => {
      stops += 1;
    },
  };
  const event = toKitKeyEvent({ key, keystroke: key } as never, cx as never);
  return { event, stops: () => stops };
}

test('each key has one name, however Herdr writes it', () => {
  const names = (keys: readonly string[]) => keys.map((key) => press(key).event.key);
  expect(names(['up', 'down', 'left', 'right'])).toEqual([
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
  ]);
  expect(names(['pageup', 'page_up', 'PageDown'])).toEqual(['PageUp', 'PageUp', 'PageDown']);
  expect(names(['return', ' ', 'esc'])).toEqual(['Enter', 'Space', 'Escape']);
  expect(names(['a', 'F5'])).toEqual(['a', 'F5']);
});

test('a part that stops a key stops it in Herdr, and can ask whether it did', () => {
  const { event, stops } = press('down');
  expect(event.isPropagationStopped?.()).toBe(false);
  event.stopPropagation();
  expect(event.isPropagationStopped?.()).toBe(true);
  expect(stops()).toBe(1);
  expect(event.isHeld).toBe(false);
  expect(event.modifiers.shift).toBe(false);
});
