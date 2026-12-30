import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { actionTooltip } from '../../model/actions.ts';
import { ICONS } from '../../model/assets.ts';
import {
  cardIdentityKey,
  cardParentKey,
  formatCardRefLabel,
  resolveCardBlockers,
} from '../../model/family.ts';
import {
  CARD_AGENT_UNAVAILABLE_TOOLTIP,
  formatCardHeaderTitle,
  formatCardNumber,
  formatCardPullRequest,
  formatCardRepository,
  summarizeCardExecutionFields,
} from '../../model/format/card.ts';
import { formatAgeAgo } from '../../model/format/time.ts';
import {
  ISSUE_KIND_PRESENTATION,
  KIND_SOURCE_LABEL,
  TRACKER_STATE_LABEL,
} from '../../model/presentation.ts';
import type { FactoryIndex } from '../../model/select/snapshot-index.ts';
import type { Card, Factory, Station } from '../../model/types.ts';
import { actionButton } from '../../ui/action-button.ts';
import { sectionEyebrow } from '../../ui/eyebrow.ts';
import { kvRow } from '../../ui/key-value-row.ts';
import { kvTailRow } from '../../ui/key-value-tail-row.ts';
import { separator } from '../../ui/separator.ts';
import { tailLine } from '../../ui/tail-line.ts';
import type { InspectorProps } from './layout.ts';
import { inspectorFrame } from './layout.ts';

export function renderCardInspector(
  props: InspectorProps,
  factory: Factory,
  factoryIndex: FactoryIndex,
  card: Card,
  fromStation: Station | null,
): NativeElement {
  const { t, nowMs, handlers } = props;

  const meta = ISSUE_KIND_PRESENTATION[card.kind];
  const station =
    card.stationId !== null ? (factoryIndex.stationById.get(card.stationId) ?? null) : null;
  const parentKey = cardParentKey(card);
  const parentCard = parentKey !== null ? (factoryIndex.cardByKey.get(parentKey) ?? null) : null;
  const familyTargetKey = card.isParent ? cardIdentityKey(card) : parentKey;
  const stationLabel = station ? `${station.code} · ${station.label}` : 'Unclassified';
  const kindValue =
    card.kindSource !== null
      ? `${meta.glyph} ${meta.label} (${KIND_SOURCE_LABEL[card.kindSource]})`
      : `${meta.glyph} ${meta.label}`;
  const placedAgo = formatAgeAgo(card.placedAtMs, nowMs);

  const body: NativeElement[] = [];
  const pushSection = (el: NativeElement): void => {
    body.push(body.length > 0 ? el.mt(14) : el);
  };

  if (fromStation !== null) {
    pushSection(
      h_flex()
        .id('issue-back-lane')
        .px(8)
        .py(6)
        .gap(6)
        .items_center()
        .bg(t.cardBg)
        .text_size(12)
        .text_color(t.textMuted)
        .cursor_pointer()
        .hover((s) => s.bg(t.hoverBg).text_color(t.text))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          handlers.onBackToStation(factory.id, fromStation.id, card.id, cx);
        })
        .child(svg(ICONS.back).size(15).flex_none().text_color(t.textMuted))
        .child(`Back to ${fromStation.label} station`),
    );
  }

  if (card.discrepancy !== null) {
    pushSection(
      v_flex()
        .p(10)
        .gap(4)
        .bg(t.discrepancyFill)
        .border_l(2)
        .border_color(t.discrepancy)
        .child(
          div()
            .text_size(11)
            .font_semibold()
            .text_color(t.discrepancy)
            .child('◆ BOARD DISCREPANCY'),
        )
        .child(div().text_size(12.5).text_color(t.text).child(card.discrepancy)),
    );
  }

  const execFields = summarizeCardExecutionFields(card);
  const prField = formatCardPullRequest(card);

  pushSection(
    v_flex()
      .gap(7)
      .child(div().text_size(15).font_semibold().text_color(t.text).child(card.title))
      .child(kvRow(t, 'Station', stationLabel, card.stationId === null))
      .child(kvRow(t, 'Tracker state', TRACKER_STATE_LABEL[card.trackerState]))
      .child(kvRow(t, 'Kind', kindValue, card.kind === 'unknown'))
      .child(kvRow(t, 'Placed', placedAgo ?? 'Unknown', placedAgo === null))
      .child(kvRow(t, 'Pull request', prField.text, prField.muted))
      .when(execFields.seat !== null, (el) => el.child(kvRow(t, 'Seat', execFields.seat ?? '')))
      .when(execFields.worktree !== null, (el) =>
        el.child(
          kvTailRow(t, 'Worktree', execFields.worktree ?? '', {
            id: `insp-card-worktree-${card.id}`,
            tooltip: execFields.worktree ?? '',
          }),
        ),
      )
      .when(execFields.unavailableLine !== null, (el) =>
        el.child(
          div()
            .text_size(11.5)
            .text_color(t.textDim)
            .child(execFields.unavailableLine ?? ''),
        ),
      ),
  );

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
        .px(8)
        .py(8)
        .justify_between()
        .items_center()
        .bg(t.cardBg)
        .border_l(2)
        .border_color(t.familyHighlight)
        .cursor_pointer()
        .hover((s) => s.bg(t.hoverBg))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          handlers.onSelectIssue(factory.id, parentCard.id, null, cx, parentScrollIndex);
        })
        .child(
          div()
            .text_size(12.5)
            .text_color(t.familyHighlight)
            .truncate()
            .child(`Parent ${parentRefLabel} · ${parentCard.title}`),
        )
        .child(div().flex_none().text_size(12).text_color(t.textMuted).child('Open')),
    );
  }

  if (card.childKeys.length > 0) {
    pushSection(separator(t));
    pushSection(
      v_flex()
        .gap(5)
        .child(sectionEyebrow(t, 'Child Cards', `${card.childKeys.length} linked`))
        .child(
          div()
            .text_size(12.5)
            .text_color(t.textMuted)
            .child(
              card.childKeys
                .map((k) => formatCardRefLabel(k, card.repository, factoryIndex.ambiguousNumbers))
                .join(', '),
            ),
        ),
    );
  }

  const blockers = resolveCardBlockers(card, factoryIndex.cardByKey, factoryIndex.ambiguousNumbers);
  if (blockers !== null) {
    pushSection(separator(t));
    pushSection(sectionEyebrow(t, 'Blocked by', blockers.countLabel));
    if (blockers.entries.length > 0) {
      for (let idx = 0; idx < blockers.entries.length; idx += 1) {
        const entry = blockers.entries[idx];
        if (!entry) continue;
        const rowScrollIndex = body.length;
        if (entry.kind === 'card') {
          const fullLabel = `${entry.label} · ${entry.card.title}`;
          body.push(
            h_flex()
              .id(`issue-blocker-${idx}`)
              .mt(5)
              .px(8)
              .py(7)
              .justify_between()
              .items_center()
              .gap(8)
              .bg(t.cardBg)
              .border_l(2)
              .border_color(t.link)
              .cursor_pointer()
              .hover((s) => s.bg(t.hoverBg))
              .tooltip(fullLabel)
              .on_click((_e, cx) => {
                cx.stop_propagation();
                handlers.onSelectIssue(factory.id, entry.card.id, null, cx, rowScrollIndex);
              })
              .child(div().min_w(0).text_size(12.5).text_color(t.link).truncate().child(fullLabel))
              .child(
                h_flex()
                  .flex_none()
                  .items_center()
                  .gap(6)
                  .when(entry.stateLabel !== null, (s) =>
                    s.child(
                      div()
                        .text_size(11)
                        .text_color(t.textDim)
                        .child(entry.stateLabel ?? ''),
                    ),
                  )
                  .child(div().text_size(12).text_color(t.textMuted).child('Inspect')),
              ),
          );
        } else {
          body.push(
            h_flex()
              .mt(5)
              .px(8)
              .py(6)
              .justify_between()
              .items_center()
              .gap(8)
              .bg(t.cardBg)
              .child(
                div()
                  .min_w(0)
                  .text_size(12.5)
                  .text_color(t.textMuted)
                  .truncate()
                  .child(entry.label),
              )
              .child(div().flex_none().text_size(11).text_color(t.textDim).child('Not on board')),
          );
        }
      }
    } else {
      body.push(
        div()
          .mt(5)
          .text_size(12)
          .text_color(t.textDim)
          .child('Blocker references unavailable for this account.'),
      );
    }
  }

  if (card.latestEvidence) {
    pushSection(separator(t));
    pushSection(
      v_flex()
        .gap(5)
        .child(sectionEyebrow(t, 'Latest Evidence'))
        .child(div().text_size(13).text_color(t.textMuted).child(card.latestEvidence)),
    );
  }

  const ghAction = props.externalUrlActionFor(card.url);

  const footer = h_flex()
    .w_full()
    .gap(6)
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

  const repoText = formatCardRepository(card);
  const stationSubtitle = station?.label ?? 'Unclassified';
  const subtitle = h_flex()
    .w_full()
    .min_w(0)
    .items_center()
    .gap(4)
    .text_size(12)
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
        .min_w(0)
        .max_w(160)
        .truncate()
        .child(stationSubtitle),
    );

  return inspectorFrame(
    props,
    formatCardHeaderTitle(card.number, card.itemType),
    subtitle,
    body,
    footer,
    { bodyGap: 0 },
  );
}
