/** Reads JSON that came from outside. Imports nothing. */

/** What `text` says, or `null` when it is not JSON. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
