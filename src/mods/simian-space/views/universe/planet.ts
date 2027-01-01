import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { HEADING_FONT } from '../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { closeOrbit } from '../../bodies/close-orbit.ts';
import { planetVisual } from '../../bodies/planet-visual.ts';
import { ICONS } from '../../model/assets.ts';
import {
  formatLocation,
  formatPlanetCardTask,
  formatSoftwareLine,
} from '../../model/format/agent.ts';
import { ROLE_ICON } from '../../model/presentation.ts';
import { areAllHostsUnavailable, isHostUnavailable } from '../../model/select/availability.ts';
import { hasWaitingInSubtree, summarizeHelpersBelow } from '../../model/select/subtree.ts';
import { button } from '../../ui/button.ts';
import { emptyState } from '../../ui/empty.ts';
import { iconWord } from '../../ui/icon-word.ts';
import { scrollArea } from '../../ui/scroll-area.ts';
import { SPACE, TEXT_SIZE } from '../../ui/tokens.ts';
import {
  helperLinks,
  renderPeerMetricsPlate,
  renderStateBadge,
  renderTerminalActions,
} from './parts/peer-card.ts';
import { renderDirectMoonsSection, renderParentJumpLink } from './parts/planet-moons.ts';
import type { UniverseCanvasProps } from './types.ts';

const ZOOM_FRAME_MIN_PX = 220;
const ZOOM_FRAME_MAX_PX = 820;
const ZOOM_FRAME_WIDTH_SHARE = 0.76;
const ZOOM_FRAME_CHROME_H_PX = 210;

/** Zoomed Planet and Moon view: enlarged subject continues cleanly across the canvas behind the right inspector. */
export function renderPlanetScale(props: UniverseCanvasProps): NativeElement {
  const { t, index, planetId, reducedMotion, nowMs, handlers } = props;
  const planet = planetId !== null ? index.bodyById.get(planetId) : undefined;
  if (!planet) {
    return v_flex()
      .size_full()
      .items_center()
      .justify_center()
      .child(
        emptyState(t, {
          variant: 'inline',
          tone: 'muted',
          size: 'md',
          description: 'No planet selected.',
        }),
      );
  }

  const moons = index.moonsByParent.get(planet.id) ?? [];
  const helperSubtree = summarizeHelpersBelow(planet.id, index);
  const parent = planet.parentId !== null ? (index.bodyById.get(planet.parentId) ?? null) : null;
  const placedSystem = index.systemById.get(planet.systemId) ?? null;
  const softwareSubtitle = planet.account
    ? `${formatSoftwareLine(planet)} · ${planet.account}`
    : formatSoftwareLine(planet);

  const plateWidth = Math.max(1, Math.min(490, props.canvasWidth - 54));
  const itemZones: NativeElement[] = [
    v_flex()
      .items_center()
      .gap(SPACE.s4)
      .child(
        div()
          .font_family(HEADING_FONT)
          .text_size(TEXT_SIZE.displayLg)
          .font_semibold()
          .text_color(t.text)
          .child(iconWord({ ...ROLE_ICON[planet.role], word: planet.label, color: t.text })),
      )
      .child(
        h_flex()
          .items_center()
          .gap(SPACE.s6)
          .child(
            renderStateBadge(t, planet, {
              compactCard: props.canvasWidth < 440,
              hostUnavailable: isHostUnavailable(planet, index),
              nowMs,
            }),
          )
          .child(div().text_size(TEXT_SIZE.bodyLg).text_color(t.textMuted).child(softwareSubtitle)),
      )
      .child(
        div()
          .text_size(TEXT_SIZE.body)
          .text_color(t.textDim)
          .child(formatLocation(planet, placedSystem)),
      ),
    v_flex()
      .w(plateWidth)
      .gap(SPACE.s6)
      .child(
        renderPeerMetricsPlate(t, planet, null, {
          compactCard: props.canvasWidth < 440,
          width: plateWidth,
          reserveModelSlot: false,
          scan: props.scan,
          usage: props.snapshot.usage,
        }),
      )
      .child(
        div()
          .text_color(t.text)
          .text_size(TEXT_SIZE.body)
          .truncate()
          .child(formatPlanetCardTask(planet).text),
      ),
    renderTerminalActions(t, planet, props).children(
      props.selection.kind === 'none'
        ? [
            button(t, {
              id: 'planet-details',
              icon: ICONS.info,
              label: 'Inspect',
              tooltip: 'Inspect agent',
              tone: 'ghost',
              size: 'xs',
              onClick: (cx) => handlers.onSelectPlanet(planet.id, cx),
            }),
          ]
        : [],
    ),
    ...helperLinks(
      t,
      planet,
      helperSubtree.blocked.filter((m) => !isHostUnavailable(m, index)),
      index.attention.failed.filter(
        (m) => m.parentId === planet.id && !isHostUnavailable(m, index),
      ),
      handlers,
    ),
    props.pictures
      ? closeOrbit(
          t,
          planet,
          moons,
          Math.max(120, Math.min(600, props.canvasWidth - 70, props.canvasHeight - 350)),
          props.pictures,
          (id, cx) => handlers.onClickPlanet(id, 1, cx),
          'zoom',
          handlers.onZoomPlanet,
        )
      : planetVisual(t, planet, {
          scale: 'zoom',
          frameSize: Math.max(
            ZOOM_FRAME_MIN_PX,
            Math.min(
              ZOOM_FRAME_MAX_PX,
              props.canvasWidth * ZOOM_FRAME_WIDTH_SHARE,
              props.canvasHeight - ZOOM_FRAME_CHROME_H_PX,
            ),
          ),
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
  ];

  if (parent !== null) {
    itemZones.push(renderParentJumpLink(t, parent, handlers.onZoomPlanet));
  }
  if (moons.length > 0) {
    itemZones.push(
      renderDirectMoonsSection({
        t,
        moons,
        selection: props.selection,
        index,
        nowMs,
        onZoomPlanet: handlers.onZoomPlanet,
      }),
    );
  }

  return scrollArea({
    fill: true,
    align: 'center',
    padding: SPACE.s24,
    gap: SPACE.s18,
    itemZones,
  });
}
