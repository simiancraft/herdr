import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { planetVisual } from '../../bodies/planet.ts';
import { statusBadge } from '../../marks/status-badge.ts';
import {
  bodyLabel,
  formatLocation,
  formatMoonWaitingDescendants,
  formatSoftwareLine,
} from '../../model/format/agent.ts';
import { formatAgeLabel } from '../../model/format/time.ts';
import { areAllHostsUnavailable, isHostUnavailable } from '../../model/select/availability.ts';
import { hasWaitingInSubtree, summarizeHelpersBelow } from '../../model/select/subtree.ts';
import type { UniverseCanvasProps } from './layout.ts';

/** Zoomed Planet / Moon view: enlarged subject continues cleanly across the canvas behind the right inspector. */
export function renderPlanetScale(props: UniverseCanvasProps): NativeElement {
  const { t, index, planetId, reducedMotion, nowMs, handlers } = props;
  const planet = planetId !== null ? index.bodyById.get(planetId) : undefined;
  if (!planet) {
    return v_flex()
      .size_full()
      .items_center()
      .justify_center()
      .child(div().text_size(14).text_color(t.textMuted).child('No planet selected.'));
  }

  const moons = index.moonsByParent.get(planet.id) ?? [];
  const helperSubtree = summarizeHelpersBelow(planet.id, index);
  const parent = planet.parentId !== null ? (index.bodyById.get(planet.parentId) ?? null) : null;
  const placedSystem = index.systemById.get(planet.systemId) ?? null;
  const softwareSubtitle = planet.account
    ? `${formatSoftwareLine(planet)} · ${planet.account}`
    : formatSoftwareLine(planet);

  return v_flex()
    .w_full()
    .flex_1()
    .min_h(0)
    .overflow_y_scrollbar()
    .items_center()
    .p(24)
    .gap(18)
    .child(
      v_flex()
        .items_center()
        .gap(4)
        .child(div().text_size(22).font_semibold().text_color(t.text).child(bodyLabel(planet)))
        .child(div().text_size(12.5).text_color(t.textMuted).child(softwareSubtitle))
        .child(
          div().text_size(12).text_color(t.textDim).child(formatLocation(planet, placedSystem)),
        ),
    )
    .child(
      planetVisual(t, planet, {
        scale: 'zoom',
        frameSize: Math.max(220, Math.min(820, props.canvasWidth * 0.76, props.canvasHeight - 210)),
        selected: true,
        reducedMotion,
        moons,
        blockedMoons: helperSubtree.blocked,
        blockedMoonsLastKnown: areAllHostsUnavailable(helperSubtree.blocked, index),
        isMoonWaiting: (moon) => hasWaitingInSubtree(moon, index),
        moonWaitingCount: (moon) => summarizeHelpersBelow(moon.id, index).blocked.length,
        totalMoons: helperSubtree.total,
        directMoons: helperSubtree.direct,
        selectedMoonId: props.selection.kind === 'body' ? props.selection.bodyId : null,
        onSelectMoon: (moonId, cx) => handlers.onZoomPlanet(moonId, cx),
      }),
    )
    .when(parent !== null, (el) =>
      el.child(
        h_flex()
          .id('jump-parent-planet')
          .px(10)
          .py(5)
          .gap(6)
          .bg(t.panelBg)
          .border(1)
          .border_color(t.borderStrong)
          .text_size(12)
          .text_color(t.cyanMuted)
          .cursor_pointer()
          .hover((s) => s.border_color(t.cyan).bg(t.cyanFill))
          .on_click((_e, cx) => {
            if (parent) handlers.onZoomPlanet(parent.id, cx);
          })
          .child(`Parent planet: ${parent?.label ?? ''} (${parent?.address ?? ''}) ->`),
      ),
    )
    .when(moons.length > 0, (el) =>
      el.child(
        v_flex()
          .items_center()
          .gap(6)
          .child(
            div()
              .text_size(11)
              .font_semibold()
              .text_color(t.textMuted)
              .child(`Direct moons (${moons.length})`),
          )
          .child(
            h_flex()
              .gap(10)
              .flex_wrap()
              .justify_center()
              .children(
                moons.map((m) => {
                  const moonSelected =
                    props.selection.kind === 'body' && props.selection.bodyId === m.id;
                  const waitingBelow = summarizeHelpersBelow(m.id, index).blocked.length;
                  const statusBorder =
                    m.status === 'error'
                      ? t.error
                      : hasWaitingInSubtree(m, index)
                        ? t.blocked
                        : m.status === 'working'
                          ? t.working
                          : t.hairline;
                  const badgeSuffix =
                    m.status === 'blocked' && m.sinceMs !== null
                      ? formatAgeLabel(m.sinceMs, nowMs, m.sinceSource)
                      : m.status === 'error'
                        ? (formatMoonWaitingDescendants(waitingBelow) ?? undefined)
                        : undefined;
                  return div()
                    .id(`orbit-moon-${m.id}`)
                    .p(2)
                    .border(2)
                    .border_color(moonSelected ? t.cyan : t.transparent)
                    .cursor_pointer()
                    .hover((s) => s.border_color(t.cyan))
                    .on_click((_e, cx) => handlers.onZoomPlanet(m.id, cx))
                    .child(
                      h_flex()
                        .px(10)
                        .py(6)
                        .gap(8)
                        .items_center()
                        .bg(moonSelected ? t.cyanFill : t.panelDenseBg)
                        .border(1)
                        .border_color(statusBorder)
                        .child(
                          div()
                            .text_size(12.5)
                            .font_semibold()
                            .text_color(t.text)
                            .child(bodyLabel(m)),
                        )
                        .child(
                          statusBadge(t, m.status, {
                            compact: true,
                            lastKnown: isHostUnavailable(m, index),
                            ...(badgeSuffix !== undefined ? { suffix: badgeSuffix } : {}),
                          }),
                        ),
                    );
                }),
              ),
          ),
      ),
    );
}
