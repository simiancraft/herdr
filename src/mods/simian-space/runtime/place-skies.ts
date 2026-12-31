import type { Context } from 'gpui-kit';
import type { SkyBlendLayer } from '../../../lib/simian-herdr-ui/components/galactic-backdrop/galactic-backdrop.ts';
import type { SkyPlace } from '../../../lib/simian-herdr-ui/components/galactic-backdrop/place.ts';
import { simianSpaceTokens } from '../../../lib/simian-herdr-ui/skins/tokens.ts';

import { isWindowVisible } from '../io/herdr.ts';
import { PlaceSkyStore } from '../io/place-skies.ts';
import { type Backgrounds, ownSky, readBackgrounds } from '../model/backgrounds.ts';
import type { Camera } from '../model/nav/state.ts';
import type { SimianSpaceSnapshot } from '../model/types.ts';

const defaults = readBackgrounds(null);
const DURATION = simianSpaceTokens().motion.skyMs;

interface Request {
  readonly snapshot: SimianSpaceSnapshot;
  readonly camera: Camera;
}

export class PlaceSkies {
  private visit: {
    mode: SimianSpaceSnapshot['mode'];
    ids: string[];
    paths: Map<string, string>;
    next: number;
  } | null = null;
  private base: string | null = null;
  private overlays: SkyBlendLayer[] = [];
  private sequence = 0;
  private cleanupAt = 0;
  private pending: Request | null = null;
  private key: string | null = null;
  private path: string | null = null;
  private loadingImage: string | null = null;
  private loading = false;
  private closed = false;
  private readonly store: Pick<PlaceSkyStore, 'forPlace'>;
  private readonly visible: () => boolean;

  constructor(
    store: Pick<PlaceSkyStore, 'forPlace'> = new PlaceSkyStore(),
    visible: () => boolean = isWindowVisible,
  ) {
    this.store = store;
    this.visible = visible;
  }

  /** Retain the actual native blend on interruption. A fourth target waits for a free layer. */
  present(
    reduced: boolean,
    snapshot: SimianSpaceSnapshot,
    camera: Camera,
    prefs: Backgrounds = defaults,
  ) {
    const own = ownSky(camera, prefs);
    const scene = own ? 'cinder' : prefs[camera.tab];
    const image = this.lookup(snapshot, camera, own);
    const target =
      image?.path ?? (scene === 'cygnus' ? 'mods/simian-space/sky-cygnus-base.svg' : null);
    if (reduced || this.closed || scene === 'plain') {
      this.base = target;
      this.overlays = [];
      this.cleanupAt = 0;
    } else {
      const last = this.overlays.at(-1);
      const current = last ? last.path : this.base;
      if (target !== current && this.overlays.length < 2) {
        if (last && !last.active) this.overlays.pop();
        const id = ++this.sequence;
        this.overlays.push({
          id,
          path: target,
          active: false,
          duration: DURATION,
          mounted: (cx) => this.start(id, cx),
        });
      }
    }
    return {
      scene,
      path: this.base ?? (scene === 'cygnus' ? 'mods/simian-space/sky-cinder-base.svg' : null),
      overlays: this.overlays,
      preload: image?.preload ?? null,
      loaded: (cx: Context) => image?.loaded(cx),
    };
  }

  private start(id: number, cx: Context) {
    const top = this.overlays.at(-1);
    if (this.closed || !top || id !== top.id || top.active || !this.visible()) return;
    this.overlays = [...this.overlays.slice(0, -1), { ...top, active: true }];
    this.cleanupAt = Date.now() + DURATION + 32;
    cx.notify();
  }

  /** Render only queues the most recent destination. */
  lookup(snapshot: SimianSpaceSnapshot, camera: Camera, enabled = true) {
    const key = enabled ? destination(snapshot, camera) : null;
    if (this.closed || key === null) {
      this.key = null;
      this.loadingImage = null;
      this.pending = null;
      this.path = null;
      return null;
    }
    if (key !== this.key) {
      this.pending = { camera, snapshot };
      this.key = key;
      this.loadingImage = null;
    }
    const preload = this.loadingImage;
    return {
      path: this.path,
      preload,
      loaded: (cx: Context) => {
        if (this.closed || !preload || this.loadingImage !== preload || this.key !== key) return;
        this.loadingImage = null;
        this.path = preload;
        cx.notify();
      },
    };
  }

  previews(
    snapshot: SimianSpaceSnapshot,
    overview: boolean,
    entries?: string[],
    prefs: Backgrounds = defaults,
  ) {
    if (this.closed || !overview) {
      this.visit = null;
      return undefined;
    }
    const ids = entries ?? snapshot.factories.map((f) => f.id);
    if (!prefs.factory) {
      this.visit = null;
      if (prefs.factories === 'plain') return undefined;
      return new Map(ids.map((id) => [id, `mods/simian-space/sky-${prefs.factories}-base.svg`]));
    }
    const old = this.visit;
    if (
      old &&
      old.mode === snapshot.mode &&
      old.ids.length === ids.length &&
      ids.every((id, i) => id === old.ids[i])
    )
      return old.paths;
    this.visit = { mode: snapshot.mode, ids, paths: new Map(), next: 0 };
    return this.visit.paths;
  }

  private preview(cx: Context) {
    const visit = this.visit;
    if (!visit) return;
    const id = visit.ids[visit.next];
    if (id === undefined) return;
    this.loading = true;
    cx.spawn(async (task) => {
      const current = () => this.visit === visit && this.visible();
      try {
        if (!current()) return;
        const path = await this.store.forPlace(
          { kind: 'factory', id, siblings: visit.ids },
          visit.mode,
          current,
        );
        if (current() && path) {
          visit.paths.set(id, path);
          task.notify();
        }
      } catch {
        // Leave the numbered fallback until the next visit.
      } finally {
        if (current()) visit.next++;
        this.loading = false;
      }
    });
  }

  flush(cx: Context): void {
    const layer = this.overlays.at(-1);
    if (layer && !this.closed && this.visible()) {
      if (!layer.active) this.start(layer.id, cx);
      else if (Date.now() >= this.cleanupAt) {
        this.base = layer.path;
        this.overlays = [];
        cx.notify();
      }
    }
    const request = this.pending;
    if (this.closed || this.loading || !this.visible()) return;
    if (!request) {
      this.preview(cx);
      return;
    }
    this.loading = true;
    cx.spawn(async (task) => {
      const current = () => !this.closed && this.pending === request && this.visible();
      try {
        if (!current()) return;
        const place = placeFor(request.snapshot, request.camera);
        if (!place) {
          this.pending = null;
          return;
        }
        const path = await this.store.forPlace(place, request.snapshot.mode, current);
        if (!current()) return;
        this.pending = null;
        if (path !== null) {
          this.loadingImage = path;
          task.notify();
        }
      } catch {
        // Keep Cinder on failure. Only a fresh visit may retry this destination.
        if (this.pending === request) {
          this.pending = null;
          if (this.path !== null) {
            this.path = null;
            if (this.visible()) task.notify();
          }
        }
      } finally {
        this.loading = false;
      }
    });
  }

  close(): void {
    this.closed = true;
    this.visit = null;
    this.overlays = [];
    this.pending = null;
    this.path = null;
  }
}

function destination(snapshot: SimianSpaceSnapshot, camera: Camera): string | null {
  if (camera.tab === 'factories')
    return camera.factoryId === null ? null : `factory/${camera.factoryId}`;
  if (camera.tab !== 'universe' || camera.scale === 'all') return null;
  if (camera.scale === 'galaxy') return `machine/${camera.machineId}`;
  return camera.systemId === null
    ? null
    : JSON.stringify([snapshot.mode, camera.machineId, camera.systemId]);
}

function placeFor(snapshot: SimianSpaceSnapshot, camera: Camera): SkyPlace | null {
  if (camera.tab === 'factories')
    return camera.factoryId === null
      ? null
      : { kind: 'factory', id: camera.factoryId, siblings: snapshot.factories.map((f) => f.id) };
  if (camera.tab !== 'universe' || camera.scale === 'all') return null;
  const machine = (id: string): SkyPlace => ({
    kind: 'machine',
    id,
    siblings: snapshot.machines.map((m) => m.id),
  });
  if (camera.scale === 'galaxy') return machine(camera.machineId);
  const system = snapshot.systems.find((s) => s.id === camera.systemId);
  if (!system) return null;
  return {
    kind: 'system',
    id: system.id,
    parent: machine(system.machineId),
    siblings: snapshot.systems.filter((s) => s.machineId === system.machineId).map((s) => s.id),
  };
}
