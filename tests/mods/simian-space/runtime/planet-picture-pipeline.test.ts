import { expect, test } from 'bun:test';
import { importMod, installKitStandin } from '../kit-standin.ts';

await installKitStandin();
interface Picture {
  path: string;
  requestedMs: number;
  phase: number;
  ready: boolean;
}
const { PlanetPicturePipeline } = await importMod<{
  PlanetPicturePipeline: new (
    store: unknown,
    deps: { clock: () => number },
  ) => {
    emit: (
      def: unknown,
      size: number,
      phase: number,
      paths: unknown,
      queue: Picture[],
      accept: () => boolean,
      requestedMs: number,
    ) => Promise<unknown>;
    loaded: (queue: Picture[], path: string) => number | null;
  };
}>('runtime/planet-picture-pipeline.ts');

test('raster wait includes the asynchronous file write', async () => {
  let now = 100;
  const pipeline = new PlanetPicturePipeline(
    {
      writeTurningFrame: () => {
        now += 25;
        return Promise.resolve({ path: 'frame.svg', generateMs: 2, writeMs: 23, bytes: 10 });
      },
    },
    { clock: () => now },
  );
  const queue: Picture[] = [];
  await pipeline.emit({}, 96, 0, {}, queue, () => true, now);
  now += 75;
  expect(queue[0]?.requestedMs).toBe(100);
  expect(pipeline.loaded(queue, 'frame.svg')).toBe(100);
  expect(pipeline.loaded(queue, 'frame.svg')).toBeNull();
});
