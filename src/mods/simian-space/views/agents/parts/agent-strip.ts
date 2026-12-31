import { h_flex, v_flex } from 'gpui-base';
import { type Color, type Context, div, image, type NativeElement, svg } from 'gpui-kit';
import { carouselPrimitive } from '../../../../../lib/simian-herdr-ui/components/carousel/carousel.ts';
import { moonBody } from '../../../bodies/moon.ts';
import { agentStripSpace } from '../../../model/agent-strip-space.ts';
import { ART } from '../../../model/assets.ts';
import { agentIdentity } from '../../../model/body/agent-worlds.ts';
import { orbitalPeriodMs } from '../../../model/body/spec.ts';
import { bodyLabel, formatSoftwareLine } from '../../../model/format/agent.ts';
import { formatShortAge } from '../../../model/format/time.ts';
import { STATUS_PRESENTATION } from '../../../model/presentation.ts';
import type { SnapshotIndex } from '../../../model/select/snapshot-index.ts';
import type { Body, SelectionTarget } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { scrollArea } from '../../../ui/scroll-area.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

interface StripProps {
  worlds:
    | {
        lookup: (body: Body) => {
          identity: ReturnType<typeof agentIdentity>;
          path: string | undefined;
        };
      }
    | undefined;
  t: UiTokens;
  index: SnapshotIndex;
  selection: SelectionTarget;
  focusedBodyId: string | null;
  nowMs: number;
  canvasWidth: number;
  canvasHeight: number;
  reducedMotion: boolean;
  rememberedBodyId: string | null;
  navigate: (id: string, inspect: boolean, cx: Context) => void;
}
const TILE_WIDTH = 258;
const FRAME = 104;
const SIDE = 60;
const MOON_SIZE = 30;
const MAX_ORBITS = 4;

/** Follow the roster selection without reordering or replacing the keyboard-accessible list. */
export function renderAgentStrip(p: StripProps): NativeElement | null {
  if (!agentStripSpace(p.canvasWidth, p.canvasHeight)) return null;
  const planets = p.index.orderedBodies.filter((b) => b.role === 'planet');
  if (!planets.length) return null;
  const target =
    p.focusedBodyId ?? (p.selection.kind === 'body' ? p.selection.bodyId : p.rememberedBodyId);
  const active = target ? p.index.bodyById.get(target)?.rootPlanetId : null;
  // Use the kit's headless carousel so slides can contain interactive moon stacks.
  // Reconstruct the index from roster identity on each render, including live reorders.
  const { api } = carouselPrimitive.create({
    id: 'agent-strip',
    count: planets.length,
    defaultIndex: planets.findIndex((b) => b.id === active),
  });
  const gap = SPACE.s8;
  const available = p.canvasWidth - 2 * SPACE.s24 - 2 * RULE.hairline;
  const count = Math.max(1, Math.min(5, Math.floor((available + gap) / (TILE_WIDTH + gap))));
  const first = Math.max(
    0,
    Math.min(api.index() - Math.floor((count - 1) / 2), planets.length - count),
  );
  const arrow = (direction: 'previous' | 'next') => {
    const previous = direction === 'previous';
    const label = previous ? 'Previous planet' : 'Next planet';
    return button(p.t, {
      id: `agent-strip-${direction}`,
      size: 'icon',
      label: previous ? '←' : '→',
      tooltip: label,
      disabled: previous ? !api.canPrevious() : !api.canNext(),
      onClick: (cx) => {
        if (!api[direction]()) return;
        const planet = planets[api.index()];
        if (planet) p.navigate(planet.id, false, cx);
      },
    }).accessibility_label(label);
  };
  const strip = v_flex().id('agent-strip').w_full().flex_none().gap(gap);
  if (planets.length > 1) {
    strip.child(
      h_flex()
        .items_center()
        .gap(gap)
        .child(arrow('previous'))
        .child(
          div()
            .id('agent-strip-position')
            .text_size(TEXT_SIZE.body)
            .text_color(p.t.textMuted)
            .child(`${api.index() + 1} / ${planets.length}`),
        )
        .child(arrow('next')),
    );
  }
  return strip.child(
    h_flex()
      .w_full()
      .gap(gap)
      .children(
        planets
          .slice(first, first + count)
          .map((planet, i) => renderTile(p, planet, api.isSelected(first + i))),
      ),
  );
}

function renderTile(p: StripProps, planet: Body, active: boolean): NativeElement {
  const { t } = p;
  const moons = p.index.moonsByParent.get(planet.id) ?? [];
  const name = bodyLabel(planet);
  const software = formatSoftwareLine(planet);
  const world = p.worlds?.lookup(planet);
  const brand = world?.identity ?? agentIdentity(planet);
  const mark =
    brand.provider === 'unknown'
      ? agentIdentity({ software: planet.software, modelName: null })
      : brand;
  const state = STATUS_PRESENTATION[planet.status];
  const status = colorFor(t, planet);
  const rate = rateOf(planet);
  const used = planet.contextUsed;
  const capacity = planet.contextCapacity;
  const share =
    used !== null && capacity !== null && capacity > 0 ? Math.round((100 * used) / capacity) : null;
  const age = formatShortAge(planet.sinceMs, p.nowMs, planet.sinceSource);
  const narrow = p.canvasWidth < 306;
  const info = (
    narrow
      ? h_flex()
          .flex_wrap()
          .w(SIDE * 2 + SPACE.s5)
      : v_flex().w(SIDE)
  )
    .gap(SPACE.s5)
    .children([
      metric(t, '◔', share === null ? null : `${share}%`, t.cyan, 'Context used'),
      metric(t, '↗', rate === null ? null : String(rate), t.link, 'Output tokens per second'),
      metric(t, '◷', age, t.text, 'Time in state'),
      metric(t, '◌', String(moons.length), t.textMuted, 'Direct helpers'),
    ]);
  const stack = scrollArea({
    id: `agent-stack-${planet.id}`,
    width: SIDE,
    height: FRAME,
    align: 'center',
    gap: SPACE.s2,
    itemZones: moons.map((moon) =>
      moonBody(t, {
        id: `agent-satellite-${moon.id}`,
        thumbSrc: p.worlds?.lookup(moon).path ?? agentIdentity(moon).icon,
        diameter: MOON_SIZE,
        tone: moon.status === 'unknown' ? 'muted' : moon.status,
        alertKind:
          moon.status === 'blocked' ? 'attention' : moon.status === 'error' ? 'error' : 'none',
        selected: p.selection.kind === 'body' && p.selection.bodyId === moon.id,
        tooltip: `${bodyLabel(moon)} · ${STATUS_PRESENTATION[moon.status].label}\n${formatSoftwareLine(moon)}`,
        onClick: (cx) => p.navigate(moon.id, true, cx),
      }),
    ),
  });
  return v_flex()
    .id(`agent-tile-${planet.id}`)
    .flex_1()
    .min_w(SPACE.s0)
    .max_w(TILE_WIDTH + SIDE * 3)
    .overflow_hidden()
    .bg(t.panelBg)
    .border(RULE.hairline)
    .border_color(active ? t.cyan : t.hairline)
    .cursor_pointer()
    .hover((s) => s.bg(t.hoverBg))
    .on_click((_ev, cx) => p.navigate(planet.id, true, cx))
    .child(
      v_flex()
        .px(SPACE.s12)
        .pt(SPACE.s8)
        .gap(SPACE.s3)
        .child(
          div()
            .text_size(TEXT_SIZE.titleSm)
            .text_color(active ? t.cyan : t.text)
            .truncate()
            .child(name),
        )
        .child(
          h_flex()
            .items_center()
            .gap(SPACE.s6)
            .text_size(TEXT_SIZE.caption)
            .text_color(t.textMuted)
            .child(
              image(brand.provider === 'unknown' ? mark.icon : brand.providerIcon)
                .size(SPACE.s14)
                .flex_none()
                .accessibility_label(
                  brand.provider === 'unknown' ? mark.label : brand.providerLabel,
                ),
            )
            .when(!narrow && brand.provider !== 'unknown', (el) =>
              el.child(
                image(brand.icon).size(SPACE.s14).flex_none().accessibility_label(brand.label),
              ),
            )
            .child(div().min_w(SPACE.s0).truncate().child(software)),
        )
        .tooltip(`${name}\n${software}`),
    )
    .child(
      h_flex()
        .items_center()
        .justify_between()
        .px(SPACE.s8)
        .py(SPACE.s4)
        .when(!narrow, (el) => el.child(info))
        .child(renderOrbit(p, planet, moons, world?.path))
        .child(stack),
    )
    .when(narrow, (el) => el.child(h_flex().w_full().justify_center().pb(SPACE.s4).child(info)))
    .child(
      h_flex()
        .px(SPACE.s10)
        .py(SPACE.s5)
        .bg(t.scrimPlate)
        .items_center()
        .gap(SPACE.s8)
        .text_size(TEXT_SIZE.caption)
        .text_color(status)
        .child(div().flex_none().child(`${state.glyph} ${state.label}`))
        .child(div().text_color(t.textMuted).truncate().child(planet.systemName)),
    );
}

function metric(
  t: UiTokens,
  glyph: string,
  value: string | null,
  color: Color,
  label: string,
): NativeElement {
  return h_flex()
    .w(SIDE)
    .justify_end()
    .gap(SPACE.s4)
    .text_size(TEXT_SIZE.caption)
    .tooltip(`${label}: ${value ?? 'Not reported'}`)
    .text_color(value === null ? t.textDim : color)
    .child(value ?? '–')
    .child(div().w(SPACE.s14).text_center().child(glyph));
}

function renderOrbit(
  p: StripProps,
  planet: Body,
  moons: readonly Body[],
  path: string | undefined,
): NativeElement {
  const rate = rateOf(planet);
  const period = p.reducedMotion ? null : orbitalPeriodMs(rate);
  const size = planet.sizeBand === 'large' ? 98 : planet.sizeBand === 'small' ? 74 : 86;

  return h_flex()
    .relative()
    .size(FRAME)
    .flex_none()
    .items_center()
    .justify_center()
    .child(
      svg(ART.orbit).size(FRAME).absolute().left(SPACE.s0).top(SPACE.s0).text_color(p.t.cyanMuted),
    )
    .child(
      path
        ? image(path).size(size).accessibility_label(bodyLabel(planet))
        : svg(ART.orbit)
            .size(size)
            .text_color(p.t.textDim)
            .accessibility_label('Planet unavailable'),
    )
    .children(
      moons.slice(0, MAX_ORBITS).map((moon, i) => {
        const marker = svg(`mods/simian-space/satellite-${i}.svg`)
          .id(`agent-orbit-${moon.id}`)
          .size(FRAME)
          .absolute()
          .left(SPACE.s0)
          .top(SPACE.s0)
          .text_color(colorFor(p.t, moon));
        return period === null ? marker : marker.spin(period);
      }),
    );
}

function colorFor(t: UiTokens, b: Body): Color {
  return b.status === 'unknown' ? t.textDim : t[b.status];
}

function rateOf(b: Body): number | null {
  const match = b.rateLabel?.match(/^([0-9]+(?:\.[0-9]+)?)\s*tok\/s\b/i);
  return match ? Number(match[1]) : null;
}
