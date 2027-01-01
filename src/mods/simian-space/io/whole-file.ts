/**
 * Files of ours that are never half written. Herdr replaces a file as a whole, but writes a new
 * one in place: cut off there, it would stay empty or hold half the text. So a new file is made
 * empty first and then replaced, and an empty file reads as none.
 */

import { readTextFile, writeTextFile } from 'herdr';

/** The text of the file, or null while there is none or its first write was cut off. */
export async function readWholeFile(path: string, read = readTextFile): Promise<string | null> {
  return (await read(path)) || null;
}

/** Writes only if `readWholeFile` would still give `expected`; rejects otherwise. */
export async function writeWholeFile(
  path: string,
  text: string,
  expected: string | null,
  write = writeTextFile,
): Promise<null> {
  if (expected === null) {
    // Rejects when the file is there already; whether it is still empty shows in the next write.
    await write(path, '', null).catch(() => null);
  }
  return write(path, text, expected ?? '');
}
