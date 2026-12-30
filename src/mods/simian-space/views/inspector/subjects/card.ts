import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { actionTooltip } from '../../../model/actions.ts';
import { ICONS } from '../../../model/assets.ts';
import {
  cardIdentityKey,
  cardParentKey,
  formatCardRefLabel,
  resolveCardBlockers,
} from '../../../model/family.ts';
import {
  CARD_AGENT_UNAVAILABLE_TOOLTIP,
  formatCardHeaderTitle,
  formatCardNumber,
  formatCardPullRequest,
  formatCardRepository,
  summarizeCardExecutionFields,
} from '../../../model/format/card.ts';
import { formatAgeAgo } from '../../../model/format/time.ts';
import {
  ISSUE_KIND_PRESENTATION,
  KIND_SOURCE_LABEL,
  TRACKER_STATE_LABEL,
} from '../../../model/presentation.ts';
import type { FactoryIndex } from '../../../model/select/snapshot-index.ts';
import type { Card, Factory, Station } from '../../../model/types.ts';
import { actionButton } from '../../../ui/action-button.ts';
import { emptyState } from '../../../ui/empty.ts';
import { sectionEyebrow } from '../../../ui/eyebrow.ts';
import { labelValue } from '../../../ui/label-value.ts';
import { separator } from '../../../ui/separator.ts';
import { tailLine } from '../../../ui/tail-line.ts';
import { ICON_SIZE, RULE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { InspectorProps } from '../layout.ts';
import { inspectorFrame } from '../layout.ts';

const SUBTITLE_STATION_MAX_W = 160;

export function renderCardInspector(
  props: InspectorProps,
  factory: Factory,
  factoryIndex: FactoryIndex,
  card: Card,
  fromStation: Station | null,
): NativeElement {
  const station =
    card.stationId !== null ? (factoryIndex.stationById.get(card.stationId) ?? null) : null;
  const parentKey = cardParentKey(card);
  const parentCard = parentKey !== null ? (factoryIndex.cardByKey.get(parentKey) ?? null) : null;
  const familyTargetKey = card.isParent ? cardIdentityKey(card) : parentKey;

  const body: NativeElement[] = [];
  const pushSection = (el: NativeElement): void => {
    body.push(body.length > 0 ? el.mt(SPACE.s14) : el);
  };

  if (fromStation !== null) {
    pushSection(renderCardBackButton(props, factory, card, fromStation));
  }
  if (card.discrepancy !== null) {
    pushSection(renderCardDiscrepancyBanner(props, card.discrepancy));
  }

  pushSection(renderCardStatusSection(props, card, station));
  appendCardRelationsSections(props, factory, factoryIndex, card, parentCard, body, pushSection);
  appendCardBlockersSection(props, factory, factoryIndex, card, body, pushSection);

  if (card.latestEvidence) {
    pushSection(separator(props.t));
    pushSection(
      v_flex()
        .gap(SPACE.s5)
        .child(sectionEyebrow(props.t, 'Latest Evidence'))
        .child(
          div().text_size(TEXT_SIZE.lead).text_color(props.t.textMuted).child(card.latestEvidence),
        ),
    );
  }

  return inspectorFrame(
    props,
    formatCardHeaderTitle(card.number, card.itemType),
    renderCardSubtitle(props, card, station),
    body,
    renderCardActions(props, factoryIndex, card, familyTargetKey),
    { bodyGap: SPACE.s0 },
  );
}

function renderCardBackButton(
  props: InspectorProps,
  factory: Factory,
  card: Card,
  fromStation: Station,
): NativeElement {
  const { t, handlers } = props;
  return h_flex()
    .id('issue-back-lane')
    .px(SPACE.s8)
    .py(SPACE.s6)
    .gap(SPACE.s6)
    .items_center()
    .bg(t.cardBg)
    .text_size(TEXT_SIZE.body)
    .text_color(t.textMuted)
    .cursor_pointer()
    .hover((s) => s.bg(t.hoverBg).text_color(t.text))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      handlers.onBackToStation(factory.id, fromStation.id, card.id, cx);
    })
    .child(svg(ICONS.back).size(ICON_SIZE.md).flex_none().text_color(t.textMuted))
    .child(`Back to ${fromStation.label} station`);
}

function renderCardDiscrepancyBanner(props: InspectorProps, discrepancy: string): NativeElement {
  const { t } = props;
  return v_flex()
    .p(SPACE.s10)
    .gap(SPACE.s4)
    .bg(t.discrepancyFill)
    .border_l(RULE.accent)
    .border_color(t.discrepancy)
    .child(
      div()
        .text_size(TEXT_SIZE.caption)
        .font_semibold()
        .text_color(t.discrepancy)
        .child('◆ BOARD DISCREPANCY'),
    )
    .child(div().text_size(TEXT_SIZE.bodyLg).text_color(t.text).child(discrepancy));
}

function renderCardStatusSection(
  props: InspectorProps,
  card: Card,
  station: Station | null,
): NativeElement {
  const { t, nowMs } = props;
  const meta = ISSUE_KIND_PRESENTATION[card.kind];
  const stationLabel = station ? `${station.code} · ${station.label}` : 'Unclassified';
  const kindValue =
    card.kindSource !== null
      ? `${meta.glyph} ${meta.label} (${KIND_SOURCE_LABEL[card.kindSource]})`
      : `${meta.glyph} ${meta.label}`;
  const placedAgo = formatAgeAgo(card.placedAtMs, nowMs);
  const execFields = summarizeCardExecutionFields(card);
  const prField = formatCardPullRequest(card);

  return v_flex()
    .gap(SPACE.s7)
    .child(div().text_size(TEXT_SIZE.titleXs).font_semibold().text_color(t.text).child(card.title))
    .child(labelValue(t, { label: 'Station', value: stationLabel, muted: card.stationId === null }))
    .child(labelValue(t, { label: 'Tracker state', value: TRACKER_STATE_LABEL[card.trackerState] }))
    .child(labelValue(t, { label: 'Kind', value: kindValue, muted: card.kind === 'unknown' }))
    .child(
      labelValue(t, { label: 'Placed', value: placedAgo ?? 'Unknown', muted: placedAgo === null }),
    )
    .child(labelValue(t, { label: 'Pull request', value: prField.text, muted: prField.muted }))
    .when(execFields.seat !== null, (el) =>
      el.child(labelValue(t, { label: 'Seat', value: execFields.seat ?? '' })),
    )
    .when(execFields.worktree !== null, (el) =>
      el.child(
        labelValue(t, {
          label: 'Worktree',
          value: execFields.worktree ?? '',
          truncate: 'start',
          id: `insp-card-worktree-${card.id}`,
          tooltip: execFields.worktree ?? '',
        }),
      ),
    )
    .when(execFields.unavailableLine !== null, (el) =>
      el.child(
        emptyState(t, {
          variant: 'inline',
          tone: 'dim',
          size: 'sm',
          description: execFields.unavailableLine ?? '',
        }),
      ),
    );
}

function appendCardRelationsSections(
  props: InspectorProps,
  factory: Factory,
  factoryIndex: FactoryIndex,
  card: Card,
  parentCard: Card | null,
  body: NativeElement[],
  pushSection: (el: NativeElement) => void,
): void {
  const { t, handlers } = props;

  if (parentCard) {
    const parentRefLabel =
      parentCard.number !== null
        ? formatCardRefLabel(
            parentCard.repository !== null
              ? `${parentCard.repository}#${parentCard.number}`
              : `#${parentCard.number}`,
            card.repository,
            factoryIndex.ambiguousNumbers,
          )
        : formatCardNumber(parentCard.number, parentCard.itemType);
    pushSection(separator(t));
    const parentScrollIndex = body.length;
    pushSection(
      h_flex()
        .id('issue-parent-btn')
        .px(SPACE.s8)
        .py(SPACE.s8)
        .justify_between()
        .items_center()
        .bg(t.cardBg)
        .border_l(RULE.accent)
        .border_color(t.familyHighlight)
        .cursor_pointer()
        .hover((s) => s.bg(t.hoverBg))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          handlers.onSelectIssue(factory.id, parentCard.id, null, cx, parentScrollIndex);
        })
        .child(
          div()
            .text_size(TEXT_SIZE.bodyLg)
            .text_color(t.familyHighlight)
            .truncate()
            .child(`Parent ${parentRefLabel} · ${parentCard.title}`),
        )
        .child(div().flex_none().text_size(TEXT_SIZE.body).text_color(t.textMuted).child('Open')),
    );
  }

  if (card.childKeys.length > 0) {
    pushSection(separator(t));
    pushSection(
      v_flex()
        .gap(SPACE.s5)
        .child(sectionEyebrow(t, 'Child Cards', `${card.childKeys.length} linked`))
        .child(
          div()
            .text_size(TEXT_SIZE.bodyLg)
            .text_color(t.textMuted)
            .child(
              card.childKeys
                .map((k) => formatCardRefLabel(k, card.repository, factoryIndex.ambiguousNumbers))
                .join(', '),
            ),
        ),
    );
  }
}

function appendCardBlockersSection(
  props: InspectorProps,
  factory: Factory,
  factoryIndex: FactoryIndex,
  card: Card,
  body: NativeElement[],
  pushSection: (el: NativeElement) => void,
): void {
  const { t } = props;
  const blockers = resolveCardBlockers(card, factoryIndex.cardByKey, factoryIndex.ambiguousNumbers);
  if (blockers === null) return;

  pushSection(separator(t));
  pushSection(sectionEyebrow(t, 'Blocked by', blockers.countLabel));

  if (blockers.entries.length === 0) {
    body.push(
      div()
        .mt(SPACE.s5)
        .text_size(TEXT_SIZE.body)
        .text_color(t.textDim)
        .child('Blocker references unavailable for this account.'),
    );
    return;
  }

  for (let idx = 0; idx < blockers.entries.length; idx += 1) {
    const entry = blockers.entries[idx];
    if (!entry) continue;
    body.push(renderCardBlockerRow(props, factory, entry, idx, body.length));
  }
}

function renderCardBlockerRow(
  props: InspectorProps,
  factory: Factory,
  entry: NonNullable<ReturnType<typeof resolveCardBlockers>>['entries'][number],
  idx: number,
  rowScrollIndex: number,
): NativeElement {
  const { t, handlers } = props;
  if (entry.kind === 'card') {
    const fullLabel = `${entry.label} · ${entry.card.title}`;
    return h_flex()
      .id(`issue-blocker-${idx}`)
      .mt(SPACE.s5)
      .px(SPACE.s8)
      .py(SPACE.s7)
      .justify_between()
      .items_center()
      .gap(SPACE.s8)
      .bg(t.cardBg)
      .border_l(RULE.accent)
      .border_color(t.link)
      .cursor_pointer()
      .hover((s) => s.bg(t.hoverBg))
      .tooltip(fullLabel)
      .on_click((_e, cx) => {
        cx.stop_propagation();
        handlers.onSelectIssue(factory.id, entry.card.id, null, cx, rowScrollIndex);
      })
      .child(
        div()
          .min_w(SPACE.s0)
          .text_size(TEXT_SIZE.bodyLg)
          .text_color(t.link)
          .truncate()
          .child(fullLabel),
      )
      .child(
        h_flex()
          .flex_none()
          .items_center()
          .gap(SPACE.s6)
          .when(entry.stateLabel !== null, (s) =>
            s.child(
              div()
                .text_size(TEXT_SIZE.caption)
                .text_color(t.textDim)
                .child(entry.stateLabel ?? ''),
            ),
          )
          .child(div().text_size(TEXT_SIZE.body).text_color(t.textMuted).child('Inspect')),
      );
  }

  return h_flex()
    .mt(SPACE.s5)
    .px(SPACE.s8)
    .py(SPACE.s6)
    .justify_between()
    .items_center()
    .gap(SPACE.s8)
    .bg(t.cardBg)
    .child(
      div()
        .min_w(SPACE.s0)
        .text_size(TEXT_SIZE.bodyLg)
        .text_color(t.textMuted)
        .truncate()
        .child(entry.label),
    )
    .child(
      div().flex_none().text_size(TEXT_SIZE.caption).text_color(t.textDim).child('Not on board'),
    );
}

function renderCardActions(
  props: InspectorProps,
  factoryIndex: FactoryIndex,
  card: Card,
  familyTargetKey: string | null,
): NativeElement {
  const { t, handlers } = props;
  const ghAction = props.externalUrlActionFor(card.url);

  return h_flex()
    .w_full()
    .gap(SPACE.s6)
    .child(
      actionButton(t, {
        id: 'iss-show-family',
        label: 'Show family',
        active: familyTargetKey !== null && props.familyKey === familyTargetKey,
        disabled: familyTargetKey === null,
        tooltip:
          familyTargetKey === null
            ? 'Card has no parent or child family on this board'
            : `Highlight parent ${formatCardRefLabel(familyTargetKey, card.repository, factoryIndex.ambiguousNumbers)} and its children across stations`,
        onClick: (cx) => {
          if (familyTargetKey !== null) handlers.onShowFamily(familyTargetKey, cx);
        },
      }),
    )
    .child(
      actionButton(t, {
        id: 'iss-locate-agent',
        label: 'Locate agent',
        disabled: card.bodyId === null,
        tooltip: card.bodyId === null ? CARD_AGENT_UNAVAILABLE_TOOLTIP : 'Visit agent planet',
        onClick: (cx) => {
          if (card.bodyId) handlers.onZoomPlanet(card.bodyId, cx);
        },
      }),
    )
    .child(
      actionButton(t, {
        id: 'iss-open-gh',
        label: 'GitHub',
        disabled: !ghAction.available,
        tooltip: actionTooltip(ghAction),
        onClick: (cx) => {
          if (card.url) handlers.onOpenExternalUrl(card.url, cx);
        },
      }),
    );
}

function renderCardSubtitle(
  props: InspectorProps,
  card: Card,
  station: Station | null,
): NativeElement {
  const { t } = props;
  const repoText = formatCardRepository(card);
  const stationSubtitle = station?.label ?? 'Unclassified';

  return h_flex()
    .w_full()
    .min_w(SPACE.s0)
    .items_center()
    .gap(SPACE.s4)
    .text_size(TEXT_SIZE.body)
    .text_color(t.textDim)
    .child(
      tailLine(t, repoText, {
        id: `insp-card-repo-${card.id}`,
        ...(card.repository !== null ? { tooltip: repoText } : {}),
        color: t.textDim,
      }).flex_shrink(1),
    )
    .child(div().flex_none().child('·'))
    .child(
      div()
        .id(`insp-card-station-sub-${card.id}`)
        .flex_shrink(0)
        .min_w(SPACE.s0)
        .max_w(SUBTITLE_STATION_MAX_W)
        .truncate()
        .child(stationSubtitle),
    );
}
