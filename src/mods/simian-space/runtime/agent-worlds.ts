import type { AsyncContext, Context } from 'gpui-kit';
import { SvgPlanetAssetStore } from '../io/svg-planet-assets.ts';
import { buildSvgLoadTestDefinitions } from '../model/body/svg-planet-adapter.ts';

/** Share the generator's bounded set of still worlds across every agent in this view. */
export class AgentWorlds {
  private readonly store = new SvgPlanetAssetStore();
  private loading = false;
  private closed = false;
  paths: readonly string[] = [];

  prepare(cx: Context | AsyncContext): void {
    if (this.loading || this.closed || this.paths.length > 0) return;
    this.loading = true;
    cx.spawn(async (task) => {
      try {
        const worlds = await this.store.prepareLoadTestPlanets(
          buildSvgLoadTestDefinitions(4),
          96,
          () => task.sleep(1),
        );
        if (!worlds || this.closed) return;
        this.paths = worlds.entries.map((entry) => entry.path);
        task.notify();
      } catch {
        // Keep the neutral silhouette if the asset directory cannot be written. Retry on re-entry.
      } finally {
        this.loading = false;
      }
    });
  }

  close(): void {
    this.closed = true;
  }
}
