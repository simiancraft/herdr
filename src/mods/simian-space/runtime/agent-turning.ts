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
  private readonly bodies = new Map<string, string | undefined>();
  private readonly retired = new Set<string>();
  private readonly bodyStreams = new Map<string, Stream>();
  private readonly seenBodies = new Set<string>();
  private enabled = false;
  private screenOpen = false;
  private closed = false;
  private baking = false;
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
    this.seenBodies.clear();
    for (const stream of this.streams.values()) {
      stream.wanted = false;
      stream.seen = false;
      stream.drawn = 0;
      stream.selected = false;
    }
  }
  demand(
    input: SvgPlanetDefinition,
    drawn: number,
    working: boolean,
    id = input.key,
    selected = false,
  ) {
    const size = drawn <= 32 ? 32 : drawn >= 256 ? 256 : 96;
    const def = { ...input, bakeWidth: size === 256 ? 256 : 128 };
    const bodyId = id;
    this.seenBodies.add(bodyId);
    const previous = this.bodyStreams.get(bodyId);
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
        phase: 0,
        last: -1,
        pending: [],
        writing: false,
        failed: false,
      };
      this.streams.set(key, stream);
    }
    if (previous && previous !== stream && previous.size !== stream.size && !stream.wanted) {
      stream.previous = previous;
      stream.running = false;
      this.pipeline.discard(stream.pending);
      if (stream.displayed) this.retired.add(stream.displayed);
      stream.displayed = undefined;
    }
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
    if (working && stream.displayed) this.bodyStreams.set(bodyId, stream);
    if (working && shown.displayed) this.bodies.set(bodyId, shown.displayed);
    return {
      path: this.bodies.get(bodyId),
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
    for (const id of this.bodies.keys())
      if (!this.seenBodies.has(id)) {
        this.bodies.delete(id);
        this.bodyStreams.delete(id);
      }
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
        if (!(this.baking || s.failed)) this.prepare(s, cx);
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
    const retained = new Set(this.bodies.values());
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
    this.baking = true;
    cx.spawn(async (task) => {
      try {
        s.paths =
          (await this.pipeline.prepare(
            s.def,
            s.size,
            () => this.allowed(s),
            () => task.sleep(0),
          )) ?? undefined;
        if (!s.paths && this.allowed(s)) s.failed = true;
        const protectedPaths = [...this.streams.values(), ...this.bodyStreams.values()].flatMap(
          (stream) => (stream.paths ? Object.values(stream.paths) : []),
        );
        await this.pipeline.store.trimBakes?.(protectedPaths);
      } catch {
        if (this.allowed(s)) s.failed = true;
      } finally {
        this.baking = false;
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
    this.bodyStreams.clear();
    this.streams.clear();
  }
}
