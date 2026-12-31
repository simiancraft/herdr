/** Keeps the first damaged copy at `path` and never overwrites an existing copy. */
export async function setAside(
  path: string,
  content: string,
  read: (path: string) => Promise<string | null>,
  write: (path: string, content: string, expected: string | null) => Promise<unknown>,
): Promise<boolean> {
  let existing: string | null;
  try {
    existing = await read(path);
  } catch {
    return false;
  }
  if (existing !== null) return true;
  try {
    await write(path, content, null);
    return true;
  } catch {
    // The write may have failed only after another window already created the copy.
    let afterRace: string | null;
    try {
      afterRace = await read(path);
    } catch {
      return false;
    }
    return afterRace !== null;
  }
}
