import { expect, test } from 'bun:test';
import { focusMock, herdrMock, installKitStandin } from './kit-standin.ts';

test('a test file begins with a visible window, whatever the one before it left', async () => {
  herdrMock.window = () => ({ visible: false });
  herdrMock.machines = () => [{ name: null, layout: 'ready' }];
  focusMock.focused = false;
  await installKitStandin();
  expect(herdrMock.window()).toEqual({ visible: true });
  expect(herdrMock.machines()).toEqual([]);
  expect(focusMock.focused).toBe(true);
});
