import type { Context } from 'gpui-kit';
import type {
  ActiveShootingStar,
  SkyBlendLayer,
  StarRevealBreath,
} from '../../../lib/simian-herdr-ui/components/galactic-backdrop/galactic-backdrop.ts';
import {
  nextShootingStarDelayMs,
  planShootingStar,
  resolveShootingStarPalette,
  type ShootingStarPlan,
} from '../../../lib/simian-herdr-ui/components/galactic-backdrop/motion.ts';
import type { SkyPlace } from '../../../lib/simian-herdr-ui/components/galactic-backdrop/place.ts';
import { placeRecipe } from '../../../lib/simian-herdr-ui/components/galactic-backdrop/place.ts';
import type { ShootingStarPalette } from '../../../lib/simian-herdr-ui/components/galactic-backdrop/skies.ts';
import { simianSpaceTokens } from '../../../lib/simian-herdr-ui/skins/tokens.ts';

import { isWindowVisible } from '../io/herdr.ts';
import { PlaceSkyStore } from '../io/place-skies.ts';
import { type Backgrounds, ownSky, readBackgrounds } from '../model/backgrounds.ts';
import type { Camera } from '../model/nav/state.ts';
import type { SimianSpaceSnapshot } from '../model/types.ts';

const defaults = readBackgrounds(null);
const BASE_FADE_MS = Math.max(simianSpaceTokens().motion.skyMs, 360);
const DISTANT_REVEAL_DELAY_MS = 140;
const DISTANT_REVEAL_DURATION_MS = 300;
const FOREGROUND_REVEAL_DELAY_MS = 260;
const FOREGROUND_REVEAL_DURATION_MS = 280;
const PLACE_TRANSITION_END_MS = Math.max(
  BASE_FADE_MS,
  FOREGROUND_REVEAL_DELAY_MS + FOREGROUND_REVEAL_DURATION_MS,
);
const METEOR_CLEANUP_BUFFER_MS = 60;
const DEFAULT_VIEWPORT_W = 1280;
const DEFAULT_VIEWPORT_H = 720;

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
  private starReveal: StarRevealBreath | null = null;
  private sequence = 0;
  private cleanupAt = 0;
  private pending: Request | null = null;
  private key: string | null = null;
  private path: string | null = null;
  private loadingImage: string | null = null;
  private loading = false;
  private closed = false;
  private activePalette: ShootingStarPalette = 'cinder';
  private allowMeteors = false;
  private viewportWidth = DEFAULT_VIEWPORT_W;
  private viewportHeight = DEFAULT_VIEWPORT_H;
  private meteorSeq = 0;
  private meteor: { readonly plan: ShootingStarPlan; readonly phase: 'armed' | 'flying' } | null =
    null;
  private meteorEndAt = 0;
  private nextMeteorAt = 0;
  private readonly store: Pick<PlaceSkyStore, 'forPlace'> &
    Partial<Pick<PlaceSkyStore, 'paletteOf'>>;
  private readonly visible: () => boolean;

  constructor(
    store: Pick<PlaceSkyStore, 'forPlace'> &
      Partial<Pick<PlaceSkyStore, 'paletteOf'>> = new PlaceSkyStore(),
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
    viewportWidth?: number,
    viewportHeight?: number,
  ) {
    if (viewportWidth !== undefined && Number.isFinite(viewportWidth) && viewportWidth > 0) {
      this.viewportWidth = viewportWidth;
    }
    if (viewportHeight !== undefined && Number.isFinite(viewportHeight) && viewportHeight > 0) {
      this.viewportHeight = viewportHeight;
    }
    const own = ownSky(camera, prefs);
    const scene = own ? 'cinder' : prefs[camera.tab];
    const image = this.lookup(snapshot, camera, own);
    const target =
      image?.path ?? (scene === 'cygnus' ? 'mods/simian-space/sky-cygnus-base.svg' : null);

    if (scene === 'plain') {
      this.activePalette = 'cinder';
    } else {
      const storedPalette = this.store.paletteOf?.(image?.path ?? null) ?? null;
      let placePalette = storedPalette;
      if (placePalette === null && own && image?.path) {
        const place = placeFor(snapshot, camera);
        if (place !== null) placePalette = placeRecipe(place).palette;
      }
      this.activePalette = resolveShootingStarPalette(scene, placePalette);
    }

    this.allowMeteors = !(reduced || this.closed) && scene !== 'plain';
    if (!this.allowMeteors) {
      this.meteor = null;
      this.meteorEndAt = 0;
      this.nextMeteorAt = 0;
    } else if (this.nextMeteorAt === 0 && this.meteor === null) {
      this.nextMeteorAt = Date.now() + nextShootingStarDelayMs(this.meteorSeq, true);
    }

    if (reduced || this.closed || scene === 'plain') {
      this.base = target;
      this.overlays = [];
      this.starReveal = null;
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
          duration: BASE_FADE_MS,
          easing: 'ease-out',
          mounted: (cx) => this.start(id, cx),
        });
        this.starReveal = {
          id,
          active: false,
          distantDuration: DISTANT_REVEAL_DURATION_MS,
          distantDelay: DISTANT_REVEAL_DELAY_MS,
          foregroundDuration: FOREGROUND_REVEAL_DURATION_MS,
          foregroundDelay: FOREGROUND_REVEAL_DELAY_MS,
        };
      }
    }

    const shootingStar: ActiveShootingStar | null =
      this.allowMeteors && this.meteor !== null
        ? {
            plan: this.meteor.plan,
            phase: this.meteor.phase,
            onMounted: (cx) => this.launchMeteor(this.meteor?.plan.sequence ?? 0, cx),
          }
        : null;

    return {
      scene,
      palette: this.activePalette,
      path: this.base ?? (scene === 'cygnus' ? 'mods/simian-space/sky-cinder-base.svg' : null),
      overlays: this.overlays,
      starReveal: this.starReveal,
      shootingStar,
      preload: image?.preload ?? null,
      loaded: (cx: Context) => image?.loaded(cx),
    };
  }

  /** Manually launches one color-matched shooting star on the active sky (returns null if paused or hidden). */
  triggerShootingStar(cx?: Context): ShootingStarPlan | null {
    if (!(this.allowMeteors && this.visible()) || this.closed) return null;
    const plan = planShootingStar(
      ++this.meteorSeq,
      this.viewportWidth,
      this.viewportHeight,
      this.activePalette,
    );
    this.meteor = { plan, phase: 'armed' };
    this.meteorEndAt = 0;
    this.nextMeteorAt = 0;
    if (cx && typeof cx.notify === 'function') cx.notify();
    return plan;
  }

  private launchMeteor(sequence: number, cx: Context): void {
    if (
      this.closed ||
      !this.allowMeteors ||
      !this.visible() ||
      this.meteor === null ||
      this.meteor.plan.sequence !== sequence ||
      this.meteor.phase !== 'armed'
    )
      return;
    this.meteor = { plan: this.meteor.plan, phase: 'flying' };
    this.meteorEndAt = Date.now() + this.meteor.plan.flightMs + METEOR_CLEANUP_BUFFER_MS;
    cx.notify();
  }

  private start(id: number, cx: Context) {
    const top = this.overlays.at(-1);
    if (this.closed || !top || id !== top.id || top.active || !this.visible()) return;
    this.overlays = [...this.overlays.slice(0, -1), { ...top, active: true }];
    if (this.starReveal && this.starReveal.id === id) {
      this.starReveal = { ...this.starReveal, active: true };
    }
    this.cleanupAt = Date.now() + PLACE_TRANSITION_END_MS + 32;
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
    const now = Date.now();
    const visible = this.visible();
    if (!visible && this.meteor !== null) {
      this.meteor = null;
      this.meteorEndAt = 0;
    }
    const layer = this.overlays.at(-1);
    if (layer && !this.closed && visible) {
      if (!layer.active) this.start(layer.id, cx);
      else if (now >= this.cleanupAt) {
        this.base = layer.path;
        this.overlays = [];
        this.starReveal = null;
        cx.notify();
      }
    }
    if (!this.closed && visible && this.allowMeteors) {
      if (this.meteor !== null) {
        if (this.meteor.phase === 'armed') {
          this.launchMeteor(this.meteor.plan.sequence, cx);
        } else if (this.meteorEndAt > 0 && now >= this.meteorEndAt) {
          this.meteor = null;
          this.meteorEndAt = 0;
          this.nextMeteorAt = now + nextShootingStarDelayMs(this.meteorSeq, false);
          cx.notify();
        }
      } else if (this.nextMeteorAt > 0 && now >= this.nextMeteorAt) {
        this.triggerShootingStar(cx);
      }
    }
    const request = this.pending;
    if (this.closed || this.loading || !visible) return;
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
    this.starReveal = null;
    this.meteor = null;
    this.meteorEndAt = 0;
    this.nextMeteorAt = 0;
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
