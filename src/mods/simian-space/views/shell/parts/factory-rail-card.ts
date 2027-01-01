/** Contextual Factory left-rail card: board selector list, live board metrics, and card glyph key. */

import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { kindMark } from '../../../marks/kind-mark.ts';
import { ICONS } from '../../../model/assets.ts';
import type { ResolvedFactoryLook } from '../../../model/factory/looks.ts';
import { formatCountNoun, formatUnavailableLine } from '../../../model/format/grammar.ts';
import { formatAgeAgo, formatFactoryRefreshAge } from '../../../model/format/time.ts';
import {
  FACTORY_KIND_ORDER,
  ISSUE_KIND_PRESENTATION,
  LINE_STATE_PRESENTATION,
} from '../../../model/presentation.ts';
import type { Factory } from '../../../model/types.ts';
import { iconWord } from '../../../ui/icon-word.ts';
import { labelValue } from '../../../ui/label-value.ts';
import { listItem } from '../../../ui/list-item.ts';
import { panel } from '../../../ui/panel.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { separator } from '../../../ui/separator.ts';
import { tailLine } from '../../../ui/text.ts';
import { ICON_SIZE, RULE, SPACE, TEXT_SIZE, toneColor, type UiTokens } from '../../../ui/tokens.ts';
import type { ShellHandlers } from '../types.ts';

/** Renders the Factory scope rail card combining board switcher, metrics, and glyph key. */
export function renderFactoryRailCard(
  t: UiTokens,
  factories: Factory[],
  active: Factory,
  nowMs: number,
  focusedId: string | null,
  handlers: ShellHandlers,
  hasOverview: boolean,
  look?: ResolvedFactoryLook,
): NativeElement {
  return panel(t, {
    surface: 'panel',
    padding: 'md',
    gap: 'md',
    headerZone: sectionEyebrow(
      t,
      'Factory Scope',
      formatCountNoun(factories.length, 'board', 'boards'),
    ),
    contentZone: renderCurrentBoard(t, active, focusedId, handlers, hasOverview, look),
    itemZones: [
      separator(t),
      renderFactoryMetricsList(t, active, nowMs, focusedId, handlers),
      separator(t),
    ],
    footerZone: renderFactoryGlyphKey(t),
  });
}

function renderCurrentBoard(
  t: UiTokens,
  f: Factory,
  focusedId: string | null,
  handlers: ShellHandlers,
  hasOverview: boolean,
  look?: ResolvedFactoryLook,
): NativeElement {
  return v_flex()
    .gap(SPACE.s4)
    .child(
      listItem(t, {
        id: `rail-fac-${f.id}`,
        kind: 'compact-stacked',
        surface: 'plain',
        accentBar: 'reserve',
        fullWidth: false,
        selected: true,
        focused: focusedId === `rail-fac-${f.id}`,
        ariaRole: 'button',
        tooltip: hasOverview
          ? `All factories · ${f.name} · ${f.sourceLabel}`
          : `${f.name} · ${f.sourceLabel}`,
        titleZone: div()
          .text_size(TEXT_SIZE.bodyLg)
          .font_semibold()
          .text_color(look ? t.text : t.cyan)
          .truncate()
          .when(look !== undefined, (el) =>
            el
              .border_b(RULE.accent)
              .border_color((look?.hex ?? t.cyan) as Color)
              .pb(SPACE.s1),
          )
          .child(f.name),
        subtitleZone: tailLine(t, f.repository, {
          id: `rail-fac-repo-${f.id}`,
          tooltip: f.repository,
          size: TEXT_SIZE.compact,
          color: t.textDim,
        }),
        onClick: (cx) =>
          hasOverview ? handlers.onSelectTab('factories', cx) : handlers.onSelectFactory(f.id, cx),
      }),
    );
}
/** Renders key-value telemetry and the interactive Decisions shortcut for the active Factory board. */
function renderFactoryMetricsList(
  t: UiTokens,
  active: Factory,
  nowMs: number,
  focusedId: string | null,
  handlers: ShellHandlers,
): NativeElement {
  const hasLineState = active.lineState !== 'unknown';
  const hasWorkforce = active.workforceOccupied !== null && active.workforceCapacity !== null;
  const railAbsent: string[] = [];
  if (!hasLineState) railAbsent.push('line state');
  if (!hasWorkforce) railAbsent.push('workforce');
  const railUnavailable = formatUnavailableLine(railAbsent);

  return v_flex()
    .gap(SPACE.s5)
    .text_size(TEXT_SIZE.body)
    .when(hasLineState, (el) =>
      el.child(
        labelValue(t, {
          density: 'plain',
          label: 'Line state',
          value: LINE_STATE_PRESENTATION[active.lineState].label,
          semibold: true,
          accent: toneColor(t, LINE_STATE_PRESENTATION[active.lineState].tone),
        }),
      ),
    )
    .when(hasWorkforce, (el) =>
      el.child(
        labelValue(t, {
          density: 'plain',
          label: 'Workforce',
          value: `${active.workforceOccupied} / ${active.workforceCapacity} WIP`,
          tone: 'neutral',
        }),
      ),
    )
    .child(
      labelValue(t, {
        id: 'rail-factory-decisions',
        density: 'plain',
        label: 'Decisions',
        value: String(active.decisionCount),
        tone: active.decisionCount > 0 ? 'amber' : 'muted',
        focused: focusedId === 'rail-factory-decisions',
        onClick: (cx) => handlers.onOpenFactoryDecisions(cx),
      }),
    )
    .child(
      labelValue(t, {
        density: 'compact',
        label: 'Refreshed',
        value:
          active.refreshedAtMs <= 0
            ? 'Not read yet'
            : (formatFactoryRefreshAge(active.refreshedAtMs, nowMs) ?? 'Unknown'),
        tone: 'muted',
      }),
    )
    .child(
      labelValue(t, {
        density: 'compact',
        label: 'Board updated',
        value: formatAgeAgo(active.boardUpdatedAtMs, nowMs) ?? 'Unknown',
        tone: 'muted',
      }),
    )
    .when(railUnavailable !== null, (el) =>
      el.child(
        div()
          .pt(SPACE.s2)
          .text_size(TEXT_SIZE.caption)
          .text_color(t.textDim)
          .child(railUnavailable ?? ''),
      ),
    );
}

/** Says what the marks of the cards mean: their kinds, and the parent of a family. */
function renderFactoryGlyphKey(t: UiTokens): NativeElement {
  return h_flex()
    .flex_wrap()
    .items_center()
    .gap(SPACE.s8)
    .text_size(TEXT_SIZE.compact)
    .text_color(t.textDim)
    .children(
      FACTORY_KIND_ORDER.map((kind) =>
        h_flex()
          .items_center()
          .gap(SPACE.s4)
          .child(kindMark(kind, t.textDim, ICON_SIZE.xs))
          .child(ISSUE_KIND_PRESENTATION[kind].label.toLowerCase()),
      ),
    )
    .child(iconWord({ icon: ICONS.branch, word: 'parent', color: t.textDim, size: ICON_SIZE.xs }));
}
