/**
 * What one window keeps for a planet's own screen: the series of its session record and of the
 * others beside it, computed once per changed record, the hours shown of a long one, and the place
 * pointed at. Which agents' records are read is told between renders, never inside one.
 */

import { v_flex } from 'gpui-base';
import { type Context, div, type NativeElement } from 'gpui-kit';
import { createKitHost, type KitHost } from '../../../lib/simian-herdr-ui/adapter/host.ts';
import type { KitRenderContext } from '../../../lib/simian-herdr-ui/adapter/render-part.ts';
import type { KitTabMoveResult } from '../../../lib/simian-herdr-ui/adapter/tab-order.ts';
import { SIMIAN_SPACE_SKIN } from '../../../lib/simian-herdr-ui/skins/simian-space/skin.ts';
import { simianSpaceTokens } from '../../../lib/simian-herdr-ui/skins/tokens.ts';
import { demoTrail } from '../model/demo/system-day.ts';
import { bodyWords } from '../model/format/agent.ts';
import type { Others } from '../model/record/comparison.ts';
import {
  type ContextRecord,
  contextRecord,
  type ResetRate,
  resetRate,
} from '../model/record/context-record.ts';
import {
  axisEnd,
  openingPlace,
  placeAt,
  type RecordStretch,
  type RecordWindow,
  recordEnd,
  recordStretch,
  recordWindow,
  type WindowPlace,
} from '../model/record/record-window.ts';
import {
  sumInWindow,
  type TokenKind,
  type TokenRecord,
  type TokenSeries,
  tokenRecord,
  tokensInWindow,
} from '../model/record/token-record.ts';
import { type WorkRecord, workRecord } from '../model/record/work-record.ts';
import type { SnapshotIndex } from '../model/select/snapshot-index.ts';
import type { SessionPullRequest } from '../model/session/pull-requests.ts';
import type { AgentTrail, AgentTrailState, TrailPullRequests } from '../model/session/trail.ts';
import type { LineStyle } from '../model/system/styles.ts';
import type { Body, SimianSpaceSnapshot } from '../model/types.ts';
import { uiTokens } from '../ui/tokens.ts';
import { renderContextSection } from '../views/universe/planet/context-section.ts';
import { SECTION_GAP } from '../views/universe/planet/focus-band.ts';
import { renderTokensSection } from '../views/universe/planet/tokens-section.ts';
import type {
  NoRecord,
  OtherAgent,
  Reading,
  RecordSectionProps,
  StripShown,
} from '../views/universe/planet/types.ts';
import { renderWorkSection } from '../views/universe/planet/work-section.ts';
import { KeptView } from './kept-view.ts';
import { PlanetScroll } from './planet-scroll.ts';
import type { WholeWindow } from './whole-window.ts';

/** How the window gets its keys back from the sections. */
interface KeysBack {
  /** The user left them. */
  readonly onLeave: () => void;
  /** The part that had the keys went away; `by` says how they had come to it. */
  readonly onGone: (by: 'press' | 'keyboard') => void;
}

/** Where an agent's past comes from, and what became of its pull requests. */
interface TrailSource {
  agentTrail(address: string): AgentTrailState;
  wantTrails(addresses: readonly string[]): void;
  pullRequests(found: TrailPullRequests): readonly SessionPullRequest[];
  demoWork(
    address: string,
    atMs: number,
  ): { readonly outcomes: readonly SessionPullRequest[] } | null;
}

export interface PlanetSectionsInput {
  readonly planet: Body;
  /** The agent is no longer there; what is known of it ends with its record. */
  readonly ended?: boolean;
  readonly snapshot: SimianSpaceSnapshot;
  readonly index: SnapshotIndex;
  readonly demo: boolean;
  readonly nowMs: number;
  readonly width: number;
  /** The planets of its system or the moons of its planet, with itself. */
  readonly peers: readonly Body[];
  readonly styles: ReadonlyMap<string, LineStyle>;
  readonly reducedMotion: boolean;
  readonly onOpenData: (cx: Context) => void;
}

const DEMO_SLOT_MS = 10 * 60_000;
/** More thin lines than this cannot be told apart, and their names have no room. */
const DRAWN_OTHERS = 10;
/** One object for all renders: the chart keeps its shapes and paths only while it stays the same. */
const KIT_TOKENS = simianSpaceTokens();

/** One after the other, because all lines in one frame would take too long. */
const TURN = { strip: 1, context: 2, rest: 3 } as const;
const DRAWING = { kind: 'none', why: 'drawing' } as const;

const LATEST: WindowPlace = { kind: 'latest' };
const NO_ITEMS: readonly SessionPullRequest[] = [];

/** Everything the sections are drawn from, for one reading of all records. */
interface Records {
  readonly stretch: RecordStretch | null;
  readonly context: Reading<ContextRecord>;
  readonly tokens: Readonly<Record<TokenKind, Reading<TokenSeries>>>;
  readonly work: Reading<WorkRecord>;
  readonly written: TokenSeries['total'] | null;
  readonly resets: Others<ResetRate>;
  readonly others: readonly OtherAgent<AgentTrail>[];
}

interface OtherTokens {
  readonly of: Records;
  readonly kind: TokenKind;
  readonly window: RecordWindow | null;
  readonly others: Others<TokenSeries>;
  readonly drawn: readonly OtherAgent<TokenSeries>[];
  readonly inHours: number;
}

/** An earlier reading, which some lines still show for a frame or two. */
interface Former {
  readonly records: Records;
  readonly window: RecordWindow | null;
  readonly step: 'below' | 'strip';
}

interface DemoRecord {
  readonly atMs: number;
  readonly trail: AgentTrail;
  readonly items: readonly SessionPullRequest[];
}

export class PlanetRecords {
  private readonly host: KitHost = createKitHost();
  private readonly source: TrailSource;
  private shown: PlanetSectionsInput | null = null;
  private reading: { readonly key: readonly unknown[]; readonly value: Records } | null = null;
  private otherTokens: OtherTokens | null = null;
  private pointedMs: number | null = null;
  private kind: TokenKind = 'written';
  /** The hours shown, the same for every chart of the screen; unset until a record is there. */
  private place: WindowPlace | null = null;
  private window: RecordWindow | null = null;
  private planetId: string | null = null;
  /** The planet whose record is drawn, and whose turn it was to get a line. */
  private drawnId: string | null = null;
  private turn = 0;
  private asked = '';
  /**
   * The sections have a view of their own while the records stay the same: a pointer that reads a
   * chart does not redraw the planet, and a turning planet does not redraw the charts. It is one
   * view for all of them, because an hour pointed at in one shows in all. A new reading redraws
   * that view alone, so that no render of the window has the lines to draw as well.
   */
  private readonly sectionsView = new KeptView(() => this.drawSections());
  private drawn: { readonly input: PlanetSectionsInput; readonly records: Records } | null = null;
  /** What is not drawn from the newest reading yet: the sections below, then the strip. */
  private former: Former | null = null;
  private wholeWindow: WholeWindow | null = null;
  private keys: KeysBack = { onLeave: () => {}, onGone: () => {} };
  readonly scroll = new PlanetScroll();
  /** The part with the keys, as the sections were last drawn. */
  private drawnFocus: string | null = null;
  /** The part the keys were brought to with Tab; a press brings nothing into view. */
  private reached: string | null = null;
  private readonly demoRecords = new Map<string, DemoRecord>();
  private readonly tokensOf = new WeakMap<
    AgentTrail,
    { readonly fromMs: number; readonly toMs: number; readonly value: TokenRecord }
  >();

  constructor(source: TrailSource) {
    this.source = source;
  }

  init(wholeWindow: WholeWindow, keys: KeysBack): void {
    this.wholeWindow = wholeWindow;
    this.keys = keys;
    this.scroll.tend();
  }

  /** Call before each frame; `sections` marks the screen as shown again. */
  begin(): void {
    this.shown = null;
  }

  /** The sections under the first screen of a planet. */
  sections(input: PlanetSectionsInput): readonly NativeElement[] {
    this.shown = input;
    const { planet } = input;
    if (this.planetId !== planet.id) {
      this.planetId = planet.id;
      this.pointedMs = null;
      this.place = null;
    }
    const records = this.recordsOf(input);
    if (records.stretch !== null) this.place ??= openingPlace(records.stretch);
    const before = this.drawn?.input.planet.id === planet.id ? this.drawn.records : undefined;
    this.drawn = { input, records };
    const drawnId = records.stretch === null ? null : planet.id;
    // Only the watch of a window brings the rest.
    if (this.drawnId !== drawnId) {
      this.drawnId = drawnId;
      this.former = null;
      this.turn = this.wholeWindow === null ? TURN.rest : 0;
    } else if (before !== undefined && before !== records && this.wholeWindow !== null) {
      this.former = { records: before, window: this.window, step: 'below' };
    }
    const { context } = records;
    const part = this.sectionsView.place(
      [
        uiTokens(),
        planet.id,
        drawnId,
        context.kind === 'none' ? context.why : context.kind,
        bodyWords(planet),
        input.styles.get(planet.id),
        input.width,
        input.reducedMotion,
      ],
      records,
    );
    // Not at the next look of the watch: the facts beside the planet have the new number already.
    if (this.sectionsView.waits)
      this.wholeWindow?.cx?.timer.after(0, (cx) => this.sectionsView.flush(cx));
    return ['release' in part ? div().w_full().flex_none().child(part) : part];
  }

  /** Between renders: names the agents whose records are read, and keeps sections that rest. */
  flush(cx: Context): void {
    const { shown } = this;
    if (shown === null) this.leave();
    this.keepKeys(cx);
    this.scroll.tend(cx);
    // Each step is drawn before the next one begins.
    if (!this.sectionsView.waits && this.nextStep() && !this.sectionsView.redraw()) cx.notify();
    this.sectionsView.flush(cx);
    this.ask(
      shown === null || shown.demo
        ? []
        : [shown.planet, ...othersOf(shown)].map((body) => body.address),
    );
  }

  /** The part Tab brought the keys to, while it still has them. */
  get reachedPart(): string | null {
    return this.reached !== null && this.host.isPartFocused(this.reached) ? this.reached : null;
  }

  hasFocus(): boolean {
    return this.host.hasFocusedPart();
  }

  hasActiveModal(): boolean {
    return this.host.hasActiveModalLayer();
  }

  /** Escape first ends the reading of a chart, then gives the keys back to the window. */
  handleEscape(cx: Context): boolean {
    if (!this.host.hasFocusedPart()) return false;
    if (this.host.handleEscape(cx)) this.sectionsView.renew();
    else this.endFocus();
    return true;
  }

  clearFocus(): void {
    this.reached = null;
    this.drawnFocus = null;
    this.host.clearFocus();
    this.sectionsView.renew();
  }

  /** The same charts stand on the next planet, and must not keep the keys of this one. */
  endFocus(): void {
    const had = this.host.hasFocusedPart();
    this.clearFocus();
    if (had) this.keys.onLeave();
  }

  focusBoundary(edge: 'first' | 'last', cx: Context): boolean {
    const found = this.shown !== null && this.host.focusBoundary(edge, cx);
    if (found) this.follow(cx);
    return found;
  }

  moveFocus(direction: 'next' | 'prev', cx: Context): KitTabMoveResult {
    const result = this.host.moveFocus(direction, cx);
    this.follow(cx);
    return result;
  }

  /** The next part gets its line, or its newest one; false once all have it. */
  private nextStep(): boolean {
    if (this.drawnId !== null && this.turn < TURN.rest) {
      this.turn += 1;
      return true;
    }
    if (this.former === null) return false;
    this.former = this.former.step === 'below' ? { ...this.former, step: 'strip' } : null;
    return true;
  }

  /** Whoever comes back finds the last hours again; until then no series is kept. */
  private leave(): void {
    this.planetId = null;
    this.drawnId = null;
    this.window = null;
    this.reading = null;
    this.otherTokens = null;
    this.drawn = null;
    this.former = null;
    this.demoRecords.clear();
    this.scroll.leave();
    this.sectionsView.forget();
  }

  private follow(cx: Context): void {
    // Until this is done the host takes the keys for its own, wherever they go.
    this.host.consumePendingFocusSync(cx);
    this.reached = this.host.focusedPartAddress();
    this.sectionsView.renew();
  }

  // The sections rest in a view of their own, which does not hear that the keys went elsewhere.
  // A part that is no longer drawn would take them along, so the window gets them back.
  private keepKeys(cx: Context): void {
    const { host, drawnFocus } = this;
    const focused = host.focusedPartAddress();
    const held = focused ?? drawnFocus;
    if (held !== null && (this.shown === null || !host.activeTabStopAddresses().includes(held))) {
      const by = this.reached === held ? 'keyboard' : 'press';
      this.clearFocus();
      this.keys.onGone(by);
      cx.notify();
    } else if (focused !== drawnFocus) {
      if (focused === null) host.clearFocus();
      this.sectionsView.renew();
      cx.notify();
    }
  }

  close(): void {
    this.ask([]);
    this.sectionsView.release();
    this.scroll.release();
    this.wholeWindow = null;
    this.host.dispose();
  }

  private ask(addresses: readonly string[]): void {
    const key = addresses.join(' ');
    if (key === this.asked) return;
    this.asked = key;
    this.source.wantTrails(addresses);
  }

  // Runs in the sections' own view too, long after the render that gave the input. The hours shown,
  // the tab, and the place pointed at are read here, so that they redraw the sections alone.
  private drawSections(): NativeElement {
    const { drawn, host } = this;
    host.beginTabOrderPass();
    this.drawnFocus = host.focusedPartAddress();
    const style = drawn?.input.styles.get(drawn.input.planet.id);
    if (drawn === null || style === undefined) return div();
    const { input, records } = drawn;
    const { stretch } = records;
    const inTurn = <Value>(at: number, reading: Reading<Value>): Reading<Value> =>
      stretch === null || this.turn >= at ? reading : DRAWING;
    const window = this.windowOf(stretch);
    const shared: RecordSectionProps = {
      t: uiTokens(),
      label: bodyWords(input.planet),
      software: input.planet.software ?? 'its software',
      style,
      width: input.width,
      context: this.context(input.reducedMotion),
      stretch,
      window,
      pointedMs: this.pointedMs,
      onPoint: (atMs) => {
        this.pointedMs = atMs;
      },
      onOpenData: () => {
        const cx = this.wholeWindow?.cx;
        if (cx) (this.drawn?.input ?? input).onOpenData(cx);
      },
    };
    const context = renderContextSection({
      ...shared,
      reading: inTurn(TURN.strip, records.context),
      withChart: stretch === null || this.turn >= TURN.context,
      formerStrip: this.former === null ? null : stripOf(this.former),
      others: records.resets,
      onWindow: (fromMs) => {
        if (stretch === null) return;
        this.place = fromMs === null ? LATEST : placeAt(stretch, fromMs);
        this.former = null;
        this.pointedMs = null;
      },
    });
    const sections = v_flex()
      .id('planet-record-sections')
      .w_full()
      .items_center()
      .gap(SECTION_GAP)
      .child(context);
    // One sentence stands for all of them while the records are off.
    if (records.context.kind === 'none' && records.context.why === 'off') return sections;
    const { kind } = this;
    const rest = this.former?.step === 'below' ? this.former : { records, window };
    const below = { ...shared, stretch: rest.records.stretch, window: rest.window };
    return sections
      .child(
        renderTokensSection({
          ...below,
          ...this.otherTokensOf(rest.records, kind, rest.window),
          kind,
          reading: inTurn(TURN.rest, rest.records.tokens[kind]),
          onKind: (next) => {
            this.kind = next;
          },
        }),
      )
      .child(
        renderWorkSection({
          ...below,
          reading: inTurn(TURN.rest, rest.records.work),
          written: rest.records.written,
        }),
      );
  }

  // The same object while the hours stay the same: the charts keep what they computed for them.
  private windowOf(stretch: RecordStretch | null): RecordWindow | null {
    const next = stretch === null ? null : recordWindow(stretch, this.place ?? LATEST);
    const held = this.window;
    if (
      next === null ||
      held?.fromMs !== next.fromMs ||
      held.toMs !== next.toMs ||
      held.kind !== next.kind
    ) {
      this.window = next;
    }
    return this.window;
  }

  // The same object while no record, name, or style changes.
  private recordsOf(input: PlanetSectionsInput): Records {
    const { planet, snapshot, demo } = input;
    const off = snapshot.usage === 'off' && !demo;
    const state = off ? null : this.trailState(input, planet);
    const trail = trailOf(state);
    const readAtMs = state?.kind === 'ready' ? state.readAtMs : null;
    const until =
      trail === null ? null : recordEnd(trail, readAtMs, input.nowMs, input.ended === true);
    const found = trail?.pullRequests ?? null;
    const items =
      found === null
        ? NO_ITEMS
        : demo
          ? (this.demoRecords.get(planet.address)?.items ?? NO_ITEMS)
          : this.source.pullRequests(found);
    const toMs = trail === null ? 0 : axisEnd(trail, readAtMs, input.nowMs, until);
    const others = off
      ? []
      : othersOf(input).map((body) => ({ body, state: this.trailState(input, body) }));
    const key = [
      planet.id,
      off,
      state?.kind,
      trail,
      until,
      toMs,
      planet.contextUsed,
      planet.contextCapacity,
      items,
      ...others.flatMap(({ body, state: theirs }) => [
        body.id,
        bodyWords(body),
        input.styles.get(body.id),
        theirs.kind,
        trailOf(theirs),
      ]),
    ];
    const held = this.reading;
    if (held?.key.length === key.length && held.key.every((part, at) => Object.is(part, key[at]))) {
      return held.value;
    }
    const value = this.readRecords(input, state, { until, toMs }, items, others);
    this.reading = { key, value };
    return value;
  }

  private readRecords(
    input: PlanetSectionsInput,
    state: AgentTrailState | null,
    { until, toMs: endMs }: { readonly until: string | null; readonly toMs: number },
    items: readonly SessionPullRequest[],
    others: readonly { readonly body: Body; readonly state: AgentTrailState }[],
  ): Records {
    const trail = trailOf(state);
    const count = others.length;
    const reading = others.filter(
      ({ state: { kind } }) => kind === 'waiting' || kind === 'off',
    ).length;
    const read = others.flatMap(({ body, state: theirs }) => {
      const past = trailOf(theirs);
      const style = input.styles.get(body.id);
      return past === null || style === undefined ? [] : [{ body, past, style }];
    });
    const resets: Others<ResetRate> = {
      count,
      reading,
      values: read.flatMap(({ past }) => (past.context.atMs.length === 0 ? [] : [resetRate(past)])),
    };
    if (trail === null || trail.knownUntilMs <= trail.knownFromMs) {
      const none = { kind: 'none', why: whyNoTrail(state, until) } as const;
      return {
        stretch: null,
        context: none,
        tokens: { written: none, new: none, cache: none },
        work: none,
        written: null,
        resets,
        others: [],
      };
    }
    const stretch = recordStretch(trail, until, endMs);
    const { fromMs, toMs } = stretch;
    const tokens = this.tokensIn(trail, fromMs, toMs);
    const coming = trail.buckets.length === 0;
    const given = <Value>(value: Value | null, isComing: boolean): Reading<Value> =>
      value === null
        ? { kind: 'none', why: isComing ? comingOr(until) : 'not-reported' }
        : { kind: 'record', value };
    return {
      stretch,
      context: given(
        contextRecord(
          trail,
          input.planet.contextCapacity,
          stretch,
          until === null ? input.planet.contextUsed : null,
        ),
        trail.context.atMs.length > 0 || trail.buckets.length <= 1,
      ),
      tokens: {
        written: given(tokens.written, coming),
        new: given(tokens.new, coming),
        cache: given(tokens.cache, coming),
      },
      work: given(workRecord(trail.pullRequests, items, fromMs, toMs), false),
      written: tokens.written?.total ?? null,
      resets,
      others: read.map(({ body, past, style }) => ({
        id: body.id,
        label: bodyWords(body),
        style,
        value: past,
      })),
    };
  }

  private tokensIn(trail: AgentTrail, fromMs: number, toMs: number): TokenRecord {
    let held = this.tokensOf.get(trail);
    if (held?.fromMs !== fromMs || held.toMs !== toMs) {
      held = { fromMs, toMs, value: tokenRecord(trail, fromMs, toMs) };
      this.tokensOf.set(trail, held);
    }
    return held.value;
  }

  private otherTokensOf(
    records: Records,
    kind: TokenKind,
    window: RecordWindow | null,
  ): Pick<OtherTokens, 'others' | 'drawn' | 'inHours'> {
    const held = this.otherTokens;
    if (held?.of === records && held.kind === kind && held.window === window) return held;
    const { stretch } = records;
    const all =
      window === null || stretch === null
        ? []
        : records.others.flatMap(({ value, ...other }) => {
            const series = tokensInWindow(value, kind, window, stretch.toMs);
            return series === null
              ? []
              : [{ ...other, value: series, sum: sumInWindow(series, window) }];
          });
    const inside = all
      .filter(({ sum }) => sum !== null)
      .sort((a, b) => (b.sum ?? 0) - (a.sum ?? 0));
    const next = {
      of: records,
      kind,
      window,
      others: {
        count: records.resets.count,
        reading: records.resets.reading,
        values: all.map(({ value }) => value),
      },
      drawn: inside.slice(0, DRAWN_OTHERS),
      inHours: inside.length,
    };
    this.otherTokens = next;
    return next;
  }

  private trailState(input: PlanetSectionsInput, body: Body): AgentTrailState {
    if (!input.demo) return this.source.agentTrail(body.address);
    const atMs = Math.floor(input.nowMs / DEMO_SLOT_MS) * DEMO_SLOT_MS;
    let held = this.demoRecords.get(body.address);
    if (held?.atMs !== atMs) {
      const { address, contextCapacity, contextUsed } = body;
      const hasHelpers = (input.index.moonsByParent.get(body.id)?.length ?? 0) > 0;
      held = {
        atMs,
        trail: demoTrail(address, contextCapacity, atMs, hasHelpers, contextUsed),
        items: this.source.demoWork(address, atMs)?.outcomes ?? NO_ITEMS,
      };
      this.demoRecords.set(address, held);
    }
    return { kind: 'ready', trail: held.trail, readAtMs: atMs };
  }

  private context(reducedMotion: boolean): KitRenderContext {
    return { host: this.host, tokens: KIT_TOKENS, skin: SIMIAN_SPACE_SKIN, reducedMotion };
  }
}

function stripOf({ records: { stretch, context }, window }: Former): StripShown | null {
  return stretch === null || window === null || window.kind === 'whole'
    ? null
    : { stretch, window, record: context.kind === 'record' ? context.value : null };
}

function othersOf({ planet, peers }: PlanetSectionsInput): readonly Body[] {
  return peers.filter((peer) => peer.id !== planet.id);
}

function trailOf(state: AgentTrailState | null): AgentTrail | null {
  if (state?.kind === 'ready') return state.trail;
  return state?.kind === 'failed' ? state.last : null;
}

function whyNoTrail(state: AgentTrailState | null, until: string | null): NoRecord {
  if (state === null) return 'off';
  // The switch was turned on a moment ago: `off` is a read that has not begun.
  if (state.kind === 'off' || state.kind === 'waiting') return 'reading';
  if (state.kind === 'not-reported') return 'not-reported';
  return state.kind === 'failed' ? 'failed' : comingOr(until);
}

// A record that has ended gets no first value any more.
function comingOr(until: string | null): NoRecord {
  return until === null ? 'coming' : 'empty';
}
