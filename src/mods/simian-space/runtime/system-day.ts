/**
 * What one window keeps for the solar system screen: the shown measure, the fold, the styles of
 * the planets, and the day's series, computed once per changed record or passed minute. Reading
 * the record and naming the agents whose past is shown happen between renders, never inside one.
 */

import { type Context, div, type NativeElement } from 'gpui-kit';
import {
  createKitHost,
  formatPartAddress,
  type KitHost,
} from '../../../lib/simian-herdr-ui/adapter/host.ts';
import type { KitRenderContext } from '../../../lib/simian-herdr-ui/adapter/render-part.ts';
import type { TrendPoint } from '../../../lib/simian-herdr-ui/behaviors/trend-geometry.ts';
import { SIMIAN_SPACE_SKIN } from '../../../lib/simian-herdr-ui/skins/simian-space/skin.ts';
import { simianSpaceTokens } from '../../../lib/simian-herdr-ui/skins/tokens.ts';
import { PROVIDERS } from '../model/body/agent-palettes.ts';
import { demoHistoryDays, demoStartMs, demoTrail } from '../model/demo/system-day.ts';
import { type HeldOrder, holdOrder } from '../model/held-order.ts';
import type { HistoryDayRecord } from '../model/history/types.ts';
import { isHostUnavailable } from '../model/select/availability.ts';
import type { ChartQuestion } from '../model/select/lens.ts';
import { openBody } from '../model/select/planet-steps.ts';
import type { SnapshotIndex } from '../model/select/snapshot-index.ts';
import { needsPerson } from '../model/select/subtree.ts';
import type { AgentTrail, AgentTrailState } from '../model/session/trail.ts';
import { buildSystemDay, type SystemDay } from '../model/system/day.ts';
import { assignLineStyles, type LineStyle, prominentLines } from '../model/system/styles.ts';
import {
  contextLimitOf,
  contextPoints,
  type NoValue,
  type TokenHours,
  tokenHours,
  whyNoContext,
  whyNoTokens,
} from '../model/system/trail-series.ts';
import { type Measure, planetFacts } from '../model/system/words.ts';
import type { Body, SimianSpaceSnapshot } from '../model/types.ts';
import { quietInk, readableInk, SERIES_EXTRA_COLORS, uiTokens } from '../ui/tokens.ts';
import {
  type BandProps,
  renderSystemBand,
  systemBandHeight,
} from '../views/universe/band/system-band.ts';
import type { BandLine, BandModel, SystemRow, SystemScene } from '../views/universe/band/types.ts';
import { KeptView } from './kept-view.ts';
import { type LoadDays, StoredDays } from './stored-days.ts';
import { VisitScroll } from './visit-scroll.ts';
import type { WholeWindow } from './whole-window.ts';

/** Where a planet's past comes from. */
interface TrailSource {
  agentTrail(address: string): AgentTrailState;
  wantTrails(addresses: readonly string[]): void;
}

export interface SystemDayOptions {
  /** The recorder's days that are not stored yet. */
  readonly unsaved: () => readonly HistoryDayRecord[];
  /** Says that the recorder's last save failed. */
  readonly saveFailure?: () => string | undefined;
  readonly trails: TrailSource;
  readonly load?: LoadDays;
  /** For a press in the band, which has a view of its own. */
  readonly wholeWindow?: WholeWindow;
  /** Gives the keyboard of a pressed part back to the window. */
  readonly returnKeys?: () => void;
}

export interface SystemSceneInput {
  readonly snapshot: SimianSpaceSnapshot;
  readonly index: SnapshotIndex;
  readonly systemId: string;
  readonly selectedId: string | null;
  /** What the system is asked and can answer; the chart turns to it. */
  readonly question: ChartQuestion | null;
  readonly demo: boolean;
  readonly nowMs: number;
  readonly canvasHeight: number;
  /** The provider of a planet's picture, whose color it takes where free. */
  readonly provider: (body: Body) => string;
  readonly reducedMotion: boolean;
}

/** Below this much canvas the band folds by itself: a window about 760 px high. */
const LOW_CANVAS_H = 620;
/** Today and the day before hold the last 24 hours. */
const STORED_DAYS = 2;
const TRAIL_SLOT_MS = 10 * 60_000;
const QUIET_CONTRAST = 3.2;
const CHARTS: Readonly<Record<ChartQuestion, Measure>> = {
  consumption: 'tokens',
  context: 'context',
};
const NO_HOURS: ReadonlySet<number> = new Set();
/** One object for all renders: the chart keeps its shapes and paths only while it stays the same. */
const KIT_TOKENS = simianSpaceTokens();

type Planets = readonly Body[];

interface HeldDay {
  readonly key: string;
  /** The planets and the source it was computed for; a day of others is never shown. */
  readonly of: string;
  readonly value: SystemDay;
}

export class SystemDayView {
  private measure: Measure = 'working';
  private question: ChartQuestion | null = null;
  /** The chart last chosen by hand, which comes back with the end of a question. */
  private ownMeasure: Measure = 'working';
  private fold: boolean | null = null;
  private readingX: number | null = null;
  private pointedId: string | null = null;
  private isNamePointed = false;
  /** The system and tab whose chart is one line for this visit, as it had no record. */
  private oneLine: string | null = null;
  /** The lines that stand out in the shown tab, for this visit; none until all are read. */
  private prominent: readonly string[] = [];
  private readonly inks = new Map<string, Pick<BandLine, 'color' | 'faintColor'>>();
  private readingMoved = false;
  /** The reading moved since the last full render; one more is owed once it rests. */
  private owesRender = false;
  private readonly host: KitHost = createKitHost();
  /** The planet asked into view last; the row carries out each turn once. */
  private asks: SystemRow['reveal'] = null;
  /** The selected planet each row was last drawn with: only a new choice moves a row. */
  private readonly chosen = new Map<string, string | null>();
  /** The planet whose own screen was shown just before. */
  private cameFrom: string | null = null;
  private readonly stored: StoredDays;
  private shown = false;
  private demo = false;
  private nowMs = 0;
  private wanted: readonly string[] = [];
  private asked = '';
  private styles: ReadonlyMap<string, LineStyle> = new Map();
  private day: HeldDay | null = null;
  private planets: Planets = [];
  /** The row's order for this visit; none while the screen is left. */
  private order: HeldOrder | null = null;
  private demoDays: { readonly key: string; readonly value: readonly HistoryDayRecord[] } | null =
    null;
  private readonly demoTrails = new Map<
    string,
    { readonly at: number; readonly trail: AgentTrail }
  >();
  private contexts = new WeakMap<
    AgentTrail,
    { toMs: number; byLimit: Map<number | null, readonly TrendPoint[]> }
  >();
  private tokens = new WeakMap<AgentTrail, { day: SystemDay; value: TokenHours }>();

  /**
   * The band has a view of its own while its lines stay the same: a pointer that reads the
   * chart redraws the band and not the cards, and moving planets do not redraw the chart.
   */
  private readonly bandView = new KeptView(() => this.drawBand());
  private readonly scroll = new VisitScroll();
  private bandProps: BandProps | null = null;
  /** The part with the keys, as the band was last drawn. */
  private drawnFocus: string | null = null;
  private readonly options: SystemDayOptions;

  constructor(options: SystemDayOptions) {
    this.options = options;
    this.stored = new StoredDays(STORED_DAYS, options.load);
  }

  /** Call before each frame; `scene` marks the screen as shown again. */
  begin(): void {
    this.shown = false;
  }

  /** True when only the reading or the row moved: such a render may reuse the agents just read. */
  takeReadingMove(): boolean {
    const moved = this.readingMoved;
    this.readingMoved = false;
    this.owesRender = moved;
    return moved;
  }

  /** Everything the screen draws for one system, from what is already held. */
  scene(input: SystemSceneInput): SystemScene {
    const { index, systemId, nowMs, demo } = input;
    this.shown = true;
    this.demo = demo;
    this.nowMs = nowMs;
    this.turnTo(input.question);
    const planets = index.peersBySystem.get(systemId) ?? [];
    this.planets = planets;
    const day = this.systemDay();
    const styles = this.stylesOf(planets, input.provider, index);
    const before = this.order;
    const scope = scopeOf(input);
    const order = holdOrder(
      before,
      scope,
      planets.map((body) => body.id),
      (id) => {
        const body = index.bodyById.get(id);
        return body !== undefined && needsPerson(body, index);
      },
    );
    this.order = order;
    // The row keeps its place, but for the planet the person comes from or has just chosen.
    const arrives = before === null || before.scope !== scope || before.ids.length === 0;
    const { selectedId } = input;
    const isNewChoice = this.chosen.get(scope) !== selectedId;
    this.chosen.set(scope, selectedId);
    const wanted = (arrives ? this.cameFrom : null) ?? (isNewChoice ? selectedId : null);
    if (arrives) this.cameFrom = null;
    const planetId = index.bodyById.get(wanted ?? '')?.rootPlanetId;
    if (planetId !== undefined && planetId !== null && order.ids.includes(planetId)) {
      this.ask(planetId, !arrives);
    }
    const byId = new Map(planets.map((body) => [body.id, body]));
    const rowId = `system-row-${scope}`;
    return {
      planets: order.ids.flatMap((id) => byId.get(id) ?? []),
      styles,
      band: this.band(planets, day, input),
      scroll: this.scroll.frame(scope),
      row: {
        id: rowId,
        context: this.context(input.reducedMotion),
        reveal: this.asks !== null && order.ids.includes(this.asks.id) ? this.asks : null,
        onMove: () => {
          this.readingMoved = true;
          this.returnKeysOfArrow(rowId);
        },
        ink: ({ color }) => this.lineInk(color),
      },
      facts: (body) => {
        const workstation = input.snapshot.workstations.find((ws) => ws.bodyIds.includes(body.id));
        return planetFacts({
          day: day.planets.get(body.id),
          isUnreadable: this.readFailure(day) !== undefined,
          sinceMs: body.createdMs ?? (demo ? demoStartMs(body.address, nowMs) : null),
          nowMs,
          repository: workstation?.repository ?? null,
          branch: body.branch ?? workstation?.branch ?? null,
        });
      },
    };
  }

  /**
   * Call with the person's choice whenever it may have changed, on every screen. Once it is another
   * one, the chart last chosen by hand comes back, before the question or during it. Numbers that
   * are missing for a moment are no other choice.
   */
  keepQuestion(chosen: ChartQuestion | null): void {
    const { question } = this;
    if (question === null || question === chosen) return;
    this.question = null;
    if (this.measure === CHARTS[question]) this.show(this.ownMeasure);
  }

  /** A question turns the chart once, where it is answered first, so another can be chosen then. */
  private turnTo(question: ChartQuestion | null): void {
    if (question === null || question === this.question) return;
    this.keepQuestion(question);
    this.question = question;
    if (this.measure !== CHARTS[question]) this.show(CHARTS[question]);
  }

  private show(measure: Measure): void {
    this.measure = measure;
    this.readingX = null;
    this.pointedId = null;
    this.prominent = [];
  }

  /** A pressed chart or mark holds the keyboard. */
  hasFocus(): boolean {
    return this.host.hasFocusedPart();
  }

  clearFocus(): void {
    this.host.clearFocus();
  }

  // An arrow leaves at the end of the row, and a focus that leaves with it would end every key.
  private returnKeysOfArrow(rowId: string): void {
    const focused = this.host.focusedPartAddress();
    const arrows = ['previous', 'next'].map((slot) => formatPartAddress(rowId, slot, ''));
    if (focused !== null && arrows.includes(focused)) this.options.returnKeys?.();
  }

  /** The band and the height it takes. */
  placeBand(props: BandProps): { readonly node: NativeElement; readonly height: number } {
    this.bandProps = props;
    const height = systemBandHeight(props);
    const part = this.bandView.place(bandKey(props));
    return { node: 'release' in part ? div().w_full().flex_none().child(part) : part, height };
  }

  // Runs in the band's own view too, long after the render that gave the props. That view stays
  // while the lines do, so a press asks for the handlers of the newest render.
  private drawBand(): NativeElement {
    const drawn = this.bandProps;
    if (drawn === null) return div();
    this.drawnFocus = this.host.focusedPartAddress();
    const newest = (): BandProps => this.bandProps ?? drawn;
    const { wholeWindow } = this.options;
    return renderSystemBand({
      ...drawn,
      band: {
        ...drawn.band,
        readingX: this.readingX,
        pointedId: this.pointedId,
        isNamePointed: this.isNamePointed,
        onMeasure: (next, cx) => newest().band.onMeasure(next, wholeWindow?.insteadOf(cx) ?? cx),
        onFold: (folded, cx) => newest().band.onFold(folded, wholeWindow?.insteadOf(cx) ?? cx),
        onShowChart: (cx) => newest().band.onShowChart(wholeWindow?.insteadOf(cx) ?? cx),
      },
      onSelect: (bodyId, cx) => newest().onSelect(bodyId, wholeWindow?.insteadOf(cx) ?? cx),
      onOpenData: (cx) => newest().onOpenData(wholeWindow?.insteadOf(cx) ?? cx),
    });
  }

  /** The styles of a system's planets, which they keep on every screen until they end. */
  stylesOf(
    planets: readonly Body[],
    provider: (body: Body) => string,
    index: SnapshotIndex,
  ): ReadonlyMap<string, LineStyle> {
    this.styles = assignLineStyles(
      new Map([...this.styles].filter(([id]) => openBody(index, id) !== null)),
      planets.map((body) => ({ id: body.id, own: ownColor(provider(body)) })),
      palette(),
    );
    return this.styles;
  }

  /** Between renders: reads the record and names the shown agents. */
  flush(cx: Context): void {
    this.scroll.tend();
    // The band's own view does not hear that the keys went elsewhere, and would keep the frame.
    const keysMoved = this.shown && this.host.focusedPartAddress() !== this.drawnFocus;
    if (keysMoved && !(this.bandView.redraw() && this.bandView.placed)) cx.notify();
    this.bandView.flush(cx);
    this.askTrails(this.shown && !this.demo ? this.wanted : []);
    if (!this.shown) {
      this.leave();
      return;
    }
    if (this.day?.key !== this.dayKey()) {
      this.day = this.computeDay();
      cx.notify();
    }
    if (this.owesRender) cx.notify();
    if (!this.demo) this.stored.open(this.nowMs, cx);
  }

  /** The person looks away: the next visit orders the row and picks the lines anew. */
  leave(): void {
    this.order = null;
    this.prominent = [];
    this.pointedId = null;
    this.oneLine = null;
    this.scroll.leave();
    this.bandView.renew();
  }

  /** Names the planet whose own screen was left last; its card is in view on the way back. */
  comeFrom(bodyId: string | null): void {
    this.cameFrom = bodyId;
  }

  /** Brings a planet's card into view, also when it was chosen before and lies outside now. */
  reveal(planetId: string): void {
    if (this.order?.ids.includes(planetId) === true) this.ask(planetId, true);
  }

  private ask(id: string, glide: boolean): void {
    this.asks = { id, turn: (this.asks?.turn ?? 0) + 1, glide };
  }

  close(): void {
    this.askTrails([]);
    this.stored.close();
    this.bandView.release();
    this.scroll.release();
    this.host.dispose();
  }

  private askTrails(addresses: readonly string[]): void {
    const key = addresses.join(' ');
    if (key === this.asked) return;
    this.asked = key;
    this.options.trails.wantTrails(addresses);
  }

  // The same planets keep the day they have; `flush` computes the next one between renders.
  private systemDay(): SystemDay {
    if (this.day?.of !== this.shownPlanets()) this.day = this.computeDay();
    return this.day.value;
  }

  private shownPlanets(): string {
    const source = this.demo ? 'demo' : this.stored.days === null ? 'unread' : 'live';
    return `${source}/${this.planets.map((body) => body.id).join(',')}`;
  }

  // Another minute, another record, or another state of a planet makes another day.
  private dayKey(): string {
    const states = this.planets.map((body) => body.status).join(',');
    return `${this.shownPlanets()}/${Math.floor(this.nowMs / 60_000)}/${this.stored.revision}/${states}`;
  }

  private computeDay(): HeldDay {
    const { planets, nowMs } = this;
    let days: readonly HistoryDayRecord[];
    if (this.demo) {
      const demoKey = `${Math.floor(nowMs / TRAIL_SLOT_MS)}/${planets.map((b) => b.id).join(',')}`;
      if (this.demoDays?.key !== demoKey) {
        this.demoDays = { key: demoKey, value: demoHistoryDays(planets, nowMs) };
      }
      days = this.demoDays.value;
    } else {
      days = [...(this.stored.days ?? []), ...this.options.unsaved()];
    }
    return {
      key: this.dayKey(),
      of: this.shownPlanets(),
      value: buildSystemDay({ days, planets, nowMs }),
    };
  }

  private band(planets: Planets, day: SystemDay, input: SystemSceneInput): BandModel {
    const measure = this.measure;
    const off = input.snapshot.usage === 'off' && (measure === 'context' || measure === 'tokens');
    const without = new Map<string, string[]>();
    const missing = (body: Body, why: Missing): void => {
      const reason = missingText(body, why);
      without.set(reason, [...(without.get(reason) ?? []), body.label]);
    };
    let waiting = false;
    let lines: BandLine[] = [];
    const trails = new Map<string, AgentTrail>();
    this.wanted = [];
    for (const body of planets) {
      const style = this.styles.get(body.id);
      if (style === undefined) continue;
      const base = {
        id: body.id,
        label: body.label,
        ...this.lineInk(style.color),
        mark: style.mark,
        dash: style.dash,
        emphasis: 'normal' as const,
      };
      if (measure === 'working' || measure === 'turns' || measure === 'waiting') {
        const planet = day.planets.get(body.id);
        if (planet?.known !== true) continue;
        const { partial, missed } = planet;
        lines.push({ ...base, points: planet[measure], partial, missed });
        continue;
      }
      if (off) continue;
      this.wanted = [...this.wanted, body.address];
      const state = this.trailState(body, input);
      const trail =
        state.kind === 'ready' ? state.trail : state.kind === 'failed' ? state.last : null;
      if (trail === null) {
        // The switch was turned on a moment ago: `off` is a read that has not begun.
        const why = state.kind === 'off' || state.kind === 'ready' ? 'waiting' : state.kind;
        waiting ||= why === 'waiting';
        missing(body, why);
        continue;
      }
      if (measure === 'context') {
        const limit = contextLimitOf(trail, body.contextCapacity);
        const points = this.contextSeries(trail, null, day);
        if (points.length === 0) missing(body, whyNoContext(trail, day.toMs));
        else {
          if (limit === null) missing(body, 'no-limit');
          lines.push({ ...base, points, partial: NO_HOURS, limit });
          trails.set(body.id, trail);
        }
      } else {
        const hours = this.tokenSeries(trail, day);
        const isBlank = hours.points.every((point) => point.y === null);
        // An agent whose hours at work are all gaps is no quiet one, though its other hours are 0.
        if (hours.onlyWritten.size > 0 && !hours.points.some((point) => (point.y ?? 0) > 0))
          missing(body, 'only-written');
        else if (isBlank) missing(body, whyNoTokens(trail, day.fromMs));
        if (isBlank) continue;
        lines.push({ ...base, ...hours });
      }
    }
    // One scale for all: percent only where every agent says how many tokens fit.
    const contextInTokens = measure === 'context' && lines.some((line) => line.limit === null);
    if (measure === 'context' && !contextInTokens) {
      lines = lines.map((line) => {
        const trail = trails.get(line.id);
        return trail === undefined
          ? line
          : { ...line, points: this.contextSeries(trail, line.limit ?? null, day) };
      });
    }
    const loaded = input.demo || this.stored.days !== null;
    const ofRecord = measure === 'working' || measure === 'turns' || measure === 'waiting';
    const prominent = prominentLines(this.prominent, lines);
    this.prominent = loaded && !waiting ? prominent : [];
    lines = lines.map((line) => {
      if (line.id === input.selectedId) return { ...line, emphasis: 'strong' };
      return prominent.includes(line.id) ? line : { ...line, emphasis: 'faint' };
    });
    // The count holds where a long list of names is cut off.
    const notes = [...without].map(([reason, names]) =>
      names.length === 1
        ? `${reason}: ${names[0]}`
        : `${reason} (${names.length}): ${names.join(', ')}`,
    );
    const saveFailure = input.demo ? undefined : this.options.saveFailure?.();
    if (ofRecord && saveFailure !== undefined) notes.unshift(saveFailure);
    return {
      measure,
      contextInTokens,
      line: loaded && !off && !waiting ? this.chartLine(scopeOf(input), lines) : null,
      folded: this.fold ?? input.canvasHeight < LOW_CANVAS_H,
      recording: !input.demo,
      loaded,
      usageOff: off,
      reading: waiting,
      day,
      planetCount: planets.length,
      lines,
      notes,
      readFailure: ofRecord ? this.readFailure(day) : undefined,
      totals: totals(planets, day, input.index),
      readingX: this.readingX,
      pointedId: this.pointedId,
      isNamePointed: this.isNamePointed,
      context: this.context(input.reducedMotion),
      onMeasure: (next, cx) => {
        this.show(next);
        this.ownMeasure = next;
        cx.notify();
      },
      onFold: (folded, cx) => {
        this.fold = folded;
        cx.notify();
      },
      onShowChart: (cx) => {
        this.oneLine = null;
        cx.notify();
      },
      onReading: (x) => {
        this.readingX = x;
        this.readingMoved = !this.bandView.shown;
      },
      onPoint: (planetId, isOnName = false) => {
        this.pointedId = planetId;
        this.isNamePointed = isOnName;
        this.readingMoved = !this.bandView.shown;
      },
      onPointEnd: (planetId) => {
        if (this.pointedId === planetId) this.pointedId = null;
        this.readingMoved = !this.bandView.shown;
      },
    };
  }

  private readFailure({ fromMs, toMs }: SystemDay): string | undefined {
    return this.demo ? undefined : this.stored.readFailure(fromMs, toMs);
  }

  // A chart that began as one line stays one until the person asks for it, or comes back.
  private chartLine(scope: string, lines: readonly BandLine[]): BandModel['line'] {
    const key = `${scope}/${this.measure}`;
    const isEmpty = lines.every((line) => line.points.every((point) => point.y === null));
    if (isEmpty) this.oneLine = key;
    if (this.oneLine !== key) return null;
    return isEmpty ? 'empty' : 'begun';
  }

  // Every quiet line has the same contrast, whatever its color; three to one is the least for marks.
  private lineInk(color: `#${string}`): Pick<BandLine, 'color' | 'faintColor'> {
    let ink = this.inks.get(color);
    if (ink === undefined) {
      const { canvasBg } = uiTokens();
      ink = {
        color: readableInk(color, canvasBg, 4.5),
        faintColor: quietInk(color, canvasBg, QUIET_CONTRAST),
      };
      this.inks.set(color, ink);
    }
    return ink;
  }

  private context(reducedMotion: boolean): KitRenderContext {
    return {
      host: this.host,
      tokens: KIT_TOKENS,
      skin: SIMIAN_SPACE_SKIN,
      reducedMotion,
    };
  }

  private trailState(body: Body, input: SystemSceneInput): AgentTrailState {
    if (!input.demo) return this.options.trails.agentTrail(body.address);
    const at = Math.floor(input.nowMs / TRAIL_SLOT_MS) * TRAIL_SLOT_MS;
    let held = this.demoTrails.get(body.address);
    if (held?.at !== at) {
      const hasHelpers = (input.index.moonsByParent.get(body.id)?.length ?? 0) > 0;
      held = {
        at,
        trail: demoTrail(body.address, body.contextCapacity, at, hasHelpers, body.contextUsed),
      };
      this.demoTrails.set(body.address, held);
    }
    return { kind: 'ready', trail: held.trail, readAtMs: at };
  }

  private contextSeries(
    trail: AgentTrail,
    limit: number | null,
    day: SystemDay,
  ): readonly TrendPoint[] {
    let held = this.contexts.get(trail);
    if (held?.toMs !== day.toMs) {
      held = { toMs: day.toMs, byLimit: new Map() };
      this.contexts.set(trail, held);
    }
    let points = held.byLimit.get(limit);
    if (points === undefined) {
      points = contextPoints(trail, limit, day.fromMs, day.toMs);
      held.byLimit.set(limit, points);
    }
    return points;
  }

  private tokenSeries(trail: AgentTrail, day: SystemDay): TokenHours {
    let held = this.tokens.get(trail);
    if (held?.day !== day) {
      held = { day, value: tokenHours(trail, day.hours) };
      this.tokens.set(trail, held);
    }
    return held.value;
  }
}

// Everything the band is drawn from, but for the pointer.
function bandKey({ t, band, width, canvasHeight }: BandProps): readonly unknown[] {
  const { working, waiting, idle, day } = band.totals;
  return [
    t,
    width,
    canvasHeight,
    band.measure,
    band.contextInTokens,
    band.folded,
    band.recording,
    band.loaded,
    band.line,
    band.usageOff,
    band.reading,
    band.day,
    band.readFailure,
    band.planetCount,
    band.context.reducedMotion,
    working,
    waiting,
    idle,
    day?.recordedMs,
    day?.turns,
    day?.workedMs,
    day?.missed,
    ...band.notes,
    ...band.lines.flatMap((line) => [
      line.id,
      line.label,
      line.color,
      line.mark,
      line.dash,
      line.emphasis,
      line.points,
      line.partial,
      line.missed,
      line.read,
      line.onlyWritten,
      line.helpers,
      line.limit,
    ]),
  ];
}

function scopeOf({ demo, systemId }: SystemSceneInput): string {
  return `${demo ? 'demo' : 'live'}/${systemId}`;
}

type Missing = NoValue | 'waiting' | 'failed' | 'no-limit' | 'only-written';

// Not read yet, a failed read, and a program that does not report are different states.
function missingText(body: Body, why: Missing): string {
  switch (why) {
    case 'waiting':
      return 'Reading session record';
    case 'failed':
      return 'Session record could not be read';
    case 'coming':
      return 'No complete minute yet';
    case 'older':
      return 'No value in the last 24 hours';
    case 'no-limit':
      return 'In tokens, because the context size is not known';
    case 'only-written':
      return 'Only written tokens recorded';
    case 'not-reported':
      return `Not reported by ${body.software ?? 'its software'}`;
  }
}

function ownColor(provider: string): `#${string}` | null {
  const found = (PROVIDERS as Readonly<Record<string, { colors: readonly number[] }>>)[provider];
  const color = found?.colors[2];
  return color === undefined ? null : `#${color.toString(16).padStart(6, '0')}`;
}

function palette(): readonly `#${string}`[] {
  const c = KIT_TOKENS.colors;
  return [
    ...([c.series1, c.series2, c.series3, c.series4, c.series5, c.series6] as `#${string}`[]),
    ...SERIES_EXTRA_COLORS,
  ];
}

// Working and idle count planets; a waiting moon needs a person as much as a planet does.
function totals(planets: Planets, day: SystemDay, index: SnapshotIndex): BandModel['totals'] {
  let working = 0;
  let idle = 0;
  let waiting = 0;
  let turns = 0;
  let workedMs = 0;
  let known = false;
  let missed = false;
  const bodies = [...planets];
  for (let at = 0; at < bodies.length; at += 1) {
    const body = bodies[at];
    if (body === undefined) continue;
    bodies.push(...(index.moonsByParent.get(body.id) ?? []));
    if (isHostUnavailable(body, index)) continue;
    if (body.status === 'blocked') waiting += 1;
    if (body.role === 'moon') continue;
    if (body.status === 'working') working += 1;
    if (body.status === 'idle' || body.status === 'done') idle += 1;
  }
  for (const body of planets) {
    const planet = day.planets.get(body.id);
    missed ||= planet === undefined || planet.missed.size > 0;
    if (planet?.known !== true) continue;
    known = true;
    turns += planet.turnCount;
    workedMs += planet.workedMs;
  }
  return {
    working,
    waiting,
    idle,
    day: known ? { recordedMs: day.recordedMs, turns, workedMs, missed } : null,
  };
}
