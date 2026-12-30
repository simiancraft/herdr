/** Top header strip: Back, view title, breadcrumb, scan selector, Needs you, Decisions, mode, and close. */

import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { ICONS } from '../../model/assets.ts';
import { bodyLabel, formatNarrowPlanetContext } from '../../model/format/agent.ts';
import { SCAN_MODES, viewTitleFor } from '../../model/presentation.ts';
import type { ScanMode } from '../../model/types.ts';
import { applyKeyboardFocusMark } from '../../ui/focus.ts';
import { toggleChip } from '../../ui/toggle-chip.ts';
import { TOP_BAR_H } from './layout.ts';
import type { ShellProps } from './types.ts';

function scanIconPath(scanId: ScanMode): string | null {
  if (scanId === 'activity') return ICONS.activity;
  if (scanId === 'attention') return ICONS.attention;
  return null;
}

/** Top header strip: Back, Breadcrumb, Scan selector, Needs you & Factory decisions, Mode & Close. */
export function renderTopBar(props: ShellProps): NativeElement {
  const {
    t,
    snapshot,
    index,
    tab,
    scale,
    scan,
    machineId,
    systemId,
    planetId,
    canGoBack,
    handlers,
  } = props;
  const focusedId = props.focusedMemberId ?? null;
  const machine = machineId !== null ? (index.machineById.get(machineId) ?? null) : null;
  const sys = systemId !== null ? (index.systemById.get(systemId) ?? null) : null;
  const planet = planetId !== null ? (index.bodyById.get(planetId) ?? null) : null;
  const needsCount = snapshot.attentionQueue.length;
  const decisionCount = snapshot.factories.reduce((sum, f) => sum + f.decisionCount, 0);
  const visibleScans = SCAN_MODES.filter((s) => props.modePresentation.allowedScanIds.has(s.id));
  const activeScan = visibleScans.find((s) => s.id === scan) ?? visibleScans[0];

  const cycleScans = props.modePresentation.cycleScansOnNarrow && props.narrowWindow;
  const nextScan =
    visibleScans[(visibleScans.findIndex((s) => s.id === scan) + 1) % visibleScans.length];
  const viewTitle = viewTitleFor(tab, scale);
  const narrowUniverseContext =
    tab === 'universe' && props.narrowWindow
      ? scale === 'galaxy' && machine !== null
        ? machine.displayName
        : scale === 'system' && sys !== null
          ? `${sys.machineName} / ${sys.name}`
          : scale === 'planet' && planet !== null
            ? formatNarrowPlanetContext(planet, sys)
            : null
      : null;

  return (
    h_flex()
      .w_full()
      .h(TOP_BAR_H)
      .flex_none()
      .px(14)
      .gap(12)
      .items_center()
      .justify_between()
      .bg(t.panelDenseBg)
      .border_b(1)
      .border_color(t.hairline)
      // Left cluster: Back + View title + Breadcrumb (flex_1 so breadcrumbs shorten first without moving center/right controls)
      .child(
        h_flex()
          .flex_1()
          .items_center()
          .gap(10)
          .min_w(0)
          .overflow_hidden()
          .child(
            applyKeyboardFocusMark(
              h_flex()
                .id('top-back')
                .flex_none()
                .h(28)
                .px(8)
                .gap(5)
                .items_center()
                .border(1)
                .border_color(t.hairline)
                .text_size(12)
                .text_color(canGoBack ? t.text : t.textDim)
                .when(canGoBack, (el) =>
                  el
                    .cursor_pointer()
                    .hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong))
                    .on_click((_e, cx) => handlers.onBack(cx)),
                )
                .when(!canGoBack, (el) => el.opacity(0.4))
                .child(
                  svg(ICONS.back)
                    .size(15)
                    .flex_none()
                    .text_color(canGoBack ? t.text : t.textDim),
                )
                .tooltip('Back')
                .when(!props.narrowWindow, (el) => el.child('Back')),
              t,
              focusedId === 'top-back',
            ),
          )
          .child(
            div().flex_none().text_size(13).font_semibold().text_color(t.text).child(viewTitle),
          )
          .when(narrowUniverseContext !== null, (el) =>
            el.child(
              div()
                .min_w(0)
                .text_size(12)
                .text_color(t.textMuted)
                .truncate()
                .child(narrowUniverseContext ?? ''),
            ),
          )
          .when(tab === 'universe' && !props.narrowWindow, (el) =>
            el.child(
              h_flex()
                .flex_1()
                .min_w(0)
                .overflow_hidden()
                .items_center()
                .gap(6)
                .text_size(12)
                .text_color(t.textMuted)
                .child(
                  applyKeyboardFocusMark(
                    div()
                      .id('crumb-universe')
                      .flex_none()
                      .cursor_pointer()
                      .hover((s) => s.text_color(t.text))
                      .on_click((_e, cx) => handlers.onCrumbUniverse(cx))
                      .child('All'),
                    t,
                    focusedId === 'crumb-universe',
                    'link',
                  ),
                )
                .when(machine !== null && scale !== 'all', (mEl) =>
                  mEl.child(div().flex_none().text_color(t.textDim).child('/')).child(
                    applyKeyboardFocusMark(
                      div()
                        .id('crumb-machine')
                        .min_w(0)
                        .truncate()
                        .cursor_pointer()
                        .hover((s) => s.text_color(t.text))
                        .on_click((_e, cx) => {
                          if (machine) handlers.onCrumbMachine(machine.id, cx);
                        })
                        .child(machine?.displayName ?? ''),
                      t,
                      focusedId === 'crumb-machine',
                      'link',
                    ),
                  ),
                )
                .when(sys !== null && (scale === 'system' || scale === 'planet'), (sEl) =>
                  sEl.child(div().flex_none().text_color(t.textDim).child('/')).child(
                    applyKeyboardFocusMark(
                      div()
                        .id('crumb-system')
                        .min_w(0)
                        .truncate()
                        .cursor_pointer()
                        .hover((s) => s.text_color(t.text))
                        .on_click((_e, cx) => {
                          if (sys) handlers.onCrumbSystem(sys.id, cx);
                        })
                        .child(sys?.name ?? ''),
                      t,
                      focusedId === 'crumb-system',
                      'link',
                    ),
                  ),
                )
                .when(planet !== null && scale === 'planet', (pEl) =>
                  pEl.child(div().flex_none().text_color(t.textDim).child('/')).child(
                    div()
                      .min_w(0)
                      .truncate()
                      .text_color(t.text)
                      .font_medium()
                      .child(planet ? bodyLabel(planet) : ''),
                  ),
                ),
            ),
          ),
      )
      // Center cluster: Scan selector anchored independently of breadcrumb length
      .when(tab === 'universe', (el) =>
        el.child(
          h_flex()
            .id('top-scan-cluster')
            .flex_none()
            .items_center()
            .gap(4)
            .tooltip(activeScan?.legend ?? '')
            .children(
              visibleScans
                .filter((s) => !cycleScans || s.id === activeScan?.id)
                .map((s) =>
                  toggleChip(t, {
                    id: `scan-${s.id}`,
                    label: cycleScans ? `${s.label} ›` : s.label,
                    active: scan === s.id,
                    icon: scanIconPath(s.id),
                    compact: true,
                    focused: focusedId === `scan-${s.id}`,
                    tooltip: cycleScans ? `Next scan · ${nextScan?.label ?? ''}` : s.legend,
                    onClick: (cx) =>
                      handlers.onSelectScan(cycleScans && nextScan ? nextScan.id : s.id, cx),
                  }),
                ),
            ),
        ),
      )
      // Right cluster: fixed-width slots so count changes never shift controls under the pointer
      .child(
        h_flex()
          .items_center()
          .gap(8)
          .flex_none()
          .child(
            applyKeyboardFocusMark(
              h_flex()
                .id('top-needs-you')
                .w(props.narrowWindow ? 59 : 122)
                .h(28)
                .px(8)
                .gap(6)
                .items_center()
                .justify_center()
                .bg(needsCount > 0 ? t.blockedFill : t.panelBg)
                .border(1)
                .border_color(needsCount > 0 ? t.blocked : t.hairline)
                .text_size(12)
                .font_semibold()
                .text_color(needsCount > 0 ? t.blocked : t.textMuted)
                .cursor_pointer()
                .tooltip('Distinct agents waiting on your input (oldest first)')
                .hover((s) =>
                  s.bg(needsCount > 0 ? t.blockedFill : t.hoverBg).border_color(t.blocked),
                )
                .on_click((_e, cx) => handlers.onOpenNeedsYou(cx))
                .child(
                  svg(ICONS.attention)
                    .size(15)
                    .flex_none()
                    .text_color(needsCount > 0 ? t.blocked : t.textMuted),
                )
                .child(props.narrowWindow ? String(needsCount) : `Needs you ${needsCount}`),
              t,
              focusedId === 'top-needs-you',
            ),
          )
          .child(
            snapshot.factories.length > 0
              ? applyKeyboardFocusMark(
                  h_flex()
                    .id('top-factory-decisions')
                    .w(props.narrowWindow ? 62 : 118)
                    .h(28)
                    .px(8)
                    .gap(5)
                    .items_center()
                    .justify_center()
                    .bg(decisionCount > 0 ? t.decisionFill : t.panelBg)
                    .border(1)
                    .border_color(decisionCount > 0 ? t.decision : t.hairline)
                    .text_size(11.5)
                    .text_color(decisionCount > 0 ? t.decision : t.textDim)
                    .cursor_pointer()
                    .tooltip(
                      'Factory cards awaiting decision (kept separate from live agent alerts)',
                    )
                    .hover((s) => s.bg(t.hoverBg).border_color(t.decision))
                    .on_click((_e, cx) => handlers.onOpenFactoryDecisions(cx))
                    .child(
                      svg(ICONS.factory)
                        .size(14)
                        .flex_none()
                        .text_color(decisionCount > 0 ? t.decision : t.textDim),
                    )
                    .child(
                      props.narrowWindow ? String(decisionCount) : `Decisions ${decisionCount}`,
                    ),
                  t,
                  focusedId === 'top-factory-decisions',
                )
              : div()
                  .w(props.narrowWindow ? 62 : 118)
                  .h(28)
                  .flex_none(),
          )
          .child(
            applyKeyboardFocusMark(
              h_flex()
                .id('top-demo-toggle')
                .w(66)
                .h(28)
                .items_center()
                .justify_center()
                .bg(props.modePresentation.modeToggleActive ? t.cyanFill : t.panelBg)
                .border(1)
                .border_color(props.modePresentation.modeToggleActive ? t.cyan : t.hairline)
                .text_size(11.5)
                .font_semibold()
                .text_color(props.modePresentation.modeToggleActive ? t.cyan : t.textMuted)
                .cursor_pointer()
                .tooltip('Switch between live Herdr data and private-free synthetic demo')
                .hover((s) =>
                  props.modePresentation.modeToggleActive
                    ? s.bg(t.cyanFill)
                    : s.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text),
                )
                .on_click((_e, cx) => handlers.onToggleDemo(cx))
                .child(props.modePresentation.modeBadgeLabel),
              t,
              focusedId === 'top-demo-toggle',
            ),
          )
          .when(props.isOverlay, (el) =>
            el.child(
              applyKeyboardFocusMark(
                h_flex()
                  .id('top-close-overlay')
                  .w(28)
                  .h(28)
                  .items_center()
                  .justify_center()
                  .border(1)
                  .border_color(t.hairline)
                  .cursor_pointer()
                  .tooltip('Close Simian Space overlay (Esc)')
                  .hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong))
                  .on_click((_e, cx) => handlers.onCloseOverlay(cx))
                  .child(svg(ICONS.close).size(15).flex_none().text_color(t.textMuted)),
                t,
                focusedId === 'top-close-overlay',
              ),
            ),
          ),
      )
  );
}
