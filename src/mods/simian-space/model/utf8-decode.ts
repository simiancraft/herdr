/**
 * Strict UTF-8 text, or null. The app's engine has no `TextDecoder` and stops a script after half a
 * second, so the engine's own functions do the work: a loop over the bytes takes too long for the
 * largest picture a person may choose.
 */
export function decodeUtf8Strict(bytes: Uint8Array): string | null {
  const parts: string[] = [];
  for (let at = 0; at < bytes.byteLength; at += 8192)
    parts.push(Reflect.apply(String.fromCharCode, null, bytes.subarray(at, at + 8192)));
  try {
    return decodeURIComponent(escape(parts.join('')));
  } catch {
    return null;
  }
}
