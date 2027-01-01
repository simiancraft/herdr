import type { ScopedKeyBinding } from '../model/focus/keys.ts';

const BOUND_KEY = 'simianSpaceKeysBound';

/**
 * Binds the keys unless an earlier load or opening in this script engine bound the same ones.
 * Herdr cannot take a binding back, and one from an earlier load calls the handlers of the load
 * that runs now. After Herdr restarts the mods the engine is new, and the keys are bound again;
 * a key bound twice still calls its handler once.
 */
export function bindKeysOnce(
  engine: object,
  bindings: readonly ScopedKeyBinding[],
  cx: { bind_keys(keys: ScopedKeyBinding[]): number },
): void {
  const wanted = JSON.stringify(bindings);
  if (Reflect.get(engine, BOUND_KEY) === wanted) return;
  cx.bind_keys(bindings.map((binding) => ({ ...binding })));
  Reflect.set(engine, BOUND_KEY, wanted);
}
