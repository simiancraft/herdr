import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { planetVisual } from '../../../bodies/planet-visual.ts';
import { contextMeter } from '../../../marks/context-meter.ts';
import { statusBadge } from '../../../marks/status-badge.ts';
import { formatPlanetCardTask, planetCardPresentation } from '../../../model/format/agent.ts';
import { formatAgeLabel, formatShortAge } from '../../../model/format/time.ts';
import type { ScanEmphasisLevel } from '../../../model/select/scan.ts';
import { scanEmphasis } from '../../../model/select/scan.ts';
import type { Body, ScanMode } from '../../../model/types.ts';
import { OPACITY, RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import type { UniverseViewHandlers } from '../types.ts';

const PLATE_HEADER_COMPACT_H = 42;
const PLATE_HEADER_WIDE_H = 44;
const TASK_PREVIEW_H_PX = 44;
const SCAN_EMPHASIS_OPACITY: Record<ScanEmphasisLevel, number> = {
  normal: OPACITY.full,
  unknown: OPACITY.emphasisUnknown,
  low: OPACITY.emphasisLow,
  quiet: OPACITY.emphasisQuiet,
};

export interface PeerColumnOptions {
  selected: boolean;
  selectedMoonId: string | null;
  scan: ScanMode;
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
  hasWaiting: boolean;
  hostUnavailable: boolean;
  isMoonWaiting: (moon: Body) => boolean;
  moonWaitingCount: (moon: Body) => number;
  nowMs: number;
  handlers: UniverseViewHandlers;
}

/** Renders one System-scale planet column with header, metrics plate, planet body, task, and footer. */
export function renderPeerColumn(
  t: UiTokens,
  planet: Body,
  opts: PeerColumnOptions,
): NativeElement {
  const opacity = SCAN_EMPHASIS_OPACITY[scanEmphasis(opts.scan, planet, opts.hasWaiting)];
  const borderColor = opts.selected
    ? t.cyan
    : opts.hasWaiting
      ? t.blocked
      : planet.status === 'error'
        ? t.error
        : t.transparent;

  const cardText = planetCardPresentation(planet);
  const blockedSuffix =
    planet.status === 'blocked' && planet.sinceMs !== null
      ? opts.compactCard
        ? (formatShortAge(planet.sinceMs, opts.nowMs, planet.sinceSource) ??
          formatAgeLabel(planet.sinceMs, opts.nowMs, planet.sinceSource))
        : formatAgeLabel(planet.sinceMs, opts.nowMs, planet.sinceSource)
      : null;

  return v_flex()
    .id(`peer-col-${planet.id}`)
    .w(opts.cardWidth)
    .bg(opts.selected ? t.scrimPlanetSelected : t.scrimSoft)
    .border(RULE.hairline)
    .border_color(borderColor)
    .p(opts.compactCard ? SPACE.s10 : SPACE.s12)
    .gap(opts.compactCard ? SPACE.s7 : SPACE.s10)
    .items_center()
    .cursor_pointer()
    .opacity(opacity)
    .hover((s) => s.border_color(t.cyan).bg(t.panelDenseBg))
    .on_click((e, cx) => {
      opts.handlers.onClickPlanet(planet.id, e.click_count, cx);
    })
    .child(renderPeerHeading(t, planet, cardText.heading, cardText.subtitle, opts.compactCard))
    .child(renderPeerMetricsPlate(t, planet, cardText.modelLine, opts))
    .child(
      planetVisual(t, planet, {
        scale: 'card',
        frameSize: opts.frameSize,
        selected: opts.selected,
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
    )
    .child(renderPeerTaskPreview(t, planet))
    .child(renderPeerFooter(t, planet, blockedSuffix, opts.hostUnavailable, opts.handlers));
}

function renderPeerHeading(
  t: UiTokens,
  planet: Body,
  heading: string,
  subtitle: string,
  compactCard: boolean,
): NativeElement {
  return v_flex()
    .w_full()
    .items_center()
    .gap(SPACE.s2)
    .child(
      h_flex()
        .max_w_full()
        .items_center()
        .gap(SPACE.s5)
        .child(
          div()
            .min_w(SPACE.s0)
            .text_size(compactCard ? TEXT_SIZE.titleSm : TEXT_SIZE.titleLg)
            .text_color(t.text)
            .truncate()
            .tooltip(heading)
            .child(heading),
        )
        .when(planet.pinned === true, (el) =>
          el.child(div().flex_none().text_size(TEXT_SIZE.caption).text_color(t.cyan).child('★')),
        ),
    )
    .child(
      div()
        .max_w_full()
        .text_size(TEXT_SIZE.compact)
        .text_color(t.textDim)
        .truncate()
        .child(subtitle),
    );
}

function renderPeerMetricsPlate(
  t: UiTokens,
  planet: Body,
  modelLine: string | null,
  opts: Pick<PeerColumnOptions, 'scan' | 'compactCard' | 'reserveModelSlot' | 'nowMs'>,
): NativeElement {
  const topPlateLine =
    opts.scan === 'ownership' ? (planet.account ?? 'account unknown') : modelLine;
  const ageRow = h_flex()
    .w_full()
    .justify_between()
    .text_size(TEXT_SIZE.caption)
    .child(
      div()
        .text_color(opts.scan === 'consumption' ? t.cyan : t.textDim)
        .truncate()
        .child(
          planet.rateLabel ??
            (planet.sinceSource === 'terminal' ? 'Terminal status' : 'In this state'),
        ),
    )
    .child(
      div()
        .text_color(t.textDim)
        .child(formatAgeLabel(planet.sinceMs, opts.nowMs, planet.sinceSource)),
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
        .child(ageRow)
    : ageRow;

  return v_flex()
    .w_full()
    .gap(SPACE.s5)
    .px(SPACE.s10)
    .py(SPACE.s6)
    .bg(t.scrimPlate)
    .child(headerBlock)
    .when(planet.contextCapacity !== null || opts.scan === 'context', (el) =>
      el.child(contextMeter(t, planet.contextUsed, planet.contextCapacity, true)),
    );
}

function renderPeerTaskPreview(t: UiTokens, planet: Body): NativeElement {
  const taskPreview = formatPlanetCardTask(planet);
  return div()
    .id(`planet-task-${planet.id}`)
    .w_full()
    .h(TASK_PREVIEW_H_PX)
    .overflow_hidden()
    .text_size(TEXT_SIZE.lead)
    .text_color(taskPreview.quiet ? t.textDim : t.text)
    .child(taskPreview.text);
}

function renderPeerFooter(
  t: UiTokens,
  planet: Body,
  blockedSuffix: string | null,
  hostUnavailable: boolean,
  handlers: UniverseViewHandlers,
): NativeElement {
  return h_flex()
    .w_full()
    .items_center()
    .justify_between()
    .gap(SPACE.s4)
    .child(
      statusBadge(t, planet.status, {
        compact: true,
        lastKnown: hostUnavailable,
        ...(blockedSuffix !== null ? { suffix: blockedSuffix } : {}),
      }),
    )
    .child(
      div()
        .id(`zoom-planet-${planet.id}`)
        .px(SPACE.s6)
        .py(SPACE.s2)
        .border(RULE.hairline)
        .border_color(t.borderStrong)
        .text_size(TEXT_SIZE.caption)
        .text_color(t.cyanMuted)
        .hover((s) => s.border_color(t.cyan).bg(t.cyanFill))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          handlers.onZoomPlanet(planet.id, cx);
        })
        .child('Zoom'),
    );
}
