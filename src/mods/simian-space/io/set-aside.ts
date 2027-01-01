import { fingerprint } from '../model/history/types.ts';

type Read = (path: string) => Promise<string | null>;
type Write = (path: string, content: string, expected: string | null) => Promise<unknown>;

/**
 * Keeps `content` at `path`, or under a name of its own when another text is kept there already.
 * True only when exactly this content can be read from one of the two.
 */
export async function setAside(
  path: string,
  content: string,
  read: Read,
  write: Write,
): Promise<boolean> {
  if (await keepAt(path, content, read, write)) return true;
  return keepAt(path.replace(/(\.json)?$/, `.${fingerprint(content)}$1`), content, read, write);
}

/** Writes `content` to `path` unless something is there; true when it then holds `content`. */
export async function keepAt(
  path: string,
  content: string,
  read: Read,
  write: Write,
): Promise<boolean> {
  try {
    const existing = await read(path);
    if (existing !== null) return existing === content;
    // A rejection may mean that another window was first; what is there now decides.
    await write(path, content, null).catch(() => null);
    return (await read(path)) === content;
  } catch {
    return false;
  }
}
