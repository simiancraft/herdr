/** Top header strip: Back, view title, breadcrumb, scan selector, Needs you, Decisions, mode, and close. */

import { h_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { ICONS } from '../../model/assets.ts';
import { bodyLabel, formatNarrowPlanetContext } from '../../model/format/agent.ts';
import { SCAN_MODES, viewTitleFor } from '../../model/presentation.ts';
import type { Body, Machine, ScanMode, System } from '../../model/types.ts';
import { applyKeyboardFocusMark } from '../../ui/focus.ts';
import { toggleChip } from '../../ui/toggle-chip.ts';
import { CONTROL, ICON_SIZE, OPACITY, RULE, SPACE, TEXT_SIZE } from '../../ui/tokens.ts';
import { TOP_BAR_H } from './layout.ts';
import type { ShellProps } from './types.ts';

const NEEDS_YOU_WIDE_W = 122;
const NEEDS_YOU_NARROW_W = 59;
const DECISIONS_WIDE_W = 118;
const DECISIONS_NARROW_W = 62;
const MODE_TOGGLE_W = 66;

/** Top header strip: Back, Breadcrumb, Scan selector, Needs you, Factory decisions, Mode, and Close. */
export function renderTopBar(props: ShellProps): NativeElement {
  const { t, index, tab, machineId, systemId, planetId } = props;
  const focusedId = props.focusedMemberId ?? null;
  const machine = machineId !== null ? (index.machineById.get(machineId) ?? null) : null;
  const sys = systemId !== null ? (index.systemById.get(systemId) ?? null) : null;
  const planet = planetId !== null ? (index.bodyById.get(planetId) ?? null) : null;

  return h_flex()
    .w_full()
    .h(TOP_BAR_H)
    .flex_none()
    .px(SPACE.s14)
    .gap(SPACE.s12)
    .items_center()
    .justify_between()
    .bg(t.panelDenseBg)
    .border_b(RULE.hairline)
    .border_color(t.hairline)
    .child(renderLeftCluster(props, machine, sys, planet, focusedId))
    .when(tab === 'universe', (el) => el.child(renderScanCluster(props, focusedId)))
    .child(renderUtilityCluster(props, focusedId));
}

function scanIconPath(scanId: ScanMode): string | null {
  if (scanId === 'activity') return ICONS.activity;
  if (scanId === 'attention') return ICONS.attention;
  return null;
}

function renderLeftCluster(
  props: ShellProps,
  machine: Machine | null,
  sys: System | null,
  planet: Body | null,
  focusedId: string | null,
): NativeElement {
  const { t, tab, scale } = props;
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

  return h_flex()
    .flex_1()
    .items_center()
    .gap(SPACE.s10)
    .min_w(SPACE.s0)
    .overflow_hidden()
    .child(renderBackButton(props, focusedId))
    .child(
      div()
        .flex_none()
        .text_size(TEXT_SIZE.lead)
        .font_semibold()
        .text_color(t.text)
        .child(viewTitle),
    )
    .when(narrowUniverseContext !== null, (el) =>
      el.child(
        div()
          .min_w(SPACE.s0)
          .text_size(TEXT_SIZE.body)
          .text_color(t.textMuted)
          .truncate()
          .child(narrowUniverseContext ?? ''),
      ),
    )
    .when(tab === 'universe' && !props.narrowWindow, (el) =>
      el.child(renderBreadcrumbTrail(props, machine, sys, planet, focusedId)),
    );
}

function renderBackButton(props: ShellProps, focusedId: string | null): NativeElement {
  const { t, canGoBack, narrowWindow, handlers } = props;
  return applyKeyboardFocusMark(
    h_flex()
      .id('top-back')
      .flex_none()
      .h(CONTROL.buttonH)
      .px(SPACE.s8)
      .gap(SPACE.s5)
      .items_center()
      .border(RULE.hairline)
      .border_color(t.hairline)
      .text_size(TEXT_SIZE.body)
      .text_color(canGoBack ? t.text : t.textDim)
      .when(canGoBack, (el) =>
        el
          .cursor_pointer()
          .hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong))
          .on_click((_e, cx) => handlers.onBack(cx)),
      )
      .when(!canGoBack, (el) => el.opacity(OPACITY.disabled))
      .child(
        svg(ICONS.back)
          .size(ICON_SIZE.md)
          .flex_none()
          .text_color(canGoBack ? t.text : t.textDim),
      )
      .tooltip('Back')
      .when(!narrowWindow, (el) => el.child('Back')),
    t,
    focusedId === 'top-back',
  );
}

function renderBreadcrumbTrail(
  props: ShellProps,
  machine: Machine | null,
  sys: System | null,
  planet: Body | null,
  focusedId: string | null,
): NativeElement {
  const { t, scale, handlers } = props;
  return h_flex()
    .flex_1()
    .min_w(SPACE.s0)
    .overflow_hidden()
    .items_center()
    .gap(SPACE.s6)
    .text_size(TEXT_SIZE.body)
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
            .min_w(SPACE.s0)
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
            .min_w(SPACE.s0)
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
          .min_w(SPACE.s0)
          .truncate()
          .text_color(t.text)
          .font_medium()
          .child(planet ? bodyLabel(planet) : ''),
      ),
    );
}

function renderScanCluster(props: ShellProps, focusedId: string | null): NativeElement {
  const { t, scan, handlers } = props;
  const visibleScans = SCAN_MODES.filter((s) => props.modePresentation.allowedScanIds.has(s.id));
  const activeScan = visibleScans.find((s) => s.id === scan) ?? visibleScans[0];
  const cycleScans = props.modePresentation.cycleScansOnNarrow && props.narrowWindow;
  const nextScan =
    visibleScans[(visibleScans.findIndex((s) => s.id === scan) + 1) % visibleScans.length];

  return h_flex()
    .id('top-scan-cluster')
    .flex_none()
    .items_center()
    .gap(SPACE.s4)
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
            onClick: (cx) => handlers.onSelectScan(cycleScans && nextScan ? nextScan.id : s.id, cx),
          }),
        ),
    );
}

function renderUtilityCluster(props: ShellProps, focusedId: string | null): NativeElement {
  return h_flex()
    .items_center()
    .gap(SPACE.s8)
    .flex_none()
    .child(renderNeedsYouButton(props, focusedId))
    .child(renderDecisionsSlot(props, focusedId))
    .child(renderModeToggle(props, focusedId))
    .when(props.isOverlay, (el) => el.child(renderCloseOverlayButton(props, focusedId)));
}

function renderNeedsYouButton(props: ShellProps, focusedId: string | null): NativeElement {
  const { t, snapshot, narrowWindow, handlers } = props;
  const needsCount = snapshot.attentionQueue.length;

  return applyKeyboardFocusMark(
    h_flex()
      .id('top-needs-you')
      .w(narrowWindow ? NEEDS_YOU_NARROW_W : NEEDS_YOU_WIDE_W)
      .h(CONTROL.buttonH)
      .px(SPACE.s8)
      .gap(SPACE.s6)
      .items_center()
      .justify_center()
      .bg(needsCount > 0 ? t.blockedFill : t.panelBg)
      .border(RULE.hairline)
      .border_color(needsCount > 0 ? t.blocked : t.hairline)
      .text_size(TEXT_SIZE.body)
      .font_semibold()
      .text_color(needsCount > 0 ? t.blocked : t.textMuted)
      .cursor_pointer()
      .tooltip('Distinct agents waiting on your input (oldest first)')
      .hover((s) => s.bg(needsCount > 0 ? t.blockedFill : t.hoverBg).border_color(t.blocked))
      .on_click((_e, cx) => handlers.onOpenNeedsYou(cx))
      .child(
        svg(ICONS.attention)
          .size(ICON_SIZE.md)
          .flex_none()
          .text_color(needsCount > 0 ? t.blocked : t.textMuted),
      )
      .child(narrowWindow ? String(needsCount) : `Needs you ${needsCount}`),
    t,
    focusedId === 'top-needs-you',
  );
}

function renderDecisionsSlot(props: ShellProps, focusedId: string | null): NativeElement {
  const { t, snapshot, narrowWindow, handlers } = props;
  const slotWidth = narrowWindow ? DECISIONS_NARROW_W : DECISIONS_WIDE_W;
  if (snapshot.factories.length === 0) {
    return div().w(slotWidth).h(CONTROL.buttonH).flex_none();
  }
  const decisionCount = snapshot.factories.reduce((sum, f) => sum + f.decisionCount, 0);

  return applyKeyboardFocusMark(
    h_flex()
      .id('top-factory-decisions')
      .w(slotWidth)
      .h(CONTROL.buttonH)
      .px(SPACE.s8)
      .gap(SPACE.s5)
      .items_center()
      .justify_center()
      .bg(decisionCount > 0 ? t.decisionFill : t.panelBg)
      .border(RULE.hairline)
      .border_color(decisionCount > 0 ? t.decision : t.hairline)
      .text_size(TEXT_SIZE.compact)
      .text_color(decisionCount > 0 ? t.decision : t.textDim)
      .cursor_pointer()
      .tooltip('Factory cards awaiting decision (kept separate from live agent alerts)')
      .hover((s) => s.bg(t.hoverBg).border_color(t.decision))
      .on_click((_e, cx) => handlers.onOpenFactoryDecisions(cx))
      .child(
        svg(ICONS.factory)
          .size(ICON_SIZE.sm)
          .flex_none()
          .text_color(decisionCount > 0 ? t.decision : t.textDim),
      )
      .child(narrowWindow ? String(decisionCount) : `Decisions ${decisionCount}`),
    t,
    focusedId === 'top-factory-decisions',
  );
}

function renderModeToggle(props: ShellProps, focusedId: string | null): NativeElement {
  const { t, modePresentation, handlers } = props;
  return applyKeyboardFocusMark(
    h_flex()
      .id('top-demo-toggle')
      .w(MODE_TOGGLE_W)
      .h(CONTROL.buttonH)
      .items_center()
      .justify_center()
      .bg(modePresentation.modeToggleActive ? t.cyanFill : t.panelBg)
      .border(RULE.hairline)
      .border_color(modePresentation.modeToggleActive ? t.cyan : t.hairline)
      .text_size(TEXT_SIZE.compact)
      .font_semibold()
      .text_color(modePresentation.modeToggleActive ? t.cyan : t.textMuted)
      .cursor_pointer()
      .tooltip('Switch between live Herdr data and private-free synthetic demo')
      .hover((s) =>
        modePresentation.modeToggleActive
          ? s.bg(t.cyanFill)
          : s.bg(t.hoverBg).border_color(t.borderStrong).text_color(t.text),
      )
      .on_click((_e, cx) => handlers.onToggleDemo(cx))
      .child(modePresentation.modeBadgeLabel),
    t,
    focusedId === 'top-demo-toggle',
  );
}

function renderCloseOverlayButton(props: ShellProps, focusedId: string | null): NativeElement {
  const { t, handlers } = props;
  return applyKeyboardFocusMark(
    h_flex()
      .id('top-close-overlay')
      .w(CONTROL.iconButtonSize)
      .h(CONTROL.iconButtonSize)
      .items_center()
      .justify_center()
      .border(RULE.hairline)
      .border_color(t.hairline)
      .cursor_pointer()
      .tooltip('Close Simian Space overlay (Esc)')
      .hover((s) => s.bg(t.hoverBg).border_color(t.borderStrong))
      .on_click((_e, cx) => handlers.onCloseOverlay(cx))
      .child(svg(ICONS.close).size(ICON_SIZE.md).flex_none().text_color(t.textMuted)),
    t,
    focusedId === 'top-close-overlay',
  );
}
