import type { AsyncContext, Context, Task } from 'gpui-kit';
import { isWindowVisible } from '../io/herdr.ts';
import type { SvgPlanetAssetStore } from '../io/svg-planet-assets.ts';
import { PlanetClock } from '../model/body/planet-clock.ts';
import { planetUpdateRate } from '../model/body/planet-update-rate.ts';
import type {
  BakedPlanetFramePaths,
  SvgPlanetDefinition,
} from '../model/body/svg-planet-adapter.ts';
import { type PendingPlanetPicture, PlanetPicturePipeline } from './planet-picture-pipeline.ts';

const MAX_STREAMS = 32;
const MAX_FRAMES = 64;

interface HeldFrame {
  key: string;
  size: number;
  path: string;
  phase: number;
  paths: BakedPlanetFramePaths | undefined;
}

interface Stream {
  def: SvgPlanetDefinition;
  size: 32 | 96 | 256;
  seen: boolean;
  selected: boolean;
  admitted: boolean;
  previous?: Stream | undefined;
  drawn: number;
  wanted: boolean;
  running: boolean;
  clock: PlanetClock;
  phase: number;
  last: number;
  displayed?: string | undefined;
  pending: PendingPlanetPicture[];
  paths?: BakedPlanetFramePaths | undefined;
  writing: boolean;
  failed: boolean;
}

/** One timer owns all visible Agents picture streams. Render only declares demand. */
export class AgentTurning {
  private readonly pipeline: PlanetPicturePipeline;
  private readonly streams = new Map<string, Stream>();
  private task: Task | null = null;
  private interval = 0;
  private readonly bodies = new Map<string, HeldFrame>();
  private readonly retired = new Set<string>();
  private enabled = false;
  private screenOpen = false;
  private closed = false;
  /** Prepares one picture at a time, and the selected planet beside it while the other rests. */
  private preparing: Stream[] = [];
  private dirty = false;
  private repaintMs = 0;
  constructor(store: SvgPlanetAssetStore, clock?: () => number) {
    this.pipeline = new PlanetPicturePipeline(store, clock ? { clock } : {});
  }
  begin(enabled: boolean, screenOpen = enabled): void {
    if (screenOpen && !this.screenOpen)
      for (const stream of this.streams.values()) stream.failed = false;
    this.screenOpen = screenOpen;
    this.enabled = enabled;

    for (const stream of this.streams.values()) {
      stream.wanted = false;
      stream.seen = false;
      stream.drawn = 0;
      stream.selected = false;
    }
  }
  // Only the last picture actually shown is pinned, never a queue or a timer.
  still(id: string, drawn: number) {
    const frame = this.bodies.get(id);
    // The turning planet shows the largest picture at any size, so its still twin may, too.
    return frame && (frame.size === 256 || drawn <= (frame.size * 4) / 3) ? frame.path : undefined;
  }
  prune(keep: (id: string) => boolean) {
    for (const id of this.bodies.keys()) if (!keep(id)) this.bodies.delete(id);
  }
  demand(
    input: SvgPlanetDefinition,
    drawn: number,
    working: boolean,
    id = input.key,
    selected = false,
    diameter = drawn,
  ) {
    const size = drawn <= 32 ? 32 : drawn >= 256 ? 256 : 96;
    const def = { ...input, bakeWidth: size === 256 ? 256 : 128 };
    const bodyId = id;
    const held = this.bodies.get(bodyId);
    if (held && held.key !== def.key) this.bodies.delete(bodyId);
    const previous =
      held && held.key === def.key ? this.streams.get(`${held.key}:${held.size}`) : undefined;
    const key = `${def.key}:${size}`;
    let stream = this.streams.get(key);
    if (!stream) {
      stream = {
        def,
        size,
        seen: true,
        selected,
        admitted: false,
        previous,
        drawn,
        wanted: false,
        running: false,
        clock: new PlanetClock(),
        phase: held?.phase ?? 0,
        last: -1,
        pending: [],
        writing: false,
        failed: false,
      };
      this.streams.set(key, stream);
    }
    // A redraw can still be showing the previous size. Retain the new
    // stream and its loading frames until the first one is promoted.
    stream.drawn = Math.max(stream.drawn, drawn);
    stream.selected ||= selected;
    stream.wanted ||= working;
    stream.seen = true;
    this.streams.delete(key);
    this.streams.set(key, stream);
    if (!stream.displayed && previous && previous !== stream && working) {
      previous.wanted = true;
      previous.seen = true;
    }
    const shown = stream.displayed ? stream : (previous ?? stream);
    if (working && this.enabled && stream.displayed && held?.path !== stream.displayed) {
      this.bodies.delete(bodyId);
      this.bodies.set(bodyId, {
        key: def.key,
        size,
        path: stream.displayed,
        phase: stream.phase,
        paths: stream.paths,
      });
      if (this.bodies.size > MAX_FRAMES) {
        const first = this.bodies.keys().next();
        if (!first.done) this.bodies.delete(first.value);
      }
    }
    return {
      path: working && this.enabled ? this.bodies.get(bodyId)?.path : this.still(bodyId, diameter),
      pending: working
        ? [...new Set([...stream.pending, ...shown.pending].map((p) => p.path))]
        : [],
      loaded: (path: string) => {
        if (stream) this.pipeline.loaded(stream.pending, path);
        if (shown !== stream) this.pipeline.loaded(shown.pending, path);
      },
    };
  }
  start(cx: AsyncContext | Context): void {
    if (!('timer' in cx)) return;
    const timer = cx.timer as { every: (ms: number, fn: (cx: Context) => void) => Task };
    const interval = [...this.streams.values()].some((s) => this.allowed(s) && !s.failed)
      ? 16
      : 250;
    if (this.task && this.interval === interval) return;
    this.task?.cancel();
    this.interval = interval;
    this.task = timer.every(interval, (tick) => this.tick(tick));
  }
  private allowed(s: Stream): boolean {
    return !this.closed && this.enabled && s.wanted && s.admitted && isWindowVisible();
  }
  private tick(cx: Context): void {
    for (const [key, stream] of this.streams)
      if (!stream.seen) {
        stream.wanted = false;
        this.pipeline.discard(stream.pending);
        if (stream.displayed) this.retired.add(stream.displayed);
        this.streams.delete(key);
      }
    const ranked = [...this.streams.values()]
      .filter((s) => s.wanted)
      .sort(
        (a, b) =>
          Number(b.selected) - Number(a.selected) ||
          b.drawn - a.drawn ||
          Number(b.running) - Number(a.running),
      );
    const admitted = new Set(ranked.slice(0, MAX_STREAMS));
    for (const s of this.streams.values()) s.admitted = admitted.has(s);
    this.start(cx);
    const now = this.pipeline.now();
    for (const s of this.streams.values()) {
      if (!this.allowed(s) || s.failed) {
        if (s.running) {
          s.running = false;
          this.pipeline.discard(s.pending);
        }
        continue;
      }
      if (!s.paths) {
        const busy = s.selected
          ? this.preparing.some((p) => p.selected)
          : this.preparing.length > 0;
        if (!(busy || this.preparing.includes(s))) this.prepare(s, cx);
        continue;
      }
      if (!s.running) {
        if (s.previous) {
          s.phase = s.previous.running ? s.previous.clock.phase(now) : s.previous.phase;
          s.previous = undefined;
        }
        s.running = true;
        s.clock.reset(now, 60, s.phase);
        s.last = -1;
      }
      this.pipeline.expire(s.pending, 5000);
      const promoted = this.pipeline.promote(s.pending);
      if (promoted) {
        if (s.displayed) this.retired.add(s.displayed);
        s.displayed = promoted.path;
        s.phase = promoted.phase;
        this.dirty = true;
      }
      const sample = s.clock.sample(now, planetUpdateRate(s.drawn), s.last);
      if (sample === null || s.writing || s.pending.length >= 3) continue;
      s.last = sample;
      s.writing = true;
      const paths = s.paths;
      cx.spawn(async () => {
        try {
          const result = await this.pipeline.emit(
            s.def,
            s.size,
            s.clock.phase(sample),
            paths,
            s.pending,
            () => this.allowed(s),
            now,
          );
          if (result) this.dirty = true;
        } catch {
          s.failed = true;
        } finally {
          s.writing = false;
        }
      });
    }
    const retained = new Set(Array.from(this.bodies.values(), (frame) => frame.path));
    for (const path of this.retired)
      if (!retained.has(path)) {
        this.pipeline.store.unlinkTurningFrame(path);
        this.retired.delete(path);
      }
    if (this.dirty && now - this.repaintMs >= 1000 / 24) {
      this.dirty = false;
      this.repaintMs = now;
      cx.notify();
    }
  }
  private prepare(s: Stream, cx: Context): void {
    this.preparing.push(s);
    const rests = () => !s.selected && this.preparing.some((p) => p.selected);
    cx.spawn(async (task) => {
      try {
        s.paths =
          (await this.pipeline.prepare(
            s.def,
            s.size,
            () => this.allowed(s),
            async () => {
              await task.sleep(0);
              while (rests() && this.allowed(s)) await task.sleep(50);
            },
          )) ?? undefined;
        if (!s.paths && this.allowed(s)) s.failed = true;
        const protectedPaths = [...this.streams.values(), ...this.bodies.values()].flatMap(
          (stream) => (stream.paths ? Object.values(stream.paths) : []),
        );
        await this.pipeline.store.trimBakes?.(protectedPaths);
      } catch {
        if (this.allowed(s)) s.failed = true;
      } finally {
        this.preparing = this.preparing.filter((p) => p !== s);
      }
    });
  }
  close(): void {
    this.closed = true;
    this.task?.cancel();
    for (const s of this.streams.values()) {
      this.pipeline.discard(s.pending);
      if (s.displayed) this.retired.add(s.displayed);
    }
    for (const path of this.retired) this.pipeline.store.unlinkTurningFrame(path);
    this.retired.clear();
    this.bodies.clear();
    this.streams.clear();
  }
}
