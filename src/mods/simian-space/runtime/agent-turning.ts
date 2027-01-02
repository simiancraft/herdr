import type { AsyncContext, Context, Task } from 'gpui-kit';
import { isWindowVisible } from '../io/herdr.ts';
import type { SvgPlanetAssetStore } from '../io/svg-planet-assets.ts';
import { pictureSize, smallerPicture, textureWidth } from '../model/body/picture-size.ts';
import { PlanetClock } from '../model/body/planet-clock.ts';
import { MAX_RATE, planetUpdateRate, TURN_SEC } from '../model/body/planet-update-rate.ts';
import type {
  BakedPlanetFramePaths,
  SvgPlanetDefinition,
  SvgPlanetSizePx,
} from '../model/body/svg-planet-adapter.ts';
import type { InSight } from '../model/in-sight.ts';
import { type PendingPlanetPicture, PlanetPicturePipeline } from './planet-picture-pipeline.ts';

const MAX_STREAMS = 32;
const MAX_FRAMES = 64;
/** In turns: how far a picture of the next size may be ahead of the one it replaces. */
const HANDOFF_STEP = 1 / 200;
const HANDOFF_TRIES = 12;
const TICK_MS = 16;
const REPAINT_MS = 1000 / MAX_RATE;

interface HeldFrame {
  key: string;
  size: number;
  path: string;
  phase: number;
  paths: BakedPlanetFramePaths | undefined;
  /** What a quiet picture of the same planet shows while this one goes on turning. */
  quiet?: { path: string; size: number } | undefined;
}

/** What to show now, and the pictures to load behind it. */
interface TurningPicture {
  path: string | undefined;
  pending: string[];
  loaded: (path: string) => void;
}

interface Stream {
  def: SvgPlanetDefinition;
  size: SvgPlanetSizePx;
  seen: boolean;
  selected: boolean;
  admitted: boolean;
  previous?: Stream | undefined;
  /** The size on the screen until the first picture of this one. */
  replaces?: Stream | undefined;
  tries: number;
  drawn: number;
  /** The largest disk it fills, in pixels. */
  diameter: number;
  /** One for each place it is drawn at; `undefined` where nothing can hide it. */
  places: (InSight | undefined)[];
  isInSight: boolean;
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
  /** The pictures being prepared; those that wait for another one rest meanwhile. */
  private preparing: Stream[] = [];
  private dirty = false;
  /** The turning asks for no redraw before this. */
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
      stream.diameter = 0;
      stream.places = [];
      stream.selected = false;
    }
  }
  // Only the last picture actually shown is pinned, never a queue or a timer.
  still(id: string, drawn: number) {
    const frame = this.bodies.get(id);
    return frame && fits(frame, drawn) ? frame.path : undefined;
  }
  /**
   * One picture for as long as the planet turns elsewhere, and the last one when it stops. It is a
   * turning picture, too: the drawn planet has other continents.
   */
  quiet(id: string, drawn: number, working: boolean) {
    const frame = this.bodies.get(id);
    if (!frame) return undefined;
    const isTurning = working && this.enabled;
    if (!(isTurning && frame.quiet && fits(frame.quiet, drawn)))
      frame.quiet = { path: frame.path, size: frame.size };
    return fits(frame.quiet, drawn) ? frame.quiet.path : undefined;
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
    inSight?: InSight,
  ): TurningPicture {
    const size = pictureSize(drawn);
    const def = { ...input, bakeWidth: textureWidth(size) };
    const bodyId = id;
    // The largest texture takes long to make for the first time. The planet turns in the size
    // below it from the start and grows sharp when the texture is there.
    const below =
      size === 512 &&
      working &&
      this.bodies.get(bodyId)?.size !== 512 &&
      !this.streams.get(`${def.key}:${size}`)?.displayed
        ? this.demand(input, smallerPicture(size), working, id, selected, diameter, inSight)
        : undefined;
    const held = this.bodies.get(bodyId);
    if (held && held.key !== def.key) this.bodies.delete(bodyId);
    const previous = below
      ? this.streams.get(`${def.key}:${smallerPicture(size)}`)
      : held && held.key === def.key
        ? this.streams.get(`${held.key}:${held.size}`)
        : undefined;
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
        tries: 0,
        drawn,
        diameter,
        places: [],
        isInSight: true,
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
    if (below && !stream.running) stream.previous = previous;
    // A redraw can still be showing the previous size. Retain the new
    // stream and its loading frames until the first one is promoted.
    stream.drawn = Math.max(stream.drawn, drawn);
    place(stream, diameter, inSight);
    stream.selected ||= selected;
    stream.wanted ||= working;
    stream.seen = true;
    this.streams.delete(key);
    this.streams.set(key, stream);
    if (!stream.displayed && previous && previous !== stream && working) {
      previous.wanted = true;
      previous.seen = true;
      place(previous, diameter, inSight);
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
        quiet: held?.key === def.key ? held.quiet : undefined,
      });
      if (this.bodies.size > MAX_FRAMES) {
        const first = this.bodies.keys().next();
        if (!first.done) this.bodies.delete(first.value);
      }
    }
    const shownFrame = this.bodies.get(bodyId);
    // Drawn this large, the pictures of the small sizes are a blur; a sharp still one stands in.
    const tooSmall = size === 512 && (shownFrame?.size ?? 0) < smallerPicture(size);
    return {
      path: working && this.enabled && !tooSmall ? shownFrame?.path : this.still(bodyId, diameter),
      pending: working
        ? [
            ...new Set([
              ...[...stream.pending, ...shown.pending].map((p) => p.path),
              ...(below?.pending ?? []),
            ]),
          ]
        : [],
      loaded: (path: string) => {
        if (stream) this.pipeline.loaded(stream.pending, path);
        if (shown !== stream) this.pipeline.loaded(shown.pending, path);
        below?.loaded(path);
      },
    };
  }
  start(cx: AsyncContext | Context): void {
    if (!('timer' in cx)) return;
    const timer = cx.timer as { every: (ms: number, fn: (cx: Context) => void) => Task };
    const interval = [...this.streams.values()].some((s) => this.allowed(s) && !s.failed)
      ? TICK_MS
      : 250;
    if (this.task && this.interval === interval) return;
    this.task?.cancel();
    this.interval = interval;
    this.task = timer.every(interval, (tick) => this.tick(tick));
  }
  private allowed(s: Stream): boolean {
    return (
      !this.closed && this.enabled && s.wanted && s.admitted && s.isInSight && isWindowVisible()
    );
  }
  // The largest picture takes a minute, so it goes on only while no smaller one is missing, and a
  // smaller one never waits for it. Of the smaller ones the selected planet's comes first. So each
  // waits only for those before it, and no two wait for each other.
  private waits(s: Stream): boolean {
    if (isLargest(s))
      return [...this.streams.values()].some(
        (other) => !isLargest(other) && this.allowed(other) && !(other.failed || other.paths),
      );
    return !s.selected && this.preparing.some((other) => other.selected && !isLargest(other));
  }
  /** One at a time, and beside it the selected planet; the largest counts for itself. */
  private isBusyFor(s: Stream): boolean {
    return this.preparing.some(
      (other) => isLargest(other) === isLargest(s) && (other.selected || !s.selected),
    );
  }
  private tick(cx: Context): void {
    for (const [key, stream] of this.streams)
      if (!stream.seen) {
        stream.wanted = false;
        this.pipeline.discard(stream.pending);
        if (stream.displayed) this.retired.add(stream.displayed);
        this.streams.delete(key);
      }
    this.look();
    const ranked = [...this.streams.values()]
      .filter((s) => s.wanted && s.isInSight)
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
        if (!(this.preparing.includes(s) || this.isBusyFor(s) || this.waits(s)))
          this.prepare(s, cx);
        continue;
      }
      if (!s.running) {
        if (s.previous) {
          s.phase = s.previous.running ? s.previous.clock.phase(now) : s.previous.phase;
          s.replaces = s.previous;
          s.tries = 0;
          s.previous = undefined;
        }
        s.running = true;
        s.clock.reset(now, TURN_SEC, s.phase);
        s.last = -1;
      }
      this.pipeline.expire(s.pending, 5000);
      const promoted = this.pipeline.promote(s.pending);
      if (promoted && this.follows(s, promoted, now)) {
        if (s.displayed) this.retired.add(s.displayed);
        s.displayed = promoted.path;
        s.phase = promoted.phase;
        this.dirty = true;
      }
      const sample = s.clock.sample(now, planetUpdateRate(s.diameter), s.last);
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
    const retained = new Set(
      [...this.bodies.values()].flatMap((frame) => [frame.path, frame.quiet?.path]),
    );
    for (const path of this.retired)
      if (!retained.has(path)) {
        this.pipeline.store.unlinkTurningFrame(path);
        this.retired.delete(path);
      }
    if (this.dirty && now >= this.repaintMs) {
      this.dirty = false;
      // What a tick comes late by is not lost, so that the redraws keep their rate.
      const isLate = now - this.repaintMs < 2 * TICK_MS;
      this.repaintMs = (isLate ? this.repaintMs : now) + REPAINT_MS;
      cx.notify();
    }
  }
  /** Scrolling draws nothing anew, so every tick asks again; all planets of a page share one answer. */
  private look(): void {
    const seen = new Map<InSight, boolean>();
    for (const s of this.streams.values())
      s.isInSight = s.places.some((inSight) => {
        if (inSight === undefined) return true;
        const known = seen.get(inSight) ?? inSight();
        seen.set(inSight, known);
        return known;
      });
  }
  /**
   * Larger pictures take longer to load, so the first one would turn the planet back. It is shown
   * only when it is the next step of the turn; else the stream moves its lead and tries again.
   */
  private follows(s: Stream, picture: PendingPlanetPicture, now: number): boolean {
    const before = s.replaces;
    const ahead = before ? signedTurn(picture.phase - before.phase) : 0;
    if (
      !(before?.displayed && before.running) ||
      s.tries >= HANDOFF_TRIES ||
      (ahead >= 0 && ahead <= HANDOFF_STEP)
    ) {
      s.replaces = undefined;
      return true;
    }
    const lead = signedTurn(picture.phase - before.clock.phase(picture.requestedMs));
    const needed = lead - ahead + HANDOFF_STEP / 2;
    s.clock.reset(now, TURN_SEC, (before.clock.phase(now) + needed + 1) % 1);
    s.last = -1;
    s.tries += 1;
    this.pipeline.store.unlinkTurningFrame(picture.path);
    this.pipeline.discard(s.pending);
    return false;
  }
  private prepare(s: Stream, cx: Context): void {
    this.preparing.push(s);
    cx.spawn(async (task) => {
      try {
        s.paths =
          (await this.pipeline.prepare(
            s.def,
            s.size,
            () => this.allowed(s),
            async () => {
              await task.sleep(0);
              while (this.waits(s) && this.allowed(s)) await task.sleep(50);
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

/** The turning planet shows the largest picture at any size, so its still twin may, too. */
function fits(picture: { size: number }, drawn: number): boolean {
  return picture.size >= 256 || drawn <= (picture.size * 4) / 3;
}

function place(s: Stream, diameter: number, inSight: InSight | undefined): void {
  s.diameter = Math.max(s.diameter, diameter);
  s.places.push(inSight);
}

function isLargest(s: Stream): boolean {
  return s.size === 512;
}

/** A difference of two longitudes, the short way round: from -0.5 to 0.5. */
function signedTurn(difference: number): number {
  return ((((difference + 0.5) % 1) + 1) % 1) - 0.5;
}
