import { h_flex, type ScrollHandle, v_flex } from 'gpui-base';
import { type Context, div, type NativeElement } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import type { SystemPictures } from '../../../bodies/close-orbit.ts';
import { contextMeter } from '../../../marks/context-meter.ts';
import { requestCallout } from '../../../marks/request-callout.ts';
import { actionTooltip, type BodyActionSet } from '../../../model/actions.ts';
import { ICONS } from '../../../model/assets.ts';
import {
  bodyWords,
  describeBodyLocation,
  formatLocation,
  formatPlanetCardTask,
  formatSoftwareLine,
  hasTokenRate,
} from '../../../model/format/agent.ts';
import { usageText } from '../../../model/format/usage.ts';
import { ROLE_ICON } from '../../../model/presentation.ts';
import { isHostUnavailable } from '../../../model/select/availability.ts';
import { peersOf } from '../../../model/select/planet-steps.ts';
import type { SnapshotIndex } from '../../../model/select/snapshot-index.ts';
import { hasWaitingInSubtree } from '../../../model/select/subtree.ts';
import type { Body } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { iconWord } from '../../../ui/icon-word.ts';
import { scrollArea } from '../../../ui/scroll-area.ts';
import { ICON_SIZE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import { renderStateBadge } from '../parts/state-badge.ts';
import { FACT_GAP, FACT_H, factRooms, type PlanetLayout } from './layout.ts';
import { renderMoonList } from './moon-list.ts';

export interface PlanetFactsProps {
  readonly t: UiTokens;
  readonly planet: Body;
  readonly root: Body;
  readonly ended: string | undefined;
  readonly onClick: (bodyId: string, count: number, cx: Context) => void;
  readonly onReturn: (cx: Context) => void;
  readonly moons: readonly Body[];
  readonly index: SnapshotIndex;
  readonly usage: 'off' | 'on';
  readonly nowMs: number;
  readonly layout: PlanetLayout;
  readonly pictures: SystemPictures | undefined;
  readonly actions: BodyActionSet;
  /** What the keyboard is on. */
  readonly focusedId?: string | null | undefined;
  readonly moonRows?: ScrollHandle | undefined;
  readonly onTerminal: (planet: Body, cx: Context) => void;
  readonly onFocus: (planet: Body, cx: Context) => void;
  readonly onPin: (planet: Body, cx: Context) => void;
  readonly onZoom: (bodyId: string, cx: Context) => void;
}

/**
 * What one reads and does about the agent, beside its planet or under it. Every part keeps its
 * height, whatever it says; a long message scrolls in its place.
 */
export function renderPlanetFacts(props: PlanetFactsProps): NativeElement {
  const { layout } = props;
  const { root, planet, ended, t } = props;
  const rooms = factRooms(layout, hasWaitingInSubtree(root, props.index));
  const lastKnown = ended === undefined && isHostUnavailable(planet, props.index);
  const stateHeight = lastKnown ? FACT_H.lastKnown : FACT_H.state;
  const about =
    ended === undefined
      ? [
          renderPlace(props),
          renderName(props),
          ...(layout.stateAlone
            ? [renderSoftware(props), renderState(props, stateHeight)]
            : [
                h_flex()
                  .w_full()
                  .h(lastKnown ? stateHeight : FACT_H.software)
                  .flex_none()
                  .items_center()
                  .gap(SPACE.s8)
                  .child(renderSoftware(props).flex_1().min_w(SPACE.s0))
                  .child(renderState(props, stateHeight).w_auto()),
              ]),
          renderMessage(props, rooms.message),
        ]
      : [
          renderPlace(props),
          div()
            .id('planet-ended-moon')
            .w_full()
            .whitespace_normal()
            .text_color(t.text)
            .tooltip(ended)
            .child(ended),
        ];
  const numbers =
    ended === undefined ? [renderContext(props), renderTokens(props), renderActions(props)] : [];
  const moons = renderMoonList({
    ...props,
    planet: root,
    inspectedId: planet.id !== root.id ? planet.id : undefined,
    height: rooms.moons,
    rows: props.moonRows,
  });
  const box = h_flex()
    .id('planet-facts')
    .w(layout.factsWidth)
    .h(layout.factsHeight)
    .flex_none()
    .items_start()
    .justify_between();
  const column = (parts: readonly NativeElement[], hasState = false): NativeElement =>
    v_flex()
      .w(layout.columnWidth)
      .flex_none()
      .gap(hasState && lastKnown ? SPACE.s6 : FACT_GAP)
      .children([...parts]);
  return layout.columns === 2
    ? box.child(column(about, true)).child(column([...numbers, moons]))
    : box.child(column([...about, ...numbers, moons], true));
}

// A moon says whose it is and leads back there; a planet says which of its system it is.
function renderPlace(props: PlanetFactsProps): NativeElement {
  const { t, planet, index, onZoom } = props;
  const system = index.systemById.get(planet.systemId) ?? null;
  const inspecting = props.root.id !== planet.id;
  const parent =
    inspecting || props.ended !== undefined
      ? props.root
      : planet.parentId === null
        ? undefined
        : index.bodyById.get(planet.parentId);
  const peers = peersOf(index, planet.id);
  const at = peers.findIndex(({ id }) => id === planet.id) + 1;
  const count = props.ended === undefined && at > 0 ? `${at} of ${peers.length}` : null;
  const via =
    inspecting && planet.parentId !== null && planet.parentId !== props.root.id
      ? index.bodyById.get(planet.parentId)
      : undefined;
  const location = describeBodyLocation(planet, system);
  const host = location.separateHostMachine;
  const words = [
    via ? `via ${via.label}` : null,
    parent === undefined ? location.placedSystemName : null,
    host === null ? null : `on ${host}`,
    count,
  ].filter((part) => part !== null);
  const row = h_flex().w_full().h(FACT_H.place).flex_none().items_center().gap(SPACE.s8);
  if (parent !== undefined) {
    row.child(
      button(t, {
        id: 'jump-parent-planet',
        icon: ICONS.back,
        label: parent.label,
        tooltip: `Back to its planet: ${parent.label} (${parent.address})`,
        size: 'sm',
        focused: props.focusedId === 'jump-parent-planet',
        onClick: parent === props.root ? props.onReturn : (cx) => onZoom(parent.id, cx),
      })
        .max_w(props.layout.columnWidth * 0.44)
        .flex_none(),
    );
  }
  row.child(
    div()
      .id('planet-place')
      .flex_1()
      .min_w(SPACE.s0)
      .truncate()
      .text_size(TEXT_SIZE.body)
      .text_color(t.textMuted)
      .tooltip(
        via
          ? `Moon of ${via.label} · ${formatLocation(planet, system)}`
          : formatLocation(planet, system),
      )
      .child(words.join(' · ')),
  );
  if (inspecting)
    row.child(
      button(t, {
        id: 'planet-zoom',
        label: 'Zoom',
        size: 'sm',
        focused: props.focusedId === 'planet-zoom',
        tooltip: `Zoom into ${planet.label}`,
        onClick: (cx) => onZoom(planet.id, cx),
      }).flex_none(),
    );
  return row;
}

function renderName({ t, planet }: PlanetFactsProps): NativeElement {
  return div()
    .id('planet-name')
    .w_full()
    .h(FACT_H.name)
    .flex_none()
    .truncate()
    .font_family(HEADING_FONT)
    .text_size(TEXT_SIZE.displayLg)
    .font_semibold()
    .text_color(t.text)
    .tooltip(bodyWords(planet))
    .child(
      iconWord({
        ...ROLE_ICON[planet.role],
        word: planet.label,
        color: t.text,
        size: ICON_SIZE.lg,
      }),
    );
}

function renderSoftware({ t, planet }: PlanetFactsProps): NativeElement {
  const line = formatSoftwareLine(planet);
  return div()
    .id('planet-software')
    .w_full()
    .h(FACT_H.software)
    .flex_none()
    .truncate()
    .text_size(TEXT_SIZE.lead)
    .text_color(t.textMuted)
    .tooltip(line)
    .child(line);
}

function renderState({ t, planet, index, nowMs }: PlanetFactsProps, height: number): NativeElement {
  return h_flex()
    .id('planet-state')
    .w_full()
    .h(height)
    .flex_none()
    .items_center()
    .overflow_hidden()
    .child(
      renderStateBadge(t, planet, {
        compactCard: false,
        hostUnavailable: isHostUnavailable(planet, index),
        nowMs,
      }),
    );
}

// An agent that waits shows its whole request here; Terminal is where it is answered.
function renderMessage({ t, planet }: PlanetFactsProps, height: number): NativeElement {
  const task = formatPlanetCardTask(planet);
  const line = (text: string, quiet: boolean): NativeElement =>
    div()
      .w_full()
      .font_family(HEADING_FONT)
      .text_size(TEXT_SIZE.subhead)
      .text_color(quiet ? t.textDim : t.text)
      .child(text);
  const blocked = planet.status === 'blocked';
  const { currentTask } = planet;
  return scrollArea({
    id: `planet-message-${planet.id}`,
    height,
    gap: SPACE.s8,
    itemZones: blocked
      ? [
          requestCallout(t, planet),
          ...(currentTask !== null && currentTask !== planet.blockedRequest
            ? [line(currentTask, false)]
            : []),
        ]
      : [line(task.text, task.quiet)],
  });
}

function renderContext({ t, planet, usage }: PlanetFactsProps): NativeElement {
  return div()
    .id('planet-context')
    .w_full()
    .h(FACT_H.context)
    .flex_none()
    .tooltip(usageText(planet).context)
    .child(contextMeter(t, planet.contextUsed, planet.contextCapacity, false, usage));
}

function renderTokens({ t, planet, usage }: PlanetFactsProps): NativeElement {
  const { summary, tip } = usageText(planet);
  const lines =
    usage === 'off'
      ? ['Tokens need “Read session records”.', '']
      : [summary, hasTokenRate(planet) ? 'Mean of the last five minutes' : ''];
  return v_flex()
    .id('planet-tokens')
    .w_full()
    .h(FACT_H.tokens)
    .flex_none()
    .overflow_hidden()
    .text_size(TEXT_SIZE.body)
    .text_color(t.textMuted)
    .tooltip(tip)
    .children(lines.map((text) => div().w_full().truncate().child(text)));
}

function renderActions(props: PlanetFactsProps): NativeElement {
  const { t, planet, actions } = props;
  return h_flex()
    .id('planet-actions')
    .w_full()
    .h(FACT_H.actions)
    .flex_none()
    .gap(SPACE.s6)
    .child(
      button(t, {
        variant: 'action',
        id: `planet-terminal-${planet.id}`,
        icon: ICONS.terminal,
        label: 'Terminal',
        danger: planet.status === 'blocked',
        focused: props.focusedId === `planet-terminal-${planet.id}`,
        disabled: !actions.terminal.available,
        tooltip: actionTooltip(actions.terminal),
        onClick: (cx) => props.onTerminal(planet, cx),
      }),
    )
    .child(
      button(t, {
        variant: 'action',
        id: `planet-focus-${planet.id}`,
        icon: ICONS.focus,
        label: 'Focus',
        focused: props.focusedId === `planet-focus-${planet.id}`,
        disabled: !actions.focus.available,
        tooltip: actionTooltip(actions.focus),
        onClick: (cx) => props.onFocus(planet, cx),
      }),
    )
    .child(
      button(t, {
        variant: 'action',
        id: `planet-pin-${planet.id}`,
        icon: ICONS.pin,
        label: actions.pin.label,
        active: actions.pin.active,
        focused: props.focusedId === `planet-pin-${planet.id}`,
        disabled: !actions.pin.availability.available,
        tooltip: actionTooltip(actions.pin.availability),
        onClick: (cx) => props.onPin(planet, cx),
      }),
    );
}
