import { h_flex, type ScrollHandle, v_flex } from 'gpui-base';
import { type Context, div, type NativeElement } from 'gpui-kit';
import { onPressClick } from '../../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import type { SystemPictures } from '../../../bodies/close-orbit.ts';
import { statusBadge } from '../../../marks/status-badge.ts';
import { ICONS } from '../../../model/assets.ts';
import { orderedMoons } from '../../../model/body/moon-rings.ts';
import {
  bodyWords,
  formatHelperSubtreeTooltip,
  formatMoonWaitingDescendants,
} from '../../../model/format/agent.ts';
import { attentionWords } from '../../../model/format/fleet.ts';
import { formatCountNoun } from '../../../model/format/grammar.ts';
import { formatAgeLabel } from '../../../model/format/time.ts';
import { STATUS_PRESENTATION } from '../../../model/presentation.ts';
import { areAllHostsUnavailable, isHostUnavailable } from '../../../model/select/availability.ts';
import type { SnapshotIndex } from '../../../model/select/snapshot-index.ts';
import { hasWaitingInSubtree, summarizeHelpersBelow } from '../../../model/select/subtree.ts';
import type { Body } from '../../../model/types.ts';
import { applyKeyboardFocusMark } from '../../../ui/focus.ts';
import { iconWord } from '../../../ui/icon-word.ts';
import { scrollArea } from '../../../ui/scroll-area.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import { FACT_H } from './layout.ts';

const MOON_PICTURE = 22;

/** The moons lined up under each other, those that need a person first. A press shows its facts. */
export function renderMoonList(props: {
  readonly t: UiTokens;
  readonly planet: Body;
  readonly moons: readonly Body[];
  readonly index: SnapshotIndex;
  readonly nowMs: number;
  readonly pictures: SystemPictures | undefined;
  readonly height: number;
  /** What the keyboard is on, and where the rows stand, so that a row it reaches comes into view. */
  readonly focusedId?: string | null | undefined;
  readonly rows?: ScrollHandle | undefined;
  readonly inspectedId: string | undefined;
  readonly onClick: (bodyId: string, count: number, cx: Context) => void;
}): NativeElement {
  const { moons, height } = props;
  return v_flex()
    .id('planet-moons')
    .w_full()
    .h(height)
    .flex_none()
    .child(renderHeading(props))
    .child(
      scrollArea({
        id: 'planet-moon-rows',
        fill: true,
        handle: props.rows,
        itemZones: orderedMoons(moons).map((moon) => renderMoonRow(props, moon)),
      }),
    );
}

function renderHeading(props: Parameters<typeof renderMoonList>[0]): NativeElement {
  const { t, planet, index, onClick } = props;
  const { total, direct, blocked } = summarizeHelpersBelow(planet.id, index);
  const lastKnown = areAllHostsUnavailable(blocked, index);
  const first = blocked[0];
  const id = `moon-request-${planet.id}`;
  const row = h_flex()
    .id(id)
    .w_full()
    .h(FACT_H.moonsHeading)
    .flex_none()
    .items_center()
    .gap(SPACE.s8)
    .text_size(TEXT_SIZE.caption)
    .font_semibold()
    .child(
      iconWord({
        icon: ICONS.moon,
        word:
          total === 0
            ? 'No moons'
            : `${formatCountNoun(direct, 'moon', 'moons')}${total > direct ? ` · ${total - direct} below` : ''}`,
        color: t.textMuted,
      }),
    );
  if (total > 0) row.tooltip(formatHelperSubtreeTooltip(total, direct, blocked.length, lastKnown));
  if (first === undefined) return row;
  row.cursor_pointer().child(requestCount(t, blocked.length, lastKnown));
  return applyKeyboardFocusMark(
    onPressClick(row, id, (event, cx) => onClick(first.id, event.click_count ?? 1, cx)),
    t,
    props.focusedId === id,
  );
}

// How many wait for a person, with the sign of it; where the count stands says for whom.
function requestCount(t: UiTokens, count: number, lastKnown: boolean): NativeElement {
  const shown = attentionWords(count, lastKnown, { compact: true });
  return iconWord({
    icon: shown?.icon ?? null,
    spoken: STATUS_PRESENTATION.blocked.label,
    word: shown?.text ?? '',
    color: t.blocked,
  });
}

function renderMoonRow(props: Parameters<typeof renderMoonList>[0], moon: Body): NativeElement {
  const { t, index, nowMs, pictures, onClick } = props;
  const id = `orbit-moon-${moon.id}`;
  const { blocked } = summarizeHelpersBelow(moon.id, index);
  const below = formatMoonWaitingDescendants(blocked.length);
  const edge =
    moon.status === 'error'
      ? t.error
      : hasWaitingInSubtree(moon, index)
        ? t.blocked
        : t.transparent;
  const lastKnown = isHostUnavailable(moon, index);
  const row = onPressClick(
    h_flex()
      .id(id)
      .w_full()
      .h(lastKnown ? FACT_H.lastKnown : FACT_H.moonRow)
      .flex_none()
      .items_center()
      .gap(SPACE.s8)
      .px(SPACE.s6)
      .border_l(RULE.accent)
      .border_color(edge)
      .when(props.inspectedId === moon.id, (el) => el.bg(t.cyanFill))
      .cursor_pointer()
      .hover((s) => s.bg(t.hoverBg))
      .tooltip(
        below === null ? `Inspect ${bodyWords(moon)}` : `Inspect ${bodyWords(moon)} · ${below}`,
      ),
    id,
    (event, cx) => onClick(moon.id, event.click_count ?? 1, cx),
  )
    .children(pictures === undefined ? [] : [pictures.still(moon, MOON_PICTURE)])
    .child(
      div()
        .flex_1()
        .min_w(SPACE.s0)
        .truncate()
        .text_size(TEXT_SIZE.lead)
        .text_color(t.text)
        .child(moon.label),
    )
    .children(
      below === null
        ? []
        : [
            requestCount(t, blocked.length, false)
              .id(`moon-below-${moon.id}`)
              .flex_none()
              .text_size(TEXT_SIZE.caption)
              .font_semibold(),
          ],
    )
    .child(
      statusBadge(t, moon.status, {
        compact: true,
        lastKnown,
        ...(moon.sinceMs !== null
          ? { suffix: formatAgeLabel(moon.sinceMs, nowMs, moon.sinceSource) }
          : {}),
      }).flex_none(),
    );
  return applyKeyboardFocusMark(row, t, props.focusedId === id);
}
