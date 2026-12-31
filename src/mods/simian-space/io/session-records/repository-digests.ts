/**
 * What the trail script is told of the repositories the mod knows. A process's arguments can be
 * read by every account on its machine, so they hold no names: only a salt, which each window
 * draws for itself, and one digest per name.
 *
 * The bytes hashed are the salt as text, a line break, and the name in UTF-8 with A to Z in lower
 * case and every other character as it is. The digest is the first 16 hex digits of their SHA-256.
 * `trail-script.ts` does the same in Python. Nobody can read a name from a digest; who already
 * guesses a name can check the guess.
 */

// biome-ignore lint/style/useNodejsImportProtocol: Herdr exposes the bare module.
import { createHash, randomBytes } from 'crypto';

/** Marks the argument; the others begin with a pid. */
export const REPOSITORIES_TAG = 'r';
const SALT_BYTES = 16;
const DIGEST_LENGTH = 16;

export function newSalt(): string {
  return randomBytes(SALT_BYTES).toString('hex');
}

export function repositoryDigest(salt: string, name: string): string {
  const lower = name.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
  return String(createHash('sha256').update(`${salt}\n${lower}`).digest('hex')).slice(
    0,
    DIGEST_LENGTH,
  );
}

/** `r,salt,digest,digest...`: a digest's place is that of its name in the list. */
export function repositoriesArgument(salt: string, names: readonly string[]): string {
  return [REPOSITORIES_TAG, salt, ...names.map((name) => repositoryDigest(salt, name))].join(',');
}
