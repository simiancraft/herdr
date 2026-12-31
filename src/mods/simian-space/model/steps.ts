/**
 * Long calculations as steps. The host stops a drawing after a few hundredths of a second, so
 * work that grows with the record is a generator: whoever runs it may wait at every `yield`,
 * or run it to its end at once. Imports nothing.
 */

export type Steps<Result> = Generator<void, Result>;

/** Runs a calculation to its end without a pause. */
export function runSteps<Result>(steps: Steps<Result>): Result {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}
