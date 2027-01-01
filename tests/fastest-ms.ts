/**
 * How long the fastest run of `run` takes. Other processes can only make a run slower, so the
 * fastest one tells what the work costs. Runs again while the limit is not met, for up to
 * `tryForMs`; `run` gets the number of the round, from 0.
 */
export function fastestMs(limitMs: number, run: (round: number) => void, tryForMs = 3_000): number {
  const until = performance.now() + tryForMs;
  let fastest = Number.POSITIVE_INFINITY;
  for (let round = 0; fastest >= limitMs && performance.now() < until; round += 1) {
    const start = performance.now();
    run(round);
    fastest = Math.min(fastest, performance.now() - start);
  }
  return fastest;
}
