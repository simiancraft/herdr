import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { closeOrbit } from '../../../bodies/close-orbit.ts';
import { planetVisual } from '../../../bodies/planet-visual.ts';
import { contextMeter } from '../../../marks/context-meter.ts';
import { actionTooltip } from '../../../model/actions.ts';
import { ICONS } from '../../../model/assets.ts';
import { formatPlanetCardTask, planetCardPresentation } from '../../../model/format/agent.ts';
import { charsPerLine, cutToLines } from '../../../model/format/lines.ts';
import { AGENT_USAGE_OFF_TOOLTIP, rateLine, usageText } from '../../../model/format/usage.ts';
import type { ScanEmphasisLevel } from '../../../model/select/scan.ts';
import { scanEmphasis } from '../../../model/select/scan.ts';
import type { LineStyle } from '../../../model/system/styles.ts';
import type { PlanetFacts } from '../../../model/system/words.ts';
import type { Body, ScanMode } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { type CardTone, card } from '../../../ui/card.ts';
import { ICON_SIZE, OPACITY, RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import type { UniverseViewHandlers } from '../types.ts';
import { renderHelperLinks } from './helper-links.ts';
import { seriesMark } from './series-mark.ts';
import { renderStateBadge } from './state-badge.ts';

const PLATE_HEADER_COMPACT_H = 42;
const PLATE_HEADER_WIDE_H = 44;
const TASK_PREVIEW_H_PX = 44;
const TASK_PREVIEW_LINES = 2;
/** Room that Terminal, Focus, and Zoom need beside each other with their words. */
const WORDED_ACTIONS_W = 208;
/** The name, the state, the line below them, and the plate besides its header. */
const HEADING_COMPACT_H = 68;
const HEADING_H = 76;
const PLATE_REST_H = 43;
const SCAN_EMPHASIS_OPACITY: Record<ScanEmphasisLevel, number> = {
  normal: OPACITY.full,
  quiet: OPACITY.emphasisQuiet,
};

export interface PeerColumnOptions
  extends Pick<
    import('../types.ts').UniverseCanvasProps,
    'pictures' | 'openTerminal' | 'terminalAction' | 'focusAgent' | 'focusAction'
  > {
  /** Tells this planet's line apart in the charts above. */
  lineStyle?: LineStyle | undefined;
  facts?: PlanetFacts | undefined;
  selected: boolean;
  selectedMoonId: string | null;
  scan: ScanMode;
  /** Given while a question is asked: whether this planet steps back, and its number if known. */
  answer?:
    | {
        readonly stepsBack: boolean;
        readonly number: string | null;
        /** The same with its unit, where a narrow window leaves that out beside the planet. */
        readonly numberTip: string | null;
      }
    | undefined;
  usage?: 'off' | 'on' | undefined;
  reducedMotion: boolean;
  moons: readonly Body[];
  totalMoons: number;
  directMoons: number;
  frameSize: number;
  cardWidth: number;
  compactCard: boolean;
  reserveModelSlot: boolean;
  blockedMoons: readonly Body[];
  blockedMoonsLastKnown: boolean;
  /** Lines that the links to its helpers take on the card of the row that needs most. */
  alertLines?: number;
  alerts?: readonly Body[];
  failed?: readonly Body[];
  hasWaiting: boolean;
  hostUnavailable: boolean;
  isMoonWaiting: (moon: Body) => boolean;
  moonWaitingCount: (moon: Body) => number;
  nowMs: number;
  handlers: UniverseViewHandlers;
}

/** Pixels from the top of a card to the middle of its planet, for what stands at its height. */
export function planetCenterInCard(
  { frameSize, compactCard }: Pick<PeerColumnOptions, 'frameSize' | 'compactCard'>,
  reserveModelSlot: boolean,
): number {
  const header = reserveModelSlot
    ? compactCard
      ? PLATE_HEADER_COMPACT_H
      : PLATE_HEADER_WIDE_H
    : SPACE.s20;
  const top = compactCard
    ? SPACE.s10 + 2 * SPACE.s7 + HEADING_COMPACT_H
    : SPACE.s12 + 2 * SPACE.s10 + HEADING_H;
  return top + header + PLATE_REST_H + frameSize / 2;
}

/** What is left of a card's width for its content. */
export function peerCardRoom({
  cardWidth,
  compactCard,
}: Pick<PeerColumnOptions, 'cardWidth' | 'compactCard'>): number {
  return cardWidth - 2 * (compactCard ? SPACE.s10 : SPACE.s12) - 2 * RULE.hairline;
}

/** Renders one System-scale planet column with header, metrics plate, planet body, task, and footer. */
export function renderPeerColumn(
  t: UiTokens,
  planet: Body,
  opts: PeerColumnOptions,
): NativeElement {
  const opacity = SCAN_EMPHASIS_OPACITY[scanEmphasis(opts.scan, planet, opts.hasWaiting)];
  const tone: CardTone = opts.hasWaiting
    ? 'warning'
    : planet.status === 'error'
      ? 'danger'
      : 'transparent';

  const cardText = planetCardPresentation(planet);
  const room = peerCardRoom(opts);
  // What can be pressed for itself keeps its full strength.
  const quiet = (zone: NativeElement) =>
    opts.answer?.stepsBack ? zone.opacity(OPACITY.emphasisReadable) : zone;

  return card(t, {
    id: `peer-col-${planet.id}`,
    surface: 'soft',
    tone,
    width: opts.cardWidth,
    fullWidth: false,
    align: 'center',
    padding: opts.compactCard ? 'compact' : 'md',
    gap: opts.compactCard ? 'snug' : 'md',
    selected: opts.selected,
    opacity,
    onClick: (cx, e) => opts.handlers.onClickPlanet(planet.id, e.click_count, cx),
    itemZones: [
      quiet(renderPeerHeading(t, planet, cardText, opts)),
      quiet(renderPeerMetricsPlate(t, planet, cardText.modelLine, { ...opts, width: room })),
      quiet(
        opts.pictures
          ? closeOrbit(
              t,
              planet,
              opts.moons,
              opts.frameSize,
              opts.pictures,
              (id, cx) => opts.handlers.onClickPlanet(id, 1, cx),
              'system',
              opts.handlers.onZoomPlanet,
              opts.selectedMoonId,
            )
          : planetVisual(t, planet, {
              frameSize: opts.frameSize,
              reducedMotion: opts.reducedMotion,
              moons: opts.moons,
              blockedMoons: opts.blockedMoons,
              blockedMoonsLastKnown: opts.blockedMoonsLastKnown,
              isMoonWaiting: opts.isMoonWaiting,
              moonWaitingCount: opts.moonWaitingCount,
              totalMoons: opts.totalMoons,
              directMoons: opts.directMoons,
              selectedMoonId: opts.selectedMoonId,
              onSelectMoon: (moonId, cx) => opts.handlers.onSelectPlanet(moonId, cx),
            }),
      ),
      ...(opts.alertLines
        ? [renderHelperLinks(t, planet, opts, { room, lines: opts.alertLines }, opts.handlers)]
        : []),
      quiet(renderPeerTaskPreview(t, planet, room)),
      ...(opts.facts ? [quiet(renderPeerFacts(t, planet, opts.facts, room))] : []),
      (opts.openTerminal
        ? renderTerminalActions(t, planet, opts)
        : h_flex().justify_center()
      ).child(renderZoomButton(t, planet, room >= WORDED_ACTIONS_W, opts.handlers)),
    ],
  });
}

function renderPeerMetricsPlate(
  t: UiTokens,
  planet: Body,
  modelLine: string | null,
  opts: Pick<PeerColumnOptions, 'scan' | 'usage' | 'compactCard' | 'reserveModelSlot'> & {
    readonly width: number;
  },
): NativeElement {
  const topPlateLine =
    opts.scan === 'ownership' ? (planet.account ?? 'account unknown') : modelLine;
  const textSize = opts.compactCard ? TEXT_SIZE.caption : TEXT_SIZE.bodyLg;
  const rateRow = div()
    .w_full()
    .text_size(textSize)
    .text_color(opts.scan === 'consumption' ? t.cyan : t.textDim)
    .truncate()
    .child(
      opts.usage === 'off'
        ? 'Tokens off'
        : rateLine(planet, charsPerLine(opts.width - 2 * SPACE.s10, textSize)),
    );
  const modelRow =
    topPlateLine !== null
      ? div()
          .id(`planet-model-${planet.id}`)
          .text_size(opts.compactCard ? TEXT_SIZE.body : TEXT_SIZE.lead)
          .text_color(opts.scan === 'ownership' ? t.cyanMuted : t.textMuted)
          .truncate()
          .child(topPlateLine)
      : null;
  const headerBlock = opts.reserveModelSlot
    ? v_flex()
        .id(`planet-plate-header-${planet.id}`)
        .w_full()
        .h(opts.compactCard ? PLATE_HEADER_COMPACT_H : PLATE_HEADER_WIDE_H)
        .justify_center()
        .gap(SPACE.s5)
        .when(modelRow !== null, (el) => (modelRow !== null ? el.child(modelRow) : el))
        .child(rateRow)
    : rateRow;

  return v_flex()
    .w_full()
    .gap(SPACE.s5)
    .px(SPACE.s10)
    .py(SPACE.s6)
    .bg(t.scrimPlate)
    .tooltip(opts.usage === 'off' ? AGENT_USAGE_OFF_TOOLTIP : usageText(planet).tip)
    .child(headerBlock)
    .child(
      planet.contextUsed === null
        ? h_flex()
            .w_full()
            .justify_between()
            .text_size(TEXT_SIZE.body)
            .text_color(t.textMuted)
            .child('CTX')
            .h(26)
            .child(opts.usage === 'off' ? 'Off' : 'Not reported')
        : contextMeter(t, planet.contextUsed, planet.contextCapacity, true, opts.usage),
    );
}

/** Terminal opens a window; Focus shows the same terminal in the terminal area. */
function renderTerminalActions(
  t: UiTokens,
  planet: Body,
  opts: Pick<PeerColumnOptions, 'openTerminal' | 'terminalAction' | 'focusAgent' | 'focusAction'>,
): NativeElement {
  const unknown = { available: false, reason: 'Live terminal unavailable' } as const;
  const terminal = opts.terminalAction?.(planet) ?? unknown;
  const focus = opts.focusAction?.(planet) ?? unknown;
  return h_flex()
    .justify_center()
    .flex_wrap()
    .gap(SPACE.s4)
    .child(
      button(t, {
        id: `system-terminal-${planet.id}`,
        icon: ICONS.terminal,
        label: 'Terminal',
        size: 'xs',
        disabled: !terminal.available,
        tooltip: actionTooltip(terminal),
        onClick: (cx) => {
          cx.stop_propagation();
          opts.openTerminal?.(planet, cx);
        },
      }).accessibility_label('Open terminal'),
    )
    .child(
      button(t, {
        id: `system-focus-${planet.id}`,
        icon: ICONS.focus,
        label: 'Focus',
        size: 'xs',
        disabled: !focus.available,
        tooltip: focus.available ? 'Show this terminal in the terminal area' : focus.reason,
        onClick: (cx) => {
          cx.stop_propagation();
          opts.focusAgent?.(planet, cx);
        },
      }).accessibility_label('Show this terminal in the terminal area'),
    );
}

function renderPeerHeading(
  t: UiTokens,
  planet: Body,
  { heading, subtitle }: { readonly heading: string; readonly subtitle: string },
  opts: Pick<
    PeerColumnOptions,
    'compactCard' | 'lineStyle' | 'hostUnavailable' | 'nowMs' | 'answer'
  >,
): NativeElement {
  const { compactCard, lineStyle } = opts;
  const { number = null, numberTip = null } = opts.answer ?? {};
  const size = compactCard ? TEXT_SIZE.titleSm : TEXT_SIZE.titleLg;
  return v_flex()
    .w_full()
    .items_center()
    .gap(SPACE.s2)
    .child(
      h_flex()
        .max_w_full()
        .items_center()
        .gap(SPACE.s5)
        .when(lineStyle !== undefined, (el) =>
          lineStyle === undefined
            ? el
            : el.child(seriesMark(t, `planet-mark-${planet.id}`, lineStyle.mark, lineStyle.color)),
        )
        .children([
          div()
            .min_w(SPACE.s0)
            .text_size(size)
            .text_color(t.text)
            .truncate()
            .tooltip(heading)
            .child(heading),
          ...(number === null ? [] : [numberBeside(t, planet.id, size, number, numberTip)]),
        ])
        .when(planet.pinned === true, (el) =>
          el.child(
            svg(ICONS.pin)
              .size(ICON_SIZE.sm)
              .flex_none()
              .text_color(t.cyan)
              .accessibility_label('Pinned'),
          ),
        ),
    )
    .child(renderStateBadge(t, planet, opts))
    .child(
      div()
        .max_w_full()
        .text_size(TEXT_SIZE.compact)
        .text_color(t.textDim)
        .truncate()
        .child(subtitle),
    );
}

function numberBeside(
  t: UiTokens,
  planetId: string,
  size: number,
  number: string,
  tip: string | null,
): NativeElement {
  const text = div()
    .id(`planet-number-${planetId}`)
    .flex_none()
    .text_size(size)
    .text_color(t.cyan)
    .child(number);
  return tip === null ? text : text.tooltip(tip);
}

function renderPeerTaskPreview(t: UiTokens, planet: Body, width: number): NativeElement {
  const taskPreview = formatPlanetCardTask(planet);
  const perLine = charsPerLine(width, TEXT_SIZE.lead);
  const text = cutToLines(taskPreview.text, perLine, TASK_PREVIEW_LINES);
  return div()
    .id(`planet-task-${planet.id}`)
    .w_full()
    .h(TASK_PREVIEW_H_PX)
    .overflow_hidden()
    .font_family(HEADING_FONT)
    .text_size(TEXT_SIZE.lead)
    .text_color(taskPreview.quiet ? t.textDim : t.text)
    .when(text !== taskPreview.text, (el) => el.tooltip(taskPreview.text))
    .child(text);
}

function renderPeerFacts(
  t: UiTokens,
  planet: Body,
  { day, place }: PlanetFacts,
  width: number,
): NativeElement {
  const chars = charsPerLine(width, TEXT_SIZE.caption);
  return v_flex()
    .id(`planet-facts-${planet.id}`)
    .w_full()
    .text_size(TEXT_SIZE.caption)
    .text_color(t.textMuted)
    .tooltip(`${day[0]}. ${place}`)
    .child(
      div()
        .w_full()
        .truncate()
        .child(day.find((form) => form.length <= chars) ?? day.at(-1) ?? ''),
    )
    .child(div().w_full().truncate().child(place));
}

function renderZoomButton(
  t: UiTokens,
  planet: Body,
  worded: boolean,
  handlers: UniverseViewHandlers,
): NativeElement {
  return button(t, {
    id: `zoom-planet-${planet.id}`,
    icon: ICONS.zoom,
    ...(worded ? { label: 'Zoom' } : {}),
    tone: 'ghost',
    size: 'xs',
    tooltip: 'Zoom to this planet',
    onClick: (cx) => handlers.onZoomPlanet(planet.id, cx),
  }).accessibility_label('Zoom to this planet');
}
