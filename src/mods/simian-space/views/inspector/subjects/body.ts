import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { onPressClick } from '../../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { contextMeter } from '../../../marks/context-meter.ts';
import { requestKindBadge } from '../../../marks/request-kind-badge.ts';
import { statusBadge } from '../../../marks/status-badge.ts';
import { actionTooltip } from '../../../model/actions.ts';
import { ICONS } from '../../../model/assets.ts';
import {
  formatBodyLocationRows,
  formatModel,
  formatRoleHeading,
  summarizeBodyMeasurements,
  TERMINAL_AGE_TOOLTIP,
} from '../../../model/format/agent.ts';
import { formatRequestDirectory } from '../../../model/format/path.ts';
import { formatReportedRequest } from '../../../model/format/request.ts';
import {
  formatAge,
  formatAgeAgo,
  formatAgeLabel,
  formatClock,
} from '../../../model/format/time.ts';
import { AGENT_USAGE_OFF_TOOLTIP, usageText } from '../../../model/format/usage.ts';
import { ROLE_ICON } from '../../../model/presentation.ts';
import { isHostUnavailable } from '../../../model/select/availability.ts';
import type { Body } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { card } from '../../../ui/card.ts';
import { emptyState } from '../../../ui/empty.ts';
import { iconWord } from '../../../ui/icon-word.ts';
import { labelValue } from '../../../ui/label-value.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { separator } from '../../../ui/separator.ts';
import { tailLine } from '../../../ui/text.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { ICON_SIZE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { renderBodyRelatedSection } from '../parts/body-related.ts';
import { bodySystem } from '../parts/body-system.ts';
import { inspectorFrame } from '../parts/inspector-header.ts';
import { reportedMessage } from '../parts/reported-message.ts';
import type { InspectorProps } from '../types.ts';

type BodyMeasurements = ReturnType<typeof summarizeBodyMeasurements>;

/** Inspector view for a single planet or moon body, composed from focused section builders. */
export function renderBodyInspector(props: InspectorProps, planet: Body): NativeElement {
  const { t, snapshot, index } = props;
  const moons = index.moonsByParent.get(planet.id) ?? [];
  const parent = planet.parentId !== null ? (index.bodyById.get(planet.parentId) ?? null) : null;
  const workstation =
    planet.workstationId !== null
      ? (index.workstationById.get(planet.workstationId) ?? null)
      : null;
  const recentExchanges = snapshot.exchanges.filter(
    (ex) => ex.fromId === planet.id || ex.toId === planet.id,
  );
  const receivedTalks24h = snapshot.talks24h?.byReceiver.get(planet.address);
  const hasTalks24h = receivedTalks24h !== undefined && receivedTalks24h.totalMessages > 0;
  const usage = snapshot.usage ?? 'on';
  const measurements = summarizeBodyMeasurements(planet, usage);
  const hasRelatedWork =
    parent !== null ||
    moons.length > 0 ||
    planet.processes.length > 0 ||
    (planet.cardNumber !== null && planet.factoryId !== null) ||
    workstation !== null ||
    hasTalks24h ||
    recentExchanges.length > 0;

  const body: NativeElement[] = [
    ...(props.pictures ? [bodySystem(props, planet, parent, moons, props.pictures)] : []),
    renderStatusSection(props, planet),
    ...(props.fromTree && index.systemById.has(planet.systemId)
      ? [
          button(t, {
            id: 'insp-open-system',
            label: 'System',
            tooltip: 'Open system',
            icon: ICONS.zoom,
            size: 'sm',
            onClick: (cx) => props.handlers.onZoomSystem(planet.systemId, cx),
          }),
        ]
      : []),
    ...(props.flow ? [props.flow(planet)] : []),
    separator(t),
    renderIdentitySection(props, planet, measurements),
  ];

  const resourcesSection = renderResourcesSection(
    t,
    planet,
    measurements,
    usage,
    props.handlers.onOpenUsageSettings,
  );
  if (resourcesSection !== null) {
    body.push(...resourcesSection);
  }

  if (hasRelatedWork) {
    body.push(
      separator(t),
      renderBodyRelatedSection(props, planet, {
        parent,
        moons,
        workstation,
        recentExchanges,
        ...(hasTalks24h && receivedTalks24h !== undefined ? { receivedTalks24h } : {}),
      }),
    );
  }

  if (planet.history.length > 0) {
    body.push(separator(t), renderHistorySection(t, planet));
  }

  return inspectorFrame(
    props,
    iconWord({
      ...ROLE_ICON[planet.role],
      word: planet.label,
      color: props.t.text,
      size: ICON_SIZE.lg,
    })
      .font_family(HEADING_FONT)
      .text_size(TEXT_SIZE.title)
      .font_semibold(),
    `${formatRoleHeading(planet.role)} · ${planet.address}`,
    body,
    renderBodyActionFooter(props, planet),
  );
}

function renderStatusSection(props: InspectorProps, planet: Body): NativeElement {
  const { t, index, nowMs, handlers } = props;
  const isZoomed = props.isZoomed ?? false;
  const lastActionAgo = formatAgeAgo(planet.lastActionAtMs, nowMs);
  const lastActionLabel =
    lastActionAgo !== null
      ? `Last action (${lastActionAgo}): ${planet.lastAction ?? ''}`
      : `Last action: ${planet.lastAction ?? ''}`;

  return v_flex()
    .gap(SPACE.s8)
    .child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .child(
          statusBadge(t, planet.status, {
            lastKnown: isHostUnavailable(planet, index),
            ...(planet.sinceMs !== null
              ? { suffix: formatAgeLabel(planet.sinceMs, nowMs, planet.sinceSource) }
              : {}),
          }),
        )
        .when(!isZoomed, (el) =>
          el.child(
            button(t, {
              id: 'insp-zoom-planet',
              icon: ICONS.zoom,
              label: 'Zoom',
              tooltip: 'Zoom to this planet',
              tone: 'ghost',
              size: 'compact',
              layout: 'none',
              align: 'start',
              onClick: (cx) => handlers.onZoomPlanet(planet.id, cx),
            }),
          ),
        ),
    )
    .when(planet.status === 'blocked', (el) => el.child(renderBlockedRequestCallout(t, planet)))
    .when(
      planet.status !== 'blocked' ||
        (planet.currentTask !== null && planet.currentTask !== planet.blockedRequest),
      (el) => el.child(reportedMessage(t, planet.currentTask, 'No status message reported')),
    )
    .when(planet.title !== null, (el) =>
      el.child(labelValue(t, { label: 'Title', value: planet.title ?? '' })),
    )
    .when(planet.lastAction !== null, (el) =>
      el.child(div().text_size(TEXT_SIZE.body).text_color(t.textMuted).child(lastActionLabel)),
    );
}

function renderBlockedRequestCallout(t: UiTokens, planet: Body): NativeElement {
  const requestDir = formatRequestDirectory(planet.cwd);
  const req = formatReportedRequest(planet.blockedRequest);

  const itemZones: NativeElement[] = [
    h_flex()
      .w_full()
      .items_center()
      .justify_between()
      .gap(SPACE.s8)
      .child(
        h_flex()
          .items_center()
          .gap(SPACE.s6)
          .child(svg(ICONS.attention).size(ICON_SIZE.md).flex_none().text_color(t.blocked))
          .child(
            div()
              .text_size(TEXT_SIZE.compact)
              .font_semibold()
              .text_color(t.blocked)
              .child('NEEDS YOU'),
          ),
      )
      .when(planet.blockedKind !== null, (badgeEl) =>
        planet.blockedKind !== null
          ? badgeEl.child(requestKindBadge(t, planet.blockedKind))
          : badgeEl,
      ),
    div()
      .font_family(HEADING_FONT)
      .text_size(TEXT_SIZE.subhead)
      .text_color(req.known ? t.text : t.textMuted)
      .child(req.text),
  ];

  if (requestDir !== null) {
    itemZones.push(
      tailLine(t, requestDir, {
        id: `body-req-dir-${planet.id}`,
        tooltip: planet.cwd ?? '',
        size: TEXT_SIZE.compact,
        color: t.textDim,
      }),
    );
  }

  return card(t, {
    surface: 'tinted',
    tone: 'warning',
    accentBar: true,
    padding: 'compact',
    gap: 'sm',
    fullWidth: false,
    itemZones,
  });
}

function renderIdentitySection(
  props: InspectorProps,
  planet: Body,
  measurements: BodyMeasurements,
): NativeElement {
  const { t, index, nowMs } = props;
  const fullDir = planet.cwd !== null && planet.cwd.trim().length > 0 ? planet.cwd.trim() : null;
  const terminalAge = formatAge(planet.createdMs ?? null, nowMs);

  const stack = v_flex()
    .gap(SPACE.s6)
    .child(
      labelValue(t, {
        label: 'Software',
        value: planet.software ?? 'Unknown',
        muted: planet.software === null,
      }),
    )
    .child(
      labelValue(t, {
        label: 'Model',
        value: formatModel(planet),
        muted: planet.modelName === null,
      }),
    )
    .when(
      planet.sizeBand === 'unknown' &&
        !planet.modelSizeLabel &&
        !/\b(haiku|sonnet|opus|fable|[0-9]+b)\b/i.test(planet.modelName ?? ''),
      (el) => el.child(labelValue(t, { label: 'Size', value: 'Size not known', muted: true })),
    )
    .when(measurements.hasAccount, (el) =>
      el.child(
        labelValue(t, {
          label: 'Account',
          value: `${planet.account ?? ''}${planet.accountInferred ? ' (inferred)' : ''}`,
        }),
      ),
    );

  if (terminalAge !== null) {
    stack.child(
      labelValue(t, {
        label: 'Terminal age',
        value: terminalAge,
        tooltip: TERMINAL_AGE_TOOLTIP,
      }),
    );
  }

  return stack
    .children(
      formatBodyLocationRows(planet, index.systemById.get(planet.systemId) ?? null).map((row) =>
        labelValue(t, { label: row.label, value: row.value }),
      ),
    )
    .when(planet.ownSpaceName !== null, (el) =>
      el.child(labelValue(t, { label: 'Own space', value: planet.ownSpaceName ?? '' })),
    )
    .when(fullDir !== null, (el) =>
      el.child(
        labelValue(t, {
          label: 'Directory',
          value: fullDir ?? '',
          truncate: 'start',
          id: `insp-body-dir-${planet.id}`,
          tooltip: planet.cwd ?? '',
        }),
      ),
    );
}

function renderResourcesSection(
  t: UiTokens,
  planet: Body,
  measurements: BodyMeasurements,
  usage: 'off' | 'on',
  onOpenUsageSettings: ((cx: Context) => void) | undefined,
): NativeElement[] | null {
  const showUsageOff = usage === 'off' && !measurements.hasContext;
  if (measurements.hasAnyResource || showUsageOff || planet.rates) {
    const section = v_flex().gap(SPACE.s8).child(sectionEyebrow(t, 'Resources'));
    if (measurements.hasContext) {
      section.child(contextMeter(t, planet.contextUsed, planet.contextCapacity, false, usage));
    } else if (showUsageOff) {
      section.child(
        onPressClick(
          div()
            .id('insp-open-usage-settings')
            .w_full()
            .cursor_pointer()
            .tooltip(AGENT_USAGE_OFF_TOOLTIP)
            .hover((s) => s.bg(t.hoverBg)),
          'insp-open-usage-settings',
          (_e, cx) => onOpenUsageSettings?.(cx),
        ).child(contextMeter(t, planet.contextUsed, planet.contextCapacity, false, 'off')),
      );
    }
    return [
      separator(t),
      section
        .when(!!planet.rates && usage === 'on', (el) =>
          el.child(
            div()
              .text_color(t.text)
              .text_size(TEXT_SIZE.body)
              .whitespace_normal()
              .child(usageText(planet).tip),
          ),
        )
        .when(measurements.hasModelSize, (el) =>
          el.child(labelValue(t, { label: 'Model size', value: planet.modelSizeLabel ?? '' })),
        )
        .when(measurements.unavailableLine !== null, (el) =>
          el.child(
            emptyState(t, {
              variant: 'inline',
              tone: 'dim',
              size: 'sm',
              description: measurements.unavailableLine ?? '',
            }),
          ),
        ),
    ];
  }
  if (measurements.unavailableLine !== null) {
    return [
      emptyState(t, {
        variant: 'inline',
        tone: 'dim',
        size: 'sm',
        description: measurements.unavailableLine,
      }),
    ];
  }
  return null;
}

function renderHistorySection(t: UiTokens, planet: Body): NativeElement {
  return v_flex()
    .gap(SPACE.s8)
    .child(sectionEyebrow(t, 'History', String(planet.history.length)))
    .children(
      planet.history.map((entry) =>
        v_flex()
          .gap(SPACE.s2)
          .py(SPACE.s3)
          .child(
            h_flex()
              .justify_between()
              .text_size(TEXT_SIZE.caption)
              .child(div().text_color(t.textDim).child(entry.source))
              .child(div().text_color(t.textDim).child(formatClock(entry.atMs))),
          )
          .child(div().text_size(TEXT_SIZE.bodyLg).text_color(t.textMuted).child(entry.summary)),
      ),
    );
}

function renderBodyActionFooter(props: InspectorProps, planet: Body): NativeElement {
  const { t, handlers } = props;
  const actions = props.bodyActionsFor(planet);

  return h_flex()
    .w_full()
    .gap(SPACE.s6)
    .child(
      button(t, {
        variant: 'action',
        id: 'act-terminal',
        icon: ICONS.terminal,
        label: 'Terminal',
        danger: planet.status === 'blocked',
        disabled: !actions.terminal.available,
        tooltip: actionTooltip(actions.terminal),
        onClick: (cx) => handlers.onOpenTerminal(planet, cx),
      }),
    )
    .child(
      button(t, {
        variant: 'action',
        id: 'act-focus',
        icon: ICONS.focus,
        label: 'Focus',
        disabled: !actions.focus.available,
        tooltip: actionTooltip(actions.focus),
        onClick: (cx) => handlers.onFocusAgent(planet, cx),
      }),
    )
    .child(
      button(t, {
        variant: 'action',
        id: 'act-pin',
        icon: ICONS.pin,
        label: actions.pin.label,
        active: actions.pin.active,
        disabled: !actions.pin.availability.available,
        tooltip: actionTooltip(actions.pin.availability),
        onClick: (cx) => handlers.onTogglePinAgent(planet, cx),
      }),
    );
}
