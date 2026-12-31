import type { Context } from 'gpui-kit';
import {
  placeRecipe,
  type SkyPlace,
} from '../../../lib/simian-herdr-ui/components/galactic-backdrop/place.ts';

import { isWindowVisible } from '../io/herdr.ts';
import { PlaceSkyStore } from '../io/place-skies.ts';
import type { Camera } from '../model/nav/state.ts';
import type { SimianSpaceSnapshot } from '../model/types.ts';

interface Request {
  readonly snapshot: SimianSpaceSnapshot;
  readonly camera: Camera;
}

export class PlaceSkies {
  private pending: Request | null = null;
  private key: string | null = null;
  private path: string | null = null;
  private loadingImage: string | null = null;
  private loading = false;
  private closed = false;
  private readonly store: Pick<PlaceSkyStore, 'prepare'>;
  private readonly visible: () => boolean;

  constructor(
    store: Pick<PlaceSkyStore, 'prepare'> = new PlaceSkyStore(),
    visible: () => boolean = isWindowVisible,
  ) {
    this.store = store;
    this.visible = visible;
  }

  /** Render only queues the most recent destination. */
  lookup(snapshot: SimianSpaceSnapshot, camera: Camera) {
    const key = destination(snapshot, camera);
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

  flush(cx: Context): void {
    const request = this.pending;
    if (!request || this.closed || this.loading || !this.visible()) return;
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
        const path = await this.store.prepare(placeRecipe(place), current);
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
