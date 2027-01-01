/** The caller's key of an item, as a part of an element ID. */

const MAX_KNOWN_KEYS = 2048;
const knownKeys = new Map<string, string>();

/**
 * Replaces every character of `key` that an element ID cannot hold with `_`. Remembers its
 * answers, because every drawing of a list asks for the same keys again.
 */
export function idPart(key: string): string {
  const known = knownKeys.get(key);
  if (known !== undefined) return known;
  const part = key.replace(/[^A-Za-z0-9_-]/g, '_');
  if (knownKeys.size >= MAX_KNOWN_KEYS) knownKeys.clear();
  knownKeys.set(key, part);
  return part;
}
