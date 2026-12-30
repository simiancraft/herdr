/**
 * Shared grammar wording helpers used across subjects: counted nouns and absent-field lines.
 * Imports zero `herdr` or `gpui-kit` dependencies so every helper runs under `bun test`.
 */

/** Formats a count with the exact singular or plural noun (for example "1 system", "2 systems"). */
export function formatCountNoun(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Collapses one or more wholly absent measurement names into one availability line. */
export function formatUnavailableLine(labels: readonly string[]): string | null {
  return labels.length > 0 ? `Not reported: ${labels.join(', ')}` : null;
}
