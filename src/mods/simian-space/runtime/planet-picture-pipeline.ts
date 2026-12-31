import type { SvgPlanetAssetStore } from '../io/svg-planet-assets.ts';
import { nowPerfMs } from '../model/body/spec.ts';
import {
  BAKED_TEXTURE_WIDTH,
  type BakedPlanetFramePaths,
  type PlanetSphereBakeHandle,
  type PlanetTextureBakeHandle,
  type SvgPlanetDefinition,
  type SvgPlanetSizePx,
  startPlanetSphereBake,
  startPlanetTextureBake,
} from '../model/body/svg-planet-adapter.ts';

export interface PendingPlanetPicture {
  readonly path: string;
  readonly requestedMs: number;
  readonly phase: number;
  ready: boolean;
}

export interface PlanetPipelineDeps {
  readonly clock?: () => number;
  readonly startTextureBake?: (def: SvgPlanetDefinition, width: number) => PlanetTextureBakeHandle;
  readonly startSphereBake?: (
    def: SvgPlanetDefinition,
    size: SvgPlanetSizePx,
  ) => PlanetSphereBakeHandle;
}

/** Shared bake kernels and FIFO picture lifetime. Callers own scheduling and repainting. */
export class PlanetPicturePipeline {
  readonly now: () => number;
  readonly store: SvgPlanetAssetStore;
  private readonly deps: PlanetPipelineDeps;
  constructor(store: SvgPlanetAssetStore, deps: PlanetPipelineDeps = {}) {
    this.store = store;
    this.deps = deps;
    this.now = deps.clock ?? nowPerfMs;
  }

  texture(def: SvgPlanetDefinition, width = BAKED_TEXTURE_WIDTH): PlanetTextureBakeHandle {
    return (this.deps.startTextureBake ?? startPlanetTextureBake)(def, width);
  }

  sphere(def: SvgPlanetDefinition, size: SvgPlanetSizePx): PlanetSphereBakeHandle {
    return (this.deps.startSphereBake ?? startPlanetSphereBake)(def, size);
  }

  async prepare(
    def: SvgPlanetDefinition,
    size: SvgPlanetSizePx,
    active: () => boolean,
    yieldSlice: () => Promise<void>,
  ): Promise<BakedPlanetFramePaths | null> {
    if (!active()) return null;
    let textures = await this.store.probeBakedTextures(def);
    if (!textures) {
      const job = this.texture(def);
      while (active() && !job.step(5).done) await yieldSlice();
      if (!active()) return null;
      textures = await this.store.saveBakedTextures(def, job.result());
    }
    if (!(textures && active())) return null;
    let sphere = await this.store.probeBakedSphere(def, size);
    if (!sphere) {
      const job = this.sphere(def, size);
      while (active() && !job.step(5).done) await yieldSlice();
      if (!active()) return null;
      sphere = await this.store.saveBakedSphere(def, size, job.result());
    }
    return sphere ? { ...textures, ...sphere } : null;
  }

  async emit(
    def: SvgPlanetDefinition,
    size: SvgPlanetSizePx,
    phase: number,
    paths: BakedPlanetFramePaths,
    queue: PendingPlanetPicture[],
    accept: () => boolean,
    requestedMs: number,
  ) {
    if (!accept()) return null;
    const written = await this.store.writeTurningFrame(def, phase, size, paths);
    if (!written) return null;
    if (!accept()) {
      this.store.unlinkTurningFrame(written.path);
      return null;
    }
    queue.push({ path: written.path, phase, requestedMs, ready: false });
    return written;
  }

  loaded(queue: PendingPlanetPicture[], path: string): number | null {
    const item = queue.find((entry) => entry.path === path);
    if (!item || item.ready) return null;
    item.ready = true;
    return Math.max(0, this.now() - item.requestedMs);
  }

  /** Coalesce ready FIFO entries, never showing a newer frame before an older load. */
  promote(queue: PendingPlanetPicture[]): PendingPlanetPicture | null {
    let promoted: PendingPlanetPicture | null = null;
    while (queue[0]?.ready) {
      const next = queue.shift();
      if (next) {
        if (promoted) this.store.unlinkTurningFrame(promoted.path);
        promoted = next;
      }
    }
    return promoted;
  }

  expire(queue: PendingPlanetPicture[], timeoutMs: number): void {
    while (queue.length && this.now() - (queue[0]?.requestedMs ?? this.now()) > timeoutMs) {
      const dropped = queue.shift();
      if (dropped) this.store.unlinkTurningFrame(dropped.path);
    }
  }

  discard(queue: PendingPlanetPicture[]): void {
    for (const item of queue.splice(0)) this.store.unlinkTurningFrame(item.path);
  }
}
