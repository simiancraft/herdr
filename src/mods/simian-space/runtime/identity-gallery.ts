import type { AsyncContext, Context } from 'gpui-kit';
import { readAgentRoster } from '../io/agent-roster.ts';
import type { SvgPlanetAssetStore } from '../io/svg-planet-assets.ts';
import { AGENT_CATALOG, type AgentIdentity, agentWorldFor } from '../model/body/agent-worlds.ts';
import type { DebugScreenState } from '../model/body/debug-state.ts';
import {
  GALLERY_COUNT,
  type GalleryPage,
  type GalleryTile,
} from '../views/debug/parts/identities.ts';

/** Load only the visible page. Leaving Debug or changing pages invalidates in-flight work. */
export class IdentityGallery {
  page: GalleryPage | null = null;
  private extra: readonly AgentIdentity[] | null = null;
  private request = 0;
  private key = '';
  private readonly store: SvgPlanetAssetStore;
  constructor(store: SvgPlanetAssetStore) {
    this.store = store;
  }
  stop(): void {
    this.request++;
    this.key = '';
  }
  sync(state: DebugScreenState, cx: Context | AsyncContext): void {
    if (state.section !== 'identities') {
      this.stop();
      return;
    }
    const { identityPage, identityLocal, identityContext } = state;
    const key = JSON.stringify([identityPage, identityLocal, identityContext]);
    if (key === this.key) return;
    this.key = key;
    const request = ++this.request;
    this.page = null;
    cx.spawn(async (asyncCx) => {
      try {
        this.extra ??= await readAgentRoster().catch(() => []);
        if (request !== this.request) return;
        const rows = identityLocal ? this.extra : AGENT_CATALOG;
        const start = identityPage * GALLERY_COUNT;
        const tiles: GalleryTile[] = [];
        for (const agent of rows.slice(start, start + GALLERY_COUNT)) {
          await asyncCx.sleep(1);
          if (request !== this.request) return;
          const def = agentWorldFor(agent, identityContext);
          const planet = await this.store.ensurePlanetAsset(def, 96, false);
          if (request !== this.request || !planet) return;
          await asyncCx.sleep(1);
          if (request !== this.request) return;
          const moon = await this.store.ensurePlanetAsset(def, 32, false);
          if (request !== this.request || !moon) return;
          tiles.push({ agent, planet: planet.path, moon: moon.path, seed: def.seed ?? 0 });
        }
        this.page = { tiles, total: rows.length, extra: this.extra.length };
      } catch {
        if (request !== this.request) return;
        this.page = { tiles: [], total: 0, extra: 0, error: true };
        this.extra ??= [];
        this.key = '';
      }
      asyncCx.notify();
    });
  }
}
