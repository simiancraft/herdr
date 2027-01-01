import { h_flex, type ScrollHandle, v_flex } from 'gpui-base';
import {
  type Color,
  type Context,
  div,
  type Entity,
  image,
  type NativeElement,
  svg,
} from 'gpui-kit';
import { onPressClick } from '../../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { carouselPrimitive } from '../../../../../lib/simian-herdr-ui/components/carousel/carousel.ts';
import { simianSpaceTokens } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { moonBody } from '../../../bodies/moon.ts';
import { type AgentPlace, placesOf, rootOfPlace } from '../../../model/agent-places.ts';
import { agentStripSpace } from '../../../model/agent-strip-space.ts';
import {
  TILE_MIN_WIDTH,
  TILE_SLOT,
  tileHeight,
  tileInfoHeight,
} from '../../../model/agent-tiles.ts';
import { ART, ICONS } from '../../../model/assets.ts';
import { agentIdentity } from '../../../model/body/agent-worlds.ts';
import { modelScale } from '../../../model/body/orbit-rate.ts';
import {
  bodyWords,
  formatSoftwareLine,
  TERMINAL_AGE_TOOLTIP,
} from '../../../model/format/agent.ts';
import { formatAge, formatShortAge } from '../../../model/format/time.ts';
import { AGENT_USAGE_OFF_TOOLTIP, usageSummary, usageText } from '../../../model/format/usage.ts';
import { callSign, STATUS_PRESENTATION } from '../../../model/presentation.ts';
import { isHostUnavailable } from '../../../model/select/availability.ts';
import type { SnapshotIndex } from '../../../model/select/snapshot-index.ts';
import type { Body, SelectionTarget } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { iconWord } from '../../../ui/icon-word.ts';
import { scrollArea } from '../../../ui/scroll-area.ts';
import { FLOW_SLOT, ICON_SIZE, RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import { agentUsage } from './agent-usage.ts';

import { endedTile } from './ended-place.ts';
import { moonPeriod, providerMark } from './portrait.ts';

export interface StripProps {
  flow?: ((body: Body, style: 'cell' | 'card') => NativeElement | Entity) | undefined;
  /** Draws a part again only when something in `key` changed; without it, always. */
  still?:
    | ((id: string, key: readonly unknown[], draw: () => NativeElement) => NativeElement | Entity)
    | undefined;
  anchorId?: string | null | undefined;
  warningFor?: ((body: Body) => string | undefined) | undefined;
  motionOwner?: object;
  /** Where a moon stack stands, for tiles that lie in a scrolling page themselves. */
  stackHandle?: ((id: string) => ScrollHandle | undefined) | undefined;
  worlds:
    | {
        lookup: (
          body: Body,
          visible?: boolean,
          drawn?: number,
          selected?: boolean,
        ) => {
          identity: ReturnType<typeof agentIdentity>;
          path: string | undefined;
          motion?:
            | undefined
            | { path?: string | undefined; pending: string[]; loaded: (path: string) => void };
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
const PRELOAD_OPACITY = 0;
const FRAME = 104;
const SIDE = 60;
const CARD_MAX_WIDTH = TILE_MIN_WIDTH + SIDE * 3;
const MOON_SIZE = 30;
const MAX_ORBITS = 4;
const SLIDE_MS = simianSpaceTokens().motion.normalMs;
const tracks = new WeakMap<
  object,
  {
    first: number;
    stride: number;
    revision: number;
    direction: number;
    started: number;
  }
>();

/** Follow the roster selection without reordering or replacing the keyboard-accessible list. */
export function renderAgentStrip(p: StripProps): NativeElement | null {
  const peak = p.index.usage === 'off' ? undefined : usageSummary(p.index.orderedBodies);
  if (!agentStripSpace(p.canvasWidth, p.canvasHeight)) return null;
  const places = placesOf(p.index);
  // An agent that ended keeps its card, dimmed; the steps and the count pass over it.
  const planets = places.filter(
    (place) =>
      place.id === p.anchorId ||
      (place.body ? place.body.role === 'planet' : place.ended.rootPlanetId === place.id),
  );
  if (!planets.length) return null;
  const target =
    p.focusedBodyId ?? (p.selection.kind === 'body' ? p.selection.bodyId : p.rememberedBodyId);
  const active = target ? (target === p.anchorId ? target : rootOfPlace(places, target)) : null;
  const position = p.anchorId ?? active;
  // Use the kit's headless carousel so slides can contain interactive moon stacks.
  // Reconstruct the index from roster identity on each render, including live reorders.
  const { api } = carouselPrimitive.create({
    id: 'agent-strip',
    count: planets.length,
    defaultIndex: planets.findIndex((b) => b.id === position),
  });
  const gap = SPACE.s8;
  const inset = p.canvasWidth < 306 ? SPACE.s8 : SPACE.s24;
  const available = p.canvasWidth - 2 * inset - 2 * RULE.hairline;
  const count = Math.max(1, Math.min(5, Math.floor((available + gap) / (TILE_MIN_WIDTH + gap))));
  const first = Math.max(
    0,
    Math.min(api.index() - Math.floor((count - 1) / 2), planets.length - count),
  );
  const arrow = (direction: 'previous' | 'next') => {
    const previous = direction === 'previous';
    const label = previous ? 'Previous planet' : 'Next planet';
    const planet = previous
      ? planets.slice(0, api.index()).filter(isRunning).at(-1)
      : planets.slice(api.index() + 1).find(isRunning);
    return button(p.t, {
      id: `agent-strip-${direction}`,
      size: 'icon',
      icon: previous ? ICONS.chevronLeft : ICONS.chevronRight,
      tooltip: label,
      disabled: !planet,
      onClick: (cx) => {
        if (planet) p.navigate(planet.id, false, cx);
      },
    }).accessibility_label(label);
  };
  const card = (place: AgentPlace, at: number, visible = true) => {
    const shown = p.anchorId ? place.id === active : api.isSelected(at);
    return place.body
      ? renderTile(p, peak, place.body, shown, visible)
      : endedTile(p.t, place.id, place.ended, cardHeight(p), shown).max_w(CARD_MAX_WIDTH);
  };
  const running = planets.filter(isRunning);
  const here = planets[api.index()];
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
            .child(`${here?.body ? running.indexOf(here) + 1 : '–'} / ${running.length}`),
        )
        .child(arrow('next')),
    );
  }
  const owner = p.motionOwner;
  if (!owner || p.reducedMotion || planets.length <= count) {
    if (owner) tracks.delete(owner);
    return strip.child(
      h_flex()
        .w_full()
        .gap(gap)
        .children(planets.slice(first, first + count).map((place, i) => card(place, first + i))),
    );
  }

  const width = Math.min(CARD_MAX_WIDTH, Math.floor((available + gap) / count) - gap);
  const stride = width + gap;
  const start = Math.max(0, first - 1);
  const cards = planets.slice(start, first + count + 1);
  const track = h_flex()
    .id(trackId(owner, first, stride))
    .relative()
    .left(0 - first * stride)
    .transition('left', { duration: SLIDE_MS, easing: 'ease-out' })
    .flex_none()
    .w((start + cards.length) * stride - gap)
    .pl(start * stride)
    .gap(gap)
    .children(
      cards.map((place, offset) => {
        const index = start + offset;
        const visible = index >= first && index < first + count;
        return card(place, index, visible).flex_none().w(width);
      }),
    );
  return strip.child(
    h_flex()
      .id('agent-strip-viewport')
      .w_full()
      .max_w(count * stride - gap)
      .overflow_hidden()
      .child(track),
  );
}

/** One agent. Every part keeps its place, so all tiles of a roster have one height. */
export function renderTile(
  p: StripProps,
  peak: ReturnType<typeof usageSummary> | undefined,
  planet: Body,
  active: boolean,
  visible = true,
): NativeElement {
  const { t } = p;
  const still = (part: string, key: readonly unknown[], draw: () => NativeElement) =>
    p.still && visible ? p.still(`${part}-${planet.id}`, [t, ...key], draw) : draw();
  const moons = p.index.moonsByParent.get(planet.id) ?? [];
  const waiting = visible
    ? p.index.helperSummaryByBody
        .get(planet.id)
        ?.blocked.find((m) => !isHostUnavailable(m, p.index))
    : undefined;
  const waitAge = waiting ? formatShortAge(waiting.sinceMs, p.nowMs, waiting.sinceSource) : null;
  const name = planet.label;
  const software = formatSoftwareLine(planet);
  const world = p.worlds?.lookup(
    planet,
    visible,
    Math.round(72 * modelScale(planet)),
    p.selection.kind === 'body' && p.selection.bodyId === planet.id,
  );
  const brand = world?.identity ?? agentIdentity(planet);
  const state = STATUS_PRESENTATION[planet.status];
  const status = colorFor(t, planet);
  const need = needLook(t, planet);
  const stateAge = formatShortAge(planet.sinceMs, p.nowMs, planet.sinceSource);
  const terminalFullAge = formatAge(planet.createdMs ?? null, p.nowMs);
  const terminalShortAge = formatShortAge(planet.createdMs ?? null, p.nowMs);
  const age = stateAge ?? terminalShortAge;
  const ageTip =
    stateAge !== null
      ? terminalFullAge !== null
        ? `Time in state · Terminal age: ${terminalFullAge} (${TERMINAL_AGE_TOOLTIP.toLowerCase()})`
        : 'Time in state'
      : terminalShortAge !== null
        ? `Terminal age (${TERMINAL_AGE_TOOLTIP.toLowerCase()})`
        : 'Time in state';
  const narrow = p.canvasWidth < 306;
  const off = p.index.usage === 'off';
  const info = (
    narrow
      ? h_flex()
          .flex_wrap()
          .w(SIDE * 2 + SPACE.s5)
      : v_flex().w(SIDE)
  )
    .gap(SPACE.s5)
    .children([
      ...(off
        ? [metric(t, visible, ICONS.context, 'Off', t.textDim, AGENT_USAGE_OFF_TOOLTIP)]
        : []),
      metric(t, visible, ICONS.time, age, t.text, ageTip),
      metric(t, visible, ICONS.moon, String(moons.length), t.textMuted, 'Direct helpers'),
    ]);
  let stackHeight = -SPACE.s2;
  const satellites = (visible ? moons : moons.slice(0, MAX_ORBITS)).map((moon, i) => {
    const sign = callSign(moon);
    // The sign of the first moon stands over its edge, and the column cuts what stands out.
    const room = i === 0 && sign !== undefined ? SPACE.s4 : SPACE.s0;
    const diameter = Math.round(MOON_SIZE * modelScale(moon));
    stackHeight += diameter + SPACE.s2 + room;
    return moonBody(t, {
      id: visible ? `agent-satellite-${moon.id}` : undefined,
      thumbSrc: p.worlds?.lookup(moon, false, 32).path ?? agentIdentity(moon).icon,
      diameter,
      tone: moon.status === 'unknown' ? 'muted' : moon.status,
      alert: sign,
      selected: p.selection.kind === 'body' && p.selection.bodyId === moon.id,
      tooltip: visible
        ? `${bodyWords(moon)} · ${STATUS_PRESENTATION[moon.status].label}\n${formatSoftwareLine(moon)}${off ? '' : `\n${usageText(moon).tip}`}`
        : undefined,
      onClick: visible ? (cx) => p.navigate(moon.id, true, cx) : undefined,
    }).mt(room);
  });
  const stack = !moons.length
    ? div().w(SIDE)
    : visible && stackHeight > FRAME
      ? moonStack(p, planet.id, satellites, stackHeight)
      : v_flex()
          .w(SIDE)
          .h(FRAME)
          .overflow_hidden()
          .items_center()
          .gap(SPACE.s2)
          .children(satellites);
  const footer = () =>
    h_flex()
      .px(SPACE.s10)
      .flex_none()
      .h(TILE_SLOT.footer)
      .line_height(`${SPACE.s16}px`)
      .bg(need?.fill ?? t.scrimPlate)
      .items_center()
      .gap(SPACE.s8)
      .text_size(TEXT_SIZE.caption)
      .text_color(status)
      .child(iconWord({ icon: state.icon, word: state.label, color: status }).flex_none())
      .child(
        waiting
          ? button(t, {
              id:
                waiting.parentId === planet.id
                  ? `agent-request-${waiting.id}`
                  : `agent-request-via-${planet.id}-${waiting.id}`,
              icon: ICONS.attention,
              label: `${waiting.label.slice(0, 14)}${waitAge ? ` · ${waitAge}` : ''}`,
              tooltip: `${bodyWords(waiting)} needs you`,
              size: 'xs',
              tone: 'attention',
              onClick: (cx) => p.navigate(waiting.id, true, cx),
            })
          : div().text_color(t.textMuted).truncate().child(planet.systemName),
      );
  const warning = visible ? p.warningFor?.(planet) : undefined;
  const tile = v_flex();
  if (warning) tile.tooltip(warning);
  return tile
    .id(visible ? `agent-tile-${planet.id}` : `agent-buffer-${planet.id}`)
    .flex_1()
    .min_w(SPACE.s0)
    .max_w(CARD_MAX_WIDTH)
    .h(cardHeight(p))
    .overflow_hidden()
    .bg(t.panelBg)
    .border(RULE.hairline)
    .border_color(active ? t.cyan : (need?.border ?? t.hairline))
    .when(visible, (el) =>
      onPressClick(
        el.cursor_pointer().hover((s) => s.bg(t.hoverBg)),
        `agent-tile-${planet.id}`,
        (_ev, cx) => p.navigate(planet.id, true, cx),
        { stopPropagation: false },
      ),
    )
    .child(
      still(
        'tile-name',
        [
          name,
          software,
          planet.software,
          brand.icon,
          brand.label,
          brand.providerIcon,
          active,
          narrow,
        ],
        () =>
          v_flex()
            .flex_none()
            .h(TILE_SLOT.header)
            .px(SPACE.s12)
            .pt(SPACE.s8)
            .gap(SPACE.s3)
            .child(
              div()
                .h(TILE_SLOT.name)
                .line_height(`${TILE_SLOT.name}px`)
                .text_size(TEXT_SIZE.titleSm)
                .text_color(active ? t.cyan : t.text)
                .truncate()
                .child(name),
            )
            .child(
              h_flex()
                .h(TILE_SLOT.software)
                .items_center()
                .gap(SPACE.s6)
                .text_size(TEXT_SIZE.caption)
                .text_color(t.textMuted)
                .child(providerMark(planet, brand))
                .when(!narrow && brand.provider !== 'unknown', (el) =>
                  el.child(
                    image(brand.icon).size(SPACE.s18).flex_none().accessibility_label(brand.label),
                  ),
                )
                .child(div().min_w(SPACE.s0).truncate().child(software)),
            )
            .when(visible, (el) => el.tooltip(`${name}\n${software}`)),
      ),
    )
    .child(
      h_flex()
        .flex_none()
        .h(TILE_SLOT.orbit)
        .items_center()
        .justify_between()
        .px(SPACE.s8)
        .when(!narrow, (el) => el.child(info))
        .child(renderOrbit(p, planet, moons, visible, world?.path, world?.motion))
        .child(stack),
    )
    .when(!off, (el) =>
      el.child(
        still('tile-usage', [usageKey(planet), peak?.peak, peak?.highest?.label], () =>
          div()
            .flex_none()
            .h(TILE_SLOT.usage)
            .line_height(`${TILE_SLOT.usageLine}px`)
            .px(SPACE.s10)
            .child(agentUsage(t, planet, peak)),
        ),
      ),
    )
    .when(!!p.flow && !narrow, (el) =>
      el.child(visible && p.flow ? p.flow(planet, 'card') : div().h(FLOW_SLOT.card).flex_none()),
    )
    .when(narrow, (el) =>
      el.child(
        h_flex()
          .flex_none()
          .h(tileInfoHeight(off))
          .w_full()
          .items_start()
          .justify_center()
          .child(info),
      ),
    )
    .child(waiting ? footer() : still('tile-state', [status, state, planet.systemName], footer));
}

/** More moons than fit. Inside a scrolling page the stack takes the wheel until its own end. */
function moonStack(
  p: StripProps,
  id: string,
  itemZones: NativeElement[],
  height: number,
): NativeElement {
  const handle = p.stackHandle?.(id);
  const area = scrollArea({
    id: `agent-stack-${id}`,
    width: SIDE,
    height: FRAME,
    align: 'center',
    gap: SPACE.s2,
    handle,
    itemZones,
  });
  if (!handle) return area;
  return div()
    .on_scroll_wheel((event, cx) => {
      const { y } = handle.offset();
      if (event.delta.y < 0 ? y < height - FRAME : y > 0) cx.stop_propagation();
    })
    .child(area);
}

// Preserve the native track for adjacent steps and reversals. A distant jump,
// resize, or second rapid step can outrun the one-card buffer, so start a fresh
// track already at its destination instead of sliding through empty space.
function trackId(owner: object, first: number, stride: number): string {
  const prior = tracks.get(owner);
  const now = Date.now();
  const delta = first - (prior?.first ?? first);
  const direction = Math.sign(delta);
  const reset =
    prior &&
    (prior.stride !== stride ||
      Math.abs(delta) > 1 ||
      (delta !== 0 && direction === prior.direction && now - prior.started < SLIDE_MS));
  const revision = (prior?.revision ?? 0) + (reset ? 1 : 0);
  if (!prior || reset || delta !== 0) {
    tracks.set(owner, { first, stride, revision, direction: reset ? 0 : direction, started: now });
  }
  return `agent-strip-track-${revision}`;
}

/** The readings of one agent as text; a new snapshot brings new objects with equal numbers. */
function usageKey(body: Body): string {
  return JSON.stringify([body.contextUsed, body.contextCapacity, body.rates]);
}

function metric(
  t: UiTokens,
  visible: boolean,
  icon: string,
  value: string | null,
  color: Color,
  label: string,
): NativeElement {
  return h_flex()
    .w(SIDE)
    .justify_end()
    .gap(SPACE.s4)
    .text_size(TEXT_SIZE.caption)
    .when(visible, (el) => el.tooltip(`${label}: ${value ?? 'Not reported'}`))
    .text_color(value === null ? t.textDim : color)
    .child(value ?? '–')
    .child(
      svg(icon)
        .size(ICON_SIZE.sm)
        .flex_none()
        .text_color(value === null ? t.textDim : color),
    );
}

function renderOrbit(
  p: StripProps,
  planet: Body,
  moons: readonly Body[],
  visible: boolean,
  path: string | undefined,
  motion?:
    | undefined
    | { path?: string | undefined; pending: string[]; loaded: (path: string) => void },
): NativeElement {
  const size = Math.round(72 * modelScale(planet));

  return h_flex()
    .relative()
    .size(FRAME)
    .flex_none()
    .items_center()
    .justify_center()
    .when(moons.length > 0, (el) =>
      el.child(
        svg(ART.orbit)
          .size(FRAME)
          .absolute()
          .left(SPACE.s0)
          .top(SPACE.s0)
          .text_color(p.t.cyanMuted),
      ),
    )
    .child(
      path
        ? image(path)
            .size(size)
            .when(visible, (el) => el.accessibility_label(bodyWords(planet)))
        : image(agentIdentity(planet).icon)
            .size(size)
            .when(visible, (el) => el.accessibility_label('Planet unavailable')),
    )
    .when(path !== undefined, (el) =>
      el.child(
        image(motion?.path ?? path ?? '')
          .id(`agent-turning-disc-${planet.id}`)
          .absolute()
          .top((FRAME - size) / 2)
          .left((FRAME - size) / 2)
          .size(size)
          .opacity(motion?.path ? 1 : 0)
          .transition('opacity', { duration: 180, easing: 'ease-out' }),
      ),
    )
    .children(
      (motion?.pending ?? []).map((pending) =>
        div()
          .id(`agent-preload-${planet.id}-${pending}`)
          .absolute()
          .top(30)
          .left(30)
          .on_size_change((sz) => {
            if (sz.width > 0) motion?.loaded(pending);
          })
          .child(image(pending))
          .opacity(PRELOAD_OPACITY),
      ),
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
        const period = moonPeriod(moon, !visible || p.reducedMotion);
        return period === null ? marker : marker.spin(period);
      }),
    );
}

/** An agent that needs a person is found by its edge: its held place no longer says so. */
function needLook(t: UiTokens, b: Body): { border: Color; fill: Color } | null {
  switch (b.status) {
    case 'blocked':
      return { border: t.blocked, fill: t.blockedFill };
    case 'error':
      return { border: t.error, fill: t.errorFill };
    default:
      return null;
  }
}

function isRunning(place: AgentPlace): boolean {
  return place.body !== null;
}

function cardHeight(p: StripProps): number {
  return tileHeight({
    width: p.canvasWidth,
    usageOff: p.index.usage === 'off',
    flow: p.flow ? FLOW_SLOT.card : 0,
  });
}

function colorFor(t: UiTokens, b: Body): Color {
  return b.status === 'unknown' ? t.textDim : t[b.status];
}
