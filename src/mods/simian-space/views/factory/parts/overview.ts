import { h_flex, type ScrollHandle, v_flex } from 'gpui-base';
import { type Color, type Context, div, image, svg } from 'gpui-kit';
import { onPressClick } from '../../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { renderBarChart } from '../../../../../lib/simian-herdr-ui/components/bar-chart/bar-chart.ts';
import { SIMIAN_SPACE_SKIN } from '../../../../../lib/simian-herdr-ui/skins/simian-space/skin.ts';
import {
  type KitTokens,
  simianSpaceTokens,
} from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { ICONS } from '../../../model/assets.ts';
import {
  bandRange,
  factoryActivity,
  factoryLayout,
  phaseDisplay,
} from '../../../model/factory/activity.ts';
import { activityChartOptions } from '../../../model/factory/activity-chart.ts';
import {
  EMPTY_FACTORY_LOOKS,
  FACTORY_LOOKS_DIR,
  factorySkyPreviewFocus,
  fitFactoryNameFontSize,
  type ResolvedFactoryLook,
  resolveFactoryLooksMap,
} from '../../../model/factory/looks.ts';
import { formatAgeAgo, formatFactoryRefreshAge } from '../../../model/format/time.ts';
import type { Factory } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { segmentedProgress } from '../../../ui/progress.ts';
import { scrollArea } from '../../../ui/scroll-area.ts';
import {
  CONTROL,
  ICON_SIZE,
  RULE,
  TEXT_SIZE as SIZE,
  SPACE,
  type UiTokens,
} from '../../../ui/tokens.ts';

type Activity = ReturnType<typeof factoryActivity>;
type Layout = ReturnType<typeof factoryLayout>;
type Open = (id: string, cx: Context) => void;
const tokens = simianSpaceTokens();
const CLOSED_ISSUES_BAR_COLOR = tokens.colors.unknown;
const chartTokens = new Map<Color | undefined, KitTokens>();
const CARD_NAME_SIZES = [
  SIZE.titleMd,
  SIZE.titleSm,
  SIZE.titleXs,
  SIZE.subhead,
  SIZE.lead,
  SIZE.body,
] as const;
const BAND_NAME_SIZES = [SIZE.subhead, SIZE.lead, SIZE.body, SIZE.compact, SIZE.caption] as const;

export function renderFactoryOverview(
  t: UiTokens,
  factories: readonly Factory[],
  now: number,
  width: number,
  height: number,
  focus: string | null,
  open: Open,
  retry: Open | undefined,
  add: (cx: Context) => void,
  skies: ReadonlyMap<string, string> | undefined,
  handle: ScrollHandle | null,
  looks?: ReadonlyMap<string, ResolvedFactoryLook>,
) {
  const resolvedLooks =
    looks ??
    resolveFactoryLooksMap(
      EMPTY_FACTORY_LOOKS,
      factories.map((f) => f.id),
    );
  const rows = factories.map((f) => factoryActivity(f, now));
  const hasHistory = rows.some((row) => row.history);
  const layout = factoryLayout(width, hasHistory ? height : 0, factories.length);
  const maximum = Math.max(
    1,
    ...rows.flatMap((row) => (row.history ? [...row.history.merged, ...row.history.closed] : [])),
  );
  const charts = rows.map((row) =>
    activityChart(t, row, layout, maximum, now, open, resolvedLooks.get(row.factory.id)),
  );
  const gridWidth = layout.columns * layout.column + (layout.columns - 1) * SPACE.s8;
  const paged = rows.length > layout.columns;
  const title = h_flex().items_center().w(gridWidth).gap(SPACE.s6);
  if (!paged || gridWidth > 540) title.child(text('Factory activity', SIZE.titleSm, t.text));
  if (paged) {
    const { first, end } = bandRange(
      handle?.offset().x ?? 0,
      layout.column,
      layout.columns,
      rows.length,
    );
    const go = (index: number, cx: Context) => {
      handle?.scroll_to_item(index);
      cx.notify();
    };
    const arrow = (dir: number, label: string, index: number) =>
      button(t, {
        id: dir < 0 ? 'band-prev' : 'band-next',
        size: 'icon',
        icon: dir < 0 ? ICONS.chevronLeft : ICONS.chevronRight,
        tooltip: label,
        disabled: index < 0 || index >= rows.length,
        onClick: (cx) => go(index, cx),
      })
        .w(CONTROL.actionButtonIconH)
        .h(CONTROL.actionButtonIconH)
        .accessibility_label(label);
    title
      .child(arrow(-1, 'Previous factory', first - 1))
      .child(text(`${first + 1}–${end} of ${rows.length}`, SIZE.body, t.text))
      .child(arrow(1, 'Next factory', end))
      .child(div().flex_1());
    for (const key of ['quiet', 'unread']) {
      const matches = rows.filter((r) =>
        key === 'quiet' ? r.status.toLowerCase().includes('quiet') : r.status === 'Not read',
      );
      const firstMatch = matches[0];
      if (key === 'unread') title.child(text('·', SIZE.body, t.textMuted));
      title.child(
        button(t, {
          variant: 'link',
          id: `band-${key}`,
          label: `${matches.length} ${key}`,
          disabled: !firstMatch,
          onClick: (cx) => {
            if (firstMatch) go(rows.indexOf(firstMatch), cx);
          },
        }),
      );
    }
  } else title.child(div().flex_1());
  if (gridWidth > (paged ? 980 : 580) && !layout.short && hasHistory) {
    title
      .child(text('Repositories · 14 days ·', SIZE.body, t.textMuted))
      .child(text("Merged PRs in the factory's color", SIZE.body, t.textMuted))
      .child(div().size(SPACE.s8).flex_none().bg(CLOSED_ISSUES_BAR_COLOR))
      .child(text('Closed issues', SIZE.body, CLOSED_ISSUES_BAR_COLOR));
  }
  const band = v_flex()
    .id('factory-activity')
    .w_full()
    .flex_none()
    .h(layout.bandHeight)
    .bg(t.panelDenseBg)
    .px(SPACE.s12)
    .pt(SPACE.s8)
    .gap(SPACE.s6)
    .child(title)
    .child(
      scrollArea({
        axis: 'x',
        id: 'factory-activity-scroll',
        handle,
        height: layout.cardHeight,
        gap: SPACE.s8,
        itemZones: charts,
      }),
    );
  const root = v_flex().size_full().min_w(SPACE.s0).child(band);
  const total = rows.reduce((n, row) => n + (row.counts?.open ?? 0), 0);
  const decisions = rows.reduce((n, row) => n + (row.counts?.review ?? 0), 0);
  const missing = rows.filter((row) => !row.counts).length;
  const heading = h_flex()
    .w(gridWidth)
    .flex_wrap()
    .items_center()
    .bg(t.panelDenseBg)
    .px(SPACE.s10)
    .py(SPACE.s6)
    .gap(SPACE.s12)
    .child(text('Production lines', SIZE.titleSm, t.text))
    .child(div().flex_1())
    .child(
      text(
        missing ? `${rows.length - missing} of ${rows.length} read` : `${rows.length} registered`,
        SIZE.body,
        t.textMuted,
      ),
    )
    .child(
      text(missing === rows.length ? 'Counts unavailable' : `${total} open`, SIZE.body, t.text),
    )
    .when(missing < rows.length, (el) =>
      el.child(text(`${decisions} board decisions`, SIZE.body, t.decision)),
    );
  heading.child(
    button(t, {
      variant: 'compact',
      tone: 'default',
      size: 'md',
      id: 'factory-add',
      icon: ICONS.plus,
      label: 'Factory',
      tooltip: 'Add factory',
      onClick: add,
    }),
  );
  const items = [heading];
  for (let i = 0; i < rows.length; i += layout.columns) {
    const group = rows.slice(i, i + layout.columns);
    items.push(
      h_flex()
        .w_full()
        .items_stretch()
        .flex_none()
        .gap(SPACE.s8)
        .children(
          group.map((row) =>
            factoryCard(
              t,
              row,
              layout.column,
              skies?.get(row.factory.id),
              now,
              focus,
              open,
              retry,
              resolvedLooks.get(row.factory.id),
            ),
          ),
        ),
    );
  }
  return root.child(
    scrollArea({
      id: 'factory-overview',
      fill: true,
      padding: SPACE.s12,
      gap: SPACE.s12,
      itemZones: items,
    }),
  );
}

function text(s: string, size: number, color: Color) {
  return div().text_size(size).text_color(color).child(s);
}

function surface(t: UiTokens, id: string, w: number, accent: Color, open: (cx: Context) => void) {
  return onPressClick(
    v_flex()
      .id(id)
      .w(w)
      .min_w(SPACE.s0)
      .flex_none()
      .overflow_hidden()
      .border(RULE.hairline)
      .border_color(accent)
      .bg(t.panelDenseBg)
      .cursor_pointer()
      .hover((s) => s.border_color(t.cyan).bg(t.hoverBg))
      .active((s) => s.bg(t.pressBg)),
    id,
    (_, cx) => open(cx),
  );
}

function activityChart(
  t: UiTokens,
  row: Activity,
  layout: Layout,
  maximum: number,
  now: number,
  open: Open,
  look?: ResolvedFactoryLook,
) {
  const { factory: f, history } = row;
  const tight = layout.cardHeight < 230;
  const choose = (cx: Context) => open(f.id, cx);
  const accent = (look?.hex ?? t.borderStrong) as Color;
  const bandNameRoom = layout.column - 2 * SPACE.s8 - SPACE.s4;
  const bandNameSize = fitFactoryNameFontSize(f.name, bandNameRoom, BAND_NAME_SIZES);
  const nameLine = h_flex()
    .w_full()
    .min_w(SPACE.s0)
    .flex_none()
    .items_center()
    .gap(SPACE.s4)
    .child(
      text(f.name, bandNameSize, t.text)
        .min_w(SPACE.s0)
        .truncate()
        .border_b(RULE.accent)
        .border_color(accent),
    );
  const box = surface(t, `factory-activity-${f.id}`, layout.column, accent, choose)
    .h(layout.cardHeight)
    .p(SPACE.s8)
    .gap(tight ? SPACE.s2 : SPACE.s4)
    .border_t(RULE.accent)
    .child(nameLine)
    .child(
      text(row.status, tight ? SIZE.titleXs : SIZE.titleMd, row.moving ? t.cyan : t.textMuted)
        .flex_none()
        .truncate(),
    )
    .child(
      text(row.reason, f.staleError ? SIZE.caption : SIZE.body, t.textMuted)
        .flex_none()
        .truncate(),
    );
  if (layout.short) return box;
  if (!history)
    return box.child(
      v_flex()
        .flex_1()
        .items_center()
        .justify_center()
        .child(text('Repository activity', SIZE.body, t.textMuted))
        .child(text('Not read', SIZE.body, t.textMuted)),
    );
  const sum = (list: number[]) => String(list.reduce((a, b) => a + b, 0));
  const totals = h_flex()
    .w_full()
    .flex_none()
    .items_center()
    .gap(SPACE.s5)
    .child(div().w(CONTROL.swatchSize).h(CONTROL.swatchSize).flex_none().bg(accent))
    .child(text(sum(history.merged), tight ? SIZE.body : SIZE.titleMd, t.text))
    .child(text('PRs', SIZE.caption, t.textMuted))
    .child(div().flex_1())
    .child(
      div().w(CONTROL.swatchSize).h(CONTROL.swatchSize).flex_none().bg(CLOSED_ISSUES_BAR_COLOR),
    )
    .child(text(sum(history.closed), tight ? SIZE.body : SIZE.titleMd, t.text))
    .child(text('issues', SIZE.caption, t.textMuted));
  return box.child(totals).child(
    renderBarChart(
      { tokens: tokensFor(look?.hex), skin: SIMIAN_SPACE_SKIN, density: 'compact' },
      {
        ...activityChartOptions(
          `factory-bars-${f.id}`,
          now,
          history,
          layout.column - 38,
          Math.max(48, layout.plot - 6),
          maximum,
        ),
        onCategoryClick: (_, cx) => choose(cx),
      },
    ),
  );
}

/**
 * The chart's tokens in a factory's color, the same object for the same color: the skin keeps its
 * styles by them, and with a new object each draw would leave its styles to a clean-up.
 */
function tokensFor(color: Color | undefined): KitTokens {
  let found = chartTokens.get(color);
  if (found === undefined) {
    const series1 = color ?? tokens.colors.series1;
    found = { ...tokens, colors: { ...tokens.colors, series1, series2: CLOSED_ISSUES_BAR_COLOR } };
    chartTokens.set(color, found);
  }
  return found;
}

function factoryCard(
  t: UiTokens,
  row: Activity,
  w: number,
  sky: string | undefined,
  now: number,
  focus: string | null,
  open: Open,
  retry: Open | undefined,
  look?: ResolvedFactoryLook,
) {
  const { factory: f, counts, line, phases } = row;
  const id = `factory-open-${f.id}`;
  const cardAccent = (look?.hex ?? t.borderStrong) as Color;
  const isOwnPicture = typeof sky === 'string' && sky.startsWith(`${FACTORY_LOOKS_DIR}/own-`);
  const art = v_flex()
    .relative()
    .w_full()
    .h(116)
    .flex_none()
    .overflow_hidden()
    .justify_end()
    .bg(t.cardBg);
  if (sky) {
    const { focusX, focusY, zoom } = factorySkyPreviewFocus(sky);
    const wide = Math.max(210, Math.round(Math.max(210, w) * zoom));
    const imgH = Math.max(116, Math.round((wide * 9) / 16));
    const visibleStripCenterY = 24;
    const leftOffset = Math.max(w - wide, Math.min(0, Math.round(w / 2 - wide * focusX)));
    const topOffset = Math.max(
      116 - imgH,
      Math.min(0, Math.round(visibleStripCenterY - imgH * focusY)),
    );
    const layers = isOwnPicture
      ? [sky]
      : [
          sky,
          sky.endsWith('sky-cygnus-base.svg')
            ? 'mods/simian-space/sky-cygnus-stars.svg'
            : 'mods/simian-space/sky-cinder-stars.svg',
        ];
    for (const asset of layers) {
      art.child(image(asset).absolute().left(leftOffset).top(topOffset).w(wide).h(imgH));
    }
  }
  const age = counts ? formatFactoryRefreshAge(f.refreshedAtMs, now) : null;
  const freshness = age
    ? f.staleError
      ? `Cached ${age}`
      : `Read ${age}`
    : f.staleError
      ? row.status
      : 'Waiting';
  const strip = h_flex()
    .h(CONTROL.actionButtonIconH)
    .w_full()
    .items_center()
    .gap(SPACE.s5)
    .child(
      text(freshness, SIZE.caption, t.textMuted)
        .flex_1()
        .min_w(SPACE.s0)
        .truncate()
        .tooltip(freshness),
    );
  if (f.staleError && retry !== undefined)
    strip.child(
      button(t, {
        variant: 'compact',
        id: `factory-retry-${f.id}`,
        icon: ICONS.refresh,
        label: 'Retry',
        tooltip: 'Read this board again now',
        tone: 'quiet',
        size: 'sm',
        onClick: (cx) => {
          cx.stop_propagation();
          retry(f.id, cx);
        },
      }),
    );
  const cardNameSize = fitFactoryNameFontSize(
    f.name,
    w - 2 * SPACE.s12 - SPACE.s4,
    CARD_NAME_SIZES,
  );
  const banner = v_flex()
    .w_full()
    .bg(t.panelDenseBg)
    .px(SPACE.s12)
    .py(SPACE.s8)
    .gap(SPACE.s5)
    .child(
      h_flex()
        .w_full()
        .min_w(SPACE.s0)
        .items_center()
        .child(
          text(f.name, cardNameSize, t.text)
            .min_w(SPACE.s0)
            .truncate()
            .border_b(RULE.accent)
            .border_color(cardAccent)
            .pb(SPACE.s1),
        ),
    )
    .child(strip);
  const card = surface(t, id, w, focus === id ? t.focusRing : cardAccent, (cx) => open(f.id, cx))
    .when(focus !== id, (el) => el.border_t(RULE.accent))
    .tooltip(f.staleError ?? `Open ${f.name}`)
    .child(art.child(banner));
  const body = v_flex().w_full().flex_grow(1).p(SPACE.s12).gap(SPACE.s8);
  if (!(counts || f.staleError)) body.child(text('Reading board…', SIZE.body, t.textMuted));
  if (counts) {
    const max = Math.max(1, ...phases.map(([, n]) => n));
    const total = line?.total ?? 0;
    body.child(
      segmentedProgress(t, {
        segments: 16,
        filled: line && total ? Math.round((16 * line.done) / total) : 0,
        known: !!line && total > 0,
        tone: 'cyan',
        label: 'Done / all cards',
        valueLabel: line ? `${line.done} / ${total}` : 'Unknown',
      }),
    );
    if (phases.length) body.child(text('Open cards by phase', SIZE.caption, t.textMuted));
    for (const [name, n, role] of phases) {
      const { label, key, icon } =
        role === 'decision'
          ? { label: name, key: null, icon: 'mods/simian-space/phase-human.svg' }
          : phaseDisplay(name);
      const accent =
        n > 0 && key === 'dead-letters'
          ? t.error
          : n > 0 && role === 'decision'
            ? t.decision
            : t.textMuted;
      const mark = h_flex()
        .w(SPACE.s20)
        .flex_none()
        .justify_center()
        .child(icon ? svg(icon).size(ICON_SIZE.lg).text_color(accent) : div().size(5).bg(accent));
      body.child(
        h_flex()
          .w_full()
          .gap(SPACE.s6)
          .child(mark)
          .child(
            text(label, SIZE.body, accent)
              .flex_1()
              .min_w(SPACE.s0)
              .truncate()
              .tooltip(role ? `Open cards · ${name}` : name),
          )
          .child(
            div()
              .h(4)
              .w(Math.ceil((n * (w < 230 ? 16 : 30)) / max))
              .bg(accent),
          )
          .child(
            text(String(n), SIZE.body, role === 'decision' && n > 0 ? t.decision : t.text).w(23),
          ),
      );
    }
    if (counts.unknown) body.child(text(`${counts.unknown} unknown`, SIZE.caption, t.textMuted));
    const updated = formatAgeAgo(f.boardUpdatedAtMs, now);
    if (updated) body.child(text(`Board updated ${updated}`, SIZE.caption, t.textMuted).truncate());
  }
  return card.child(
    body.child(div().flex_1()).child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .child(text('Open factory', SIZE.body, t.cyan))
        .child(svg(ICONS.chevronRight).size(ICON_SIZE.sm).flex_none().text_color(t.cyan)),
    ),
  );
}
