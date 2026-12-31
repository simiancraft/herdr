/** Made-up records for the tests of a factory's life. */

import type { LifeSubject } from '../../../../../src/mods/simian-space/model/factory/life.ts';

export const DAY = 86_400_000;
/** A Wednesday at noon, local time. */
export const NOW = new Date(2026, 4, 20, 12).getTime();

/** A factory `age` days old that merges `early` pull requests a day, then `late`. */
export function subject(
  id: string,
  age: number,
  early: number,
  late = early,
  repository = `example/${id}`,
  completeFromMs: number | null = null,
): LifeSubject {
  const birth = NOW - age * DAY;
  const pullRequests = [{ number: 1, openedMs: birth, mergedMs: null as number | null }];
  const issues = [
    { number: 1, openedMs: birth, closedMs: null as number | null, points: null as number | null },
  ];
  for (let day = 0; day < age; day += 1) {
    const each = day < age / 2 ? early : late;
    for (let n = 0; n < each; n += 1) {
      const number = pullRequests.length + 1;
      const openedMs = birth + day * DAY;
      const done = openedMs + 3_600_000;
      pullRequests.push({ number, openedMs, mergedMs: done });
      issues.push({ number, openedMs, closedMs: done, points: n % 2 === 0 ? 2 : null });
    }
  }
  return {
    id,
    name: id.toUpperCase(),
    repositories: [repository],
    state: {
      kind: 'ready',
      completeFromMs,
      readAtMs: NOW,
      record: {
        factoryId: id,
        readAtMs: NOW,
        pullRequests: pullRequests.map((pull) => ({ ...pull, repository })),
        issues,
      },
    },
  };
}
