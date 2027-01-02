import { factoryActivity } from '../../model/factory/activity.ts';
import { decisionBadge } from '../../model/factory/totals.ts';
import { showsFactoryOverview } from '../../model/select/selection.ts';
import { displayTitle } from '../../ui/display-title.ts';
/** Top header strip: Back, view title, breadcrumb, scan selector, Needs you, Decisions, mode, and close. */

import { h_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { ICONS } from '../../model/assets.ts';
import { bodyWords, formatNarrowPlanetContext } from '../../model/format/agent.ts';
import { nextScanChip } from '../../model/mode.ts';
import { needsYouHint } from '../../model/next-need.ts';
import { SCAN_MODES, viewTitleFor } from '../../model/presentation.ts';
import { openBody, planetSteps } from '../../model/select/planet-steps.ts';
import { NO_SCAN_GAPS } from '../../model/select/scan-gaps.ts';
import type { Body, Machine, ScanMode, System } from '../../model/types.ts';
import { type BreadcrumbItem, breadcrumb } from '../../ui/breadcrumb.ts';
import { button } from '../../ui/button.ts';
import { toggleChip } from '../../ui/toggle.ts';
import { CONTROL, RULE, SPACE, TEXT_SIZE } from '../../ui/tokens.ts';
import { TOP_BAR_H } from './layout.ts';
import type { ShellProps } from './types.ts';

const NEEDS_YOU_WIDE_W = 122;
const NEEDS_YOU_NARROW_W = 59;
const DECISIONS_WIDE_W = 118;
const DECISIONS_NARROW_W = 62;
const MODE_TOGGLE_W = 66;
const MODE_TOGGLE_TIGHT_W = 44;

/** Top header strip: Back, Breadcrumb, Scan selector, Needs you, Factory decisions, Mode, and Close. */
export function renderTopBar(props: ShellProps): NativeElement {
  const { t, index, tab, machineId, systemId, planetId } = props;
  const focusedId = props.focusedMemberId ?? null;
  const machine = machineId !== null ? (index.machineById.get(machineId) ?? null) : null;
  const sys = systemId !== null ? (index.systemById.get(systemId) ?? null) : null;
  const planet = planetId !== null ? openBody(index, planetId) : null;

  const openedFactory =
    tab === 'factories' &&
    props.factoryId !== null &&
    !showsFactoryOverview(props.snapshot, tab, props.factoryId)
      ? props.index.factoryById.get(props.factoryId)
      : undefined;
  const openedLook = openedFactory ? props.factoryLooks?.get(openedFactory.id) : undefined;

  const tight = props.headerRoom === 'tight';

  return h_flex()
    .w_full()
    .h(TOP_BAR_H)
    .flex_none()
    .px(tight ? SPACE.s8 : SPACE.s14)
    .gap(tight ? SPACE.s6 : SPACE.s12)
    .items_center()
    .justify_between()
    .bg(t.panelDenseBg)
    .border_b(openedLook ? RULE.accent : RULE.hairline)
    .border_color(openedLook ? (openedLook.hex as Color) : t.hairline)
    .child(renderLeftCluster(props, machine, sys, planet, focusedId))
    .when(tab === 'universe' && props.modePresentation.allowedScanIds.size > 0, (el) =>
      el.child(renderScanCluster(props, focusedId)),
    )
    .child(renderUtilityCluster(props, focusedId));
}

const SCAN_ICONS: Readonly<Record<ScanMode, string>> = {
  activity: ICONS.activity,
  attention: ICONS.attention,
  communication: ICONS.message,
  consumption: ICONS.tokens,
  context: ICONS.context,
  ownership: ICONS.agents,
};

function renderLeftCluster(
  props: ShellProps,
  machine: Machine | null,
  sys: System | null,
  planet: Body | null,
  focusedId: string | null,
): NativeElement {
  const { t, tab, scale } = props;
  const tight = props.headerRoom === 'tight';
  const factory =
    tab === 'factories' &&
    props.factoryId !== null &&
    !showsFactoryOverview(props.snapshot, tab, props.factoryId)
      ? props.index.factoryById.get(props.factoryId)
      : undefined;
  const factoryLook = factory ? props.factoryLooks?.get(factory.id) : undefined;
  const accentColor = (factoryLook?.hex ?? t.cyan) as Color;
  const factories = props.snapshot.factories;
  const factoryIndex = factory ? factories.findIndex((item) => item.id === factory.id) : -1;
  const prevFactory =
    factory && factories.length > 1 && factoryIndex >= 0
      ? factories[(factoryIndex - 1 + factories.length) % factories.length]
      : undefined;
  const nextFactory =
    factory && factories.length > 1 && factoryIndex >= 0
      ? factories[(factoryIndex + 1) % factories.length]
      : undefined;
  const viewTitle =
    tab === 'factories' &&
    (showsFactoryOverview(props.snapshot, tab, props.factoryId) ||
      props.snapshot.factories.length === 0)
      ? 'FACTORIES'
      : viewTitleFor(tab, scale);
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

  const cluster = h_flex()
    .flex_1()
    .items_center()
    .gap(tight ? SPACE.s4 : factory ? SPACE.s8 : SPACE.s10)
    .min_w(SPACE.s0)
    .overflow_hidden()
    .child(renderBackButton(props, focusedId));
  // What has no room beside Back goes to a second line, which is never seen, instead of being cut.
  if (tight) cluster.h(CONTROL.buttonH).flex_wrap();
  // The header of a system or a planet keeps its room for the name and the steps to the next one.
  const crowded =
    (scale === 'system' || scale === 'planet') && tab === 'universe' && isCrowded(props);
  const title = (
    factory
      ? div()
          .min_w(SPACE.s0)
          .truncate()
          .font_medium()
          .text_size(TEXT_SIZE.titleLg)
          .text_color(t.text)
          .border_b(RULE.accent)
          .border_color(accentColor)
          .pb(SPACE.s1)
          .child(factory.name)
          .tooltip(factory.name)
      : displayTitle(viewTitle, 11, t.text)
  ).id('view-title');
  if (!crowded) cluster.child(title);
  if (prevFactory && nextFactory) {
    cluster.child(
      h_flex()
        .flex_none()
        .items_center()
        .gap(SPACE.s4)
        .child(
          button(t, {
            id: 'factory-prev',
            icon: ICONS.chevronLeft,
            tone: 'quiet',
            size: 'icon',
            focused: focusedId === 'factory-prev',
            tooltip: `Previous: ${prevFactory.name}`,
            onClick: (cx) => props.handlers.onSelectFactory(prevFactory.id, cx),
          }),
        )
        .child(
          button(t, {
            id: 'factory-next',
            icon: ICONS.chevronRight,
            tone: 'quiet',
            size: 'icon',
            focused: focusedId === 'factory-next',
            tooltip: `Next: ${nextFactory.name}`,
            onClick: (cx) => props.handlers.onSelectFactory(nextFactory.id, cx),
          }),
        ),
    );
  }
  if (tab === 'universe' && scale === 'system' && sys !== null && machine !== null) {
    cluster.child(renderSystemSteps(props, machine, sys, focusedId));
  }
  if (tab === 'universe' && scale === 'planet' && planet !== null) {
    cluster.child(renderPlanetSteps(props, planet, focusedId));
  }
  if (factory && !props.narrowWindow)
    cluster.child(
      div()
        .flex_none()
        .text_size(TEXT_SIZE.body)
        .text_color(t.text)
        .child(factoryActivity(factory, props.nowMs).status),
    );
  return cluster
    .when(narrowUniverseContext !== null, (el) =>
      el.child(
        renderNarrowContext(
          t,
          narrowUniverseContext ?? '',
          // A planet's own screen names its system; the header has room for one name.
          scale === 'planet' ? (planet?.label ?? null) : crowded ? (sys?.name ?? null) : null,
        ),
      ),
    )
    .when(tab === 'universe' && !props.narrowWindow, (el) =>
      el.child(renderBreadcrumbTrail(props, machine, sys, planet, focusedId)),
    );
}

// The short name is what must be read; the whole context stands in its tooltip.
function renderNarrowContext(
  t: ShellProps['t'],
  context: string,
  shortName: string | null,
): NativeElement {
  const node = div().min_w(SPACE.s0).text_size(TEXT_SIZE.body).text_color(t.textMuted).truncate();
  return shortName === null
    ? node.child(context)
    : node.id('top-context').tooltip(context).child(shortName);
}

function isCrowded(props: ShellProps): boolean {
  const chips = props.modePresentation.allowedScanIds.size;
  if (!props.narrowWindow) return chips > 2;
  return !props.modePresentation.cycleScansOnNarrow && chips > 1;
}

// Previous and next system of the same machine.
function renderSystemSteps(
  props: ShellProps,
  machine: Machine,
  sys: System,
  focusedId: string | null,
): NativeElement {
  const { t, index, handlers } = props;
  const ids = machine.systemIds;
  const at = ids.indexOf(sys.id);
  const step = (id: string, delta: -1 | 1, icon: string, word: string): NativeElement | null => {
    const other =
      ids.length > 1
        ? index.systemById.get(ids[(at + delta + ids.length) % ids.length] ?? '')
        : undefined;
    return other === undefined
      ? null
      : button(t, {
          id,
          icon,
          tone: 'quiet',
          size: 'icon',
          focused: focusedId === id,
          tooltip: `${word}: ${other.name}`,
          onClick: (cx) => handlers.onCrumbSystem(other.id, cx),
        }).accessibility_label(`${word} system`);
  };
  const row = h_flex().flex_none().items_center().gap(SPACE.s4);
  for (const stepButton of [
    step('system-prev', -1, ICONS.chevronLeft, 'Previous'),
    step('system-next', 1, ICONS.chevronRight, 'Next'),
  ]) {
    if (stepButton !== null) row.child(stepButton);
  }
  return row;
}

// Previous and next planet of the system, or sister moon of the same planet.
function renderPlanetSteps(
  props: ShellProps,
  planet: Body,
  focusedId: string | null,
): NativeElement {
  const { t, index, handlers } = props;
  const row = h_flex().flex_none().items_center().gap(SPACE.s4);
  for (const { id, delta, word, key, body } of planetSteps(index, planet.id)) {
    row.child(
      button(t, {
        id,
        icon: delta < 0 ? ICONS.chevronLeft : ICONS.chevronRight,
        tone: 'quiet',
        size: 'icon',
        focused: focusedId === id,
        tooltip: `${word}: ${bodyWords(body)} (${key})`,
        onClick: (cx) => (delta < 0 ? handlers.onPeerPrev(cx) : handlers.onPeerNext(cx)),
      }).accessibility_label(`${word} ${body.role}`),
    );
  }
  return row;
}

function renderBackButton(props: ShellProps, focusedId: string | null): NativeElement {
  const { t, canGoBack, narrowWindow, handlers } = props;
  return button(t, {
    id: 'top-back',
    ...(narrowWindow ? {} : { label: 'Back' }),
    icon: ICONS.back,
    tone: 'ghost',
    size: 'toolbar',
    align: 'start',
    disabled: !canGoBack,
    focused: focusedId === 'top-back',
    tooltip: 'Back',
    onClick: (cx) => handlers.onBack(cx),
  });
}

function renderBreadcrumbTrail(
  props: ShellProps,
  machine: Machine | null,
  sys: System | null,
  planet: Body | null,
  focusedId: string | null,
): NativeElement {
  const { t, scale, handlers } = props;
  const items: BreadcrumbItem[] = [
    {
      id: 'crumb-universe',
      label: 'All',
      shrinkable: false,
      focused: focusedId === 'crumb-universe',
      onClick: (cx) => handlers.onCrumbUniverse(cx),
    },
  ];
  if (machine !== null && scale !== 'all') {
    items.push({
      id: 'crumb-machine',
      label: machine.displayName,
      focused: focusedId === 'crumb-machine',
      onClick: (cx) => handlers.onCrumbMachine(machine.id, cx),
    });
  }
  if (sys !== null && (scale === 'system' || scale === 'planet')) {
    items.push({
      id: 'crumb-system',
      label: sys.name,
      focused: focusedId === 'crumb-system',
      onClick: (cx) => handlers.onCrumbSystem(sys.id, cx),
    });
  }
  if (planet !== null && scale === 'planet') {
    items.push({
      label: bodyWords(planet),
      current: true,
    });
  }
  return breadcrumb(t, { items, role: null });
}

function renderScanCluster(props: ShellProps, focusedId: string | null): NativeElement {
  const { t, scan, handlers } = props;
  const visibleScans = SCAN_MODES.filter((s) => props.modePresentation.allowedScanIds.has(s.id));
  const activeScan = visibleScans.find((s) => s.id === scan) ?? visibleScans[0];
  const cycleScans = props.modePresentation.cycleScansOnNarrow && props.narrowWindow;
  const gaps = props.scanGaps ?? NO_SCAN_GAPS;
  const one = cycleScans
    ? nextScanChip(
        props.modePresentation,
        scan,
        props.chosenScan ?? scan,
        gaps,
        (id) => visibleScans.find((s) => s.id === id)?.label ?? '',
      )
    : null;
  const room = props.headerRoom ?? 'wide';
  const iconOnly =
    room === 'tight' ||
    (!cycleScans && (room === 'short' || (room === 'middle' && visibleScans.length > 2)));
  const cluster = h_flex().id('top-scan-cluster');
  // In the last resort the scans give way, so that Close is never cut off.
  if (room === 'tight') cluster.overflow_hidden();
  else cluster.flex_none();

  return cluster
    .items_center()
    .gap(SPACE.s4)
    .tooltip(activeScan?.legend ?? '')
    .children(
      visibleScans
        .filter((s) => !cycleScans || s.id === activeScan?.id)
        .map((s) =>
          toggleChip(t, {
            id: `scan-${s.id}`,
            label: s.label,
            trailingIcon: cycleScans ? ICONS.chevronRight : undefined,
            active: scan === s.id,
            icon: iconOnly || s.id === 'activity' || s.id === 'attention' ? SCAN_ICONS[s.id] : null,
            iconOnly,
            size: 'sm',
            focused: focusedId === `scan-${s.id}`,
            disabled: one?.isIdle ?? gaps.has(s.id),
            tooltip: scanTooltip(
              s.label,
              one?.hint ?? gaps.get(s.id) ?? s.legend,
              // Without a next one the reason stands alone: it is not about this scan.
              iconOnly && one?.isIdle !== true,
            ),
            onClick: (cx) => handlers.onSelectScan(one?.next ?? s.id, cx),
          }),
        ),
    );
}

function scanTooltip(label: string, hint: string, iconOnly: boolean): string {
  return iconOnly ? `${label} · ${hint}` : hint;
}

function renderUtilityCluster(props: ShellProps, focusedId: string | null): NativeElement {
  const cluster = h_flex()
    .items_center()
    .gap(props.headerRoom === 'tight' ? SPACE.s4 : SPACE.s8)
    .flex_none()
    .child(renderNeedsYouButton(props, focusedId));
  const decisions = showsFactoryOverview(props.snapshot, props.tab, props.factoryId)
    ? null
    : renderDecisionsSlot(props, focusedId);
  if (decisions !== null) cluster.child(decisions);
  return cluster
    .child(renderModeToggle(props, focusedId))
    .when(props.isOverlay, (el) => el.child(renderCloseOverlayButton(props, focusedId)));
}

function renderNeedsYouButton(props: ShellProps, focusedId: string | null): NativeElement {
  const { t, index, narrowWindow, handlers } = props;
  const { questions: needsCount, failed } = index.attention;
  const n = failed.length;
  const failureOnly = n > 0 && !needsCount;
  const plain = narrowWindow ? String(needsCount) : `Needs you ${needsCount}`;
  const failures = narrowWindow ? String(n) : `${n} failed`;
  const both = n > 0 && !failureOnly;
  const label = failureOnly ? failures : both && !narrowWindow ? `${plain} · ${failures}` : plain;
  const width = narrowWindow ? NEEDS_YOU_NARROW_W : NEEDS_YOU_WIDE_W;

  return toggleChip(t, {
    id: 'top-needs-you',
    label,
    active: needsCount + n > 0,
    size: 'toolbar-wide',
    tone: failureOnly ? 'error' : 'warning',
    width: both
      ? Math.max(
          width,
          narrowWindow ? 66 + (label.length + failures.length) * 8 : 46 + label.length * 8,
        )
      : width,
    icon: failureOnly ? ICONS.failed : ICONS.attention,
    second: both && narrowWindow ? { icon: ICONS.failed, label: failures } : undefined,
    focused: focusedId === 'top-needs-you',
    tooltip: needsYouHint(index, props.tab),
    onClick: (cx) => handlers.onOpenNeedsYou(cx),
  });
}

function renderDecisionsSlot(props: ShellProps, focusedId: string | null): NativeElement | null {
  const { t, snapshot, narrowWindow, handlers } = props;
  const tight = props.headerRoom === 'tight';
  const slotWidth = narrowWindow ? DECISIONS_NARROW_W : DECISIONS_WIDE_W;
  const current =
    props.factoryId === null ? null : (props.index.factoryById.get(props.factoryId) ?? null);
  const badge = decisionBadge(snapshot.factories, current);
  if (!badge) return tight ? null : div().w(slotWidth).h(CONTROL.buttonH).flex_none();
  const { count, unread, hint } = badge;
  const plus = unread > 0 ? '+' : '';

  return toggleChip(t, {
    id: 'top-factory-decisions',
    label: narrowWindow ? `${count}${plus}` : `Decisions ${count}${plus}`,
    active: count > 0,
    size: 'toolbar-compact',
    tone: 'amber',
    ...(tight ? {} : { width: slotWidth }),
    icon: ICONS.factory,
    focused: focusedId === 'top-factory-decisions',
    tooltip: hint,
    onClick: (cx) => handlers.onOpenFactoryDecisions(cx),
  });
}

function renderModeToggle(props: ShellProps, focusedId: string | null): NativeElement {
  const { t, modePresentation, handlers } = props;
  return toggleChip(t, {
    id: 'top-demo-toggle',
    label: modePresentation.modeBadgeLabel,
    active: modePresentation.modeToggleActive,
    size: 'toolbar-plain',
    tone: 'cyan',
    width: props.headerRoom === 'tight' ? MODE_TOGGLE_TIGHT_W : MODE_TOGGLE_W,
    focused: focusedId === 'top-demo-toggle',
    tooltip: 'Switch between live Herdr data and private-free synthetic demo',
    onClick: (cx) => handlers.onToggleDemo(cx),
  });
}

function renderCloseOverlayButton(props: ShellProps, focusedId: string | null): NativeElement {
  const { t, handlers } = props;
  return button(t, {
    id: 'top-close-overlay',
    icon: ICONS.close,
    tone: 'quiet',
    size: 'icon',
    focused: focusedId === 'top-close-overlay',
    tooltip: 'Close Simian Space overlay (Esc)',
    onClick: (cx) => handlers.onCloseOverlay(cx),
  });
}
