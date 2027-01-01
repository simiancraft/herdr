import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { actionTooltip } from '../../../model/actions.ts';
import { ICONS } from '../../../model/assets.ts';
import type { IssueDetail } from '../../../model/factory/issue.ts';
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
import { button } from '../../../ui/button.ts';
import { card as cardPrimitive } from '../../../ui/card.ts';
import { emptyState } from '../../../ui/empty.ts';
import { iconWord } from '../../../ui/icon-word.ts';
import { labelValue } from '../../../ui/label-value.ts';
import { listItem } from '../../../ui/list-item.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { separator } from '../../../ui/separator.ts';
import { tailLine } from '../../../ui/text.ts';
import { SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import { inspectorFrame } from '../parts/inspector-header.ts';
import { openWord } from '../parts/open-word.ts';
import type { InspectorProps } from '../types.ts';
import { renderIssueReading } from './issue-reading.ts';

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
  const reading = props.issue;
  const issue =
    reading &&
    reading.factoryId === factory.id &&
    reading.cardId === card.id &&
    reading.number === card.number &&
    reading.repository === card.repository
      ? reading
      : null;
  if (
    card.discrepancy !== null &&
    (issue?.kind !== 'ready' || issue.detail.state.toLowerCase() === card.trackerState)
  ) {
    pushSection(renderCardDiscrepancyBanner(props, card.discrepancy));
  }

  pushSection(
    renderCardStatusSection(
      props,
      card,
      station,
      issue?.kind === 'ready' ? issue.detail : undefined,
    ),
  );
  if (issue) pushSection(renderIssueReading(props, issue));
  appendCardRelationsSections(props, factory, factoryIndex, card, parentCard, body, pushSection);
  appendCardBlockersSection(props, factory, factoryIndex, card, body, pushSection);

  if (card.latestEvidence) {
    pushSection(separator(props.t));
    pushSection(
      v_flex()
        .gap(SPACE.s5)
        .child(sectionEyebrow(props.t, 'Latest Evidence'))
        .child(
          div()
            .font_family(HEADING_FONT)
            .text_size(TEXT_SIZE.lead)
            .text_color(props.t.textMuted)
            .child(card.latestEvidence),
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
  return button(t, {
    id: 'issue-back-lane',
    icon: ICONS.back,
    label: 'Back',
    tooltip: `Back to ${fromStation.label} station`,
    tone: 'subtle',
    size: 'banner',
    layout: 'none',
    align: 'start',
    onClick: (cx) => handlers.onBackToStation(factory.id, fromStation.id, card.id, cx),
  });
}

function renderCardDiscrepancyBanner(props: InspectorProps, discrepancy: string): NativeElement {
  const { t } = props;
  return cardPrimitive(t, {
    surface: 'tinted',
    tone: 'violet',
    accentBar: true,
    padding: 'compact',
    gap: 'xs',
    fullWidth: false,
    itemZones: [
      div()
        .text_size(TEXT_SIZE.caption)
        .font_semibold()
        .text_color(t.discrepancy)
        .child('BOARD DISCREPANCY'),
      div().text_size(TEXT_SIZE.bodyLg).text_color(t.text).child(discrepancy),
    ],
  });
}

function renderCardStatusSection(
  props: InspectorProps,
  card: Card,
  station: Station | null,
  detail?: IssueDetail,
): NativeElement {
  const { t, nowMs } = props;
  const meta = ISSUE_KIND_PRESENTATION[card.kind];
  const stationLabel = station ? `${station.code} · ${station.label}` : 'Unclassified';
  const kindValue =
    card.kindSource !== null ? `${meta.label} (${KIND_SOURCE_LABEL[card.kindSource]})` : meta.label;
  const placedAgo = formatAgeAgo(card.placedAtMs, nowMs);
  const execFields = summarizeCardExecutionFields(card);
  const prField = formatCardPullRequest(card);

  return v_flex()
    .gap(SPACE.s7)
    .child(
      div()
        .font_family(HEADING_FONT)
        .text_size(TEXT_SIZE.titleXs)
        .font_semibold()
        .text_color(t.text)
        .child(detail?.title ?? card.title),
    )
    .child(labelValue(t, { label: 'Station', value: stationLabel, muted: card.stationId === null }))
    .child(
      labelValue(t, {
        label: 'Tracker state',
        value: detail?.state ?? TRACKER_STATE_LABEL[card.trackerState],
      }),
    )
    .child(
      labelValue(t, {
        label: 'Kind',
        valueZone: iconWord({
          icon: meta.icon,
          word: kindValue,
          color: card.kind === 'unknown' ? t.textDim : t.textMuted,
        }),
      }),
    )
    .child(
      labelValue(t, { label: 'Placed', value: placedAgo ?? 'Unknown', muted: placedAgo === null }),
    )
    .child(
      labelValue(t, {
        label: 'Pull request',
        ...(detail?.pulls.length
          ? { valueZone: pullRequestList(t, detail.pulls) }
          : { value: prField.text, muted: prField.muted }),
      }),
    )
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
    .when(!detail && execFields.unavailableLine !== null, (el) =>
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

/**
 * Only a pull request with a failed check is red. A required action is named beside it in the color
 * of text; the other pull requests keep the color of a value.
 */
function pullRequestList(t: UiTokens, pulls: IssueDetail['pulls']): NativeElement {
  return h_flex()
    .min_w(SPACE.s0)
    .flex_wrap()
    .justify_end()
    .gap_x(SPACE.s6)
    .children(
      pulls.flatMap(({ number, failures, actions }, i) => {
        const end = i < pulls.length - 1 ? ',' : '';
        const part = (text: string, color: Color) =>
          div().flex_none().text_color(color).child(text);
        const needs = actions === 1 ? '1 needs action' : `${actions} need action`;
        if (!(failures || actions)) return [part(`#${number}${end}`, t.textMuted)];
        if (!failures) return [part(`#${number} · ${needs}${end}`, t.text)];
        const failed = `#${number} · ${failures} failed`;
        return actions
          ? [part(failed, t.error), part(`· ${needs}${end}`, t.text)]
          : [part(`${failed}${end}`, t.error)];
      }),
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
      listItem(t, {
        id: 'issue-parent-btn',
        kind: 'row',
        fullWidth: false,
        tone: 'gold',
        accentBar: true,
        onClick: (cx) =>
          handlers.onSelectIssue(factory.id, parentCard.id, null, cx, parentScrollIndex),
        titleZone: div()
          .text_size(TEXT_SIZE.bodyLg)
          .text_color(t.familyHighlight)
          .truncate()
          .child(`Parent ${parentRefLabel} · ${parentCard.title}`),
        metaZone: openWord(ICONS.card, t.textMuted),
      }),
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
      emptyState(t, {
        variant: 'inline',
        tone: 'dim',
        size: 'body',
        marginTop: SPACE.s5,
        title: 'Blocker references unavailable for this account.',
      }),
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
    return listItem(t, {
      id: `issue-blocker-${idx}`,
      kind: 'inset',
      tone: 'link',
      surface: 'card',
      accentBar: true,
      fullWidth: false,
      marginTop: SPACE.s5,
      tooltip: fullLabel,
      onClick: (cx) => handlers.onSelectIssue(factory.id, entry.card.id, null, cx, rowScrollIndex),
      titleZone: div()
        .min_w(SPACE.s0)
        .text_size(TEXT_SIZE.bodyLg)
        .text_color(t.link)
        .truncate()
        .child(fullLabel),
      metaZone: h_flex()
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
    });
  }

  return listItem(t, {
    kind: 'tight',
    surface: 'card',
    fullWidth: false,
    marginTop: SPACE.s5,
    titleZone: div()
      .min_w(SPACE.s0)
      .text_size(TEXT_SIZE.bodyLg)
      .text_color(t.textMuted)
      .truncate()
      .child(entry.label),
    metaZone: div()
      .flex_none()
      .text_size(TEXT_SIZE.caption)
      .text_color(t.textDim)
      .child('Not on board'),
  });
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
      button(t, {
        variant: 'action',
        id: 'iss-show-family',
        icon: ICONS.tree,
        label: 'Family',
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
      button(t, {
        variant: 'action',
        id: 'iss-locate-agent',
        icon: ICONS.planet,
        label: 'Agent',
        disabled: card.bodyId === null,
        tooltip: card.bodyId === null ? CARD_AGENT_UNAVAILABLE_TOOLTIP : 'Locate agent planet',
        onClick: (cx) => {
          if (card.bodyId) handlers.onZoomPlanet(card.bodyId, cx);
        },
      }),
    )
    .child(
      button(t, {
        variant: 'action',
        id: 'iss-open-gh',
        icon: ICONS.brandGithub,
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
