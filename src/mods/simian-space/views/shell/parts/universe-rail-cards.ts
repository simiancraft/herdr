import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
/** Contextual Universe left-rail cards: cold-start jump, board setup, planet peer stepper, and legend. */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { bodyLabel, formatRoleHeading, formatSoftwareLine } from '../../../model/format/agent.ts';
import type { resolveColdStartSystem } from '../../../model/select/selection.ts';
import type { SnapshotIndex } from '../../../model/select/snapshot-index.ts';
import type { Body, UniverseScale } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { card } from '../../../ui/card.ts';
import { panel } from '../../../ui/panel.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { separator } from '../../../ui/separator.ts';
import { SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import type { ShellHandlers } from '../types.ts';

/** Renders the clickable cold-start shortcut card for the active or default system. */
export function renderColdStartCard(
  t: UiTokens,
  coldStartSystem: NonNullable<ReturnType<typeof resolveColdStartSystem>>,
  narrowWindow: boolean,
  focusedId: string | null,
  handlers: ShellHandlers,
): NativeElement {
  return card(t, {
    id: 'current-system',
    fullWidth: false,
    surface: 'panel',
    tone: 'neutral',
    padding: narrowWindow ? 'compact' : 'md',
    gap: 'tiny',
    focused: focusedId === 'current-system',
    headerZone: sectionEyebrow(t, coldStartSystem.heading),
    contentZone: div()
      .font_family(HEADING_FONT)
      .text_size(TEXT_SIZE.leadLg)
      .font_medium()
      .text_color(t.text)
      .truncate()
      .child(coldStartSystem.system.name),
    itemZones: [
      div()
        .text_size(TEXT_SIZE.compact)
        .text_color(t.textDim)
        .truncate()
        .child(coldStartSystem.machineName),
    ],
    footerZone: div()
      .pt(SPACE.s1)
      .text_size(TEXT_SIZE.body)
      .text_color(t.link)
      .child('Open system  →'),
    onClick: (cx) => handlers.onCrumbSystem(coldStartSystem.system.id, cx),
  });
}

/** Renders the clickable Factory board setup card shown when no board is configured yet. */
export function renderBoardSetupCard(
  t: UiTokens,
  narrowWindow: boolean,
  focusedId: string | null,
  handlers: ShellHandlers,
  stats?: { count: number; moving: number },
): NativeElement {
  return card(t, {
    id: 'rail-board-setup',
    fullWidth: false,
    surface: 'panel',
    tone: 'neutral',
    padding: narrowWindow ? 'compact' : 'md',
    gap: 'tiny',
    focused: focusedId === 'rail-board-setup',
    headerZone: sectionEyebrow(t, 'Factories'),
    contentZone: div()
      .text_size(TEXT_SIZE.bodyLg)
      .font_medium()
      .text_color(t.link)
      .child(stats ? `${stats.count} registered  →` : 'No factories yet,'),
    footerZone: div()
      .text_size(TEXT_SIZE.caption)
      .text_color(stats ? t.textDim : t.link)
      .truncate()
      .child(stats ? `${stats.moving} moving` : 'add one  →'),
    onClick: (cx) => (stats ? handlers.onSelectTab('factories', cx) : handlers.onAddFactory(cx)),
  });
}

/** Selects the lower Universe rail card: zoomed planet peer controls or the status legend. */
export function renderUniverseRailCard(
  t: UiTokens,
  index: SnapshotIndex,
  scale: UniverseScale,
  planetId: string | null,
  hasUnknownStatus: boolean,
  focusedId: string | null,
  handlers: ShellHandlers,
): NativeElement {
  const activePlanet = planetId !== null ? (index.bodyById.get(planetId) ?? null) : null;
  if (scale === 'planet' && activePlanet) {
    return renderPlanetPeerCard(t, activePlanet, focusedId, handlers);
  }
  return renderUniverseLegendCard(t, hasUnknownStatus);
}

export function renderLegendSummary(t: UiTokens, unknown: boolean): NativeElement {
  return v_flex().gap(SPACE.s4).children(legendRows(t, unknown));
}

/** Renders the zoomed planet identity card with previous/next peer step controls. */
function renderPlanetPeerCard(
  t: UiTokens,
  activePlanet: Body,
  focusedId: string | null,
  handlers: ShellHandlers,
): NativeElement {
  return panel(t, {
    surface: 'panel',
    padding: 'md',
    gap: 'md',
    headerZone: sectionEyebrow(t, formatRoleHeading(activePlanet.role)),
    contentZone: v_flex()
      .gap(SPACE.s3)
      .child(
        div()
          .font_family(HEADING_FONT)
          .text_size(TEXT_SIZE.subhead)
          .font_semibold()
          .text_color(t.text)
          .truncate()
          .child(bodyLabel(activePlanet)),
      )
      .child(
        div()
          .text_size(TEXT_SIZE.body)
          .text_color(t.textMuted)
          .truncate()
          .child(formatSoftwareLine(activePlanet)),
      ),
    itemZones: [separator(t)],
    footerZone: h_flex()
      .w_full()
      .gap(SPACE.s6)
      .child(
        button(t, {
          id: 'rail-peer-prev',
          label: 'Prev',
          tone: 'ghost',
          size: 'toolbar-plain',
          layout: 'fill',
          focused: focusedId === 'rail-peer-prev',
          onClick: (cx) => handlers.onPeerPrev(cx),
        }),
      )
      .child(
        button(t, {
          id: 'rail-peer-next',
          label: 'Next',
          tone: 'ghost',
          size: 'toolbar-plain',
          layout: 'fill',
          focused: focusedId === 'rail-peer-next',
          onClick: (cx) => handlers.onPeerNext(cx),
        }),
      ),
  });
}

/** Renders the Universe status signal legend and interaction hint. */
function renderUniverseLegendCard(t: UiTokens, hasUnknownStatus: boolean): NativeElement {
  return panel(t, {
    surface: 'panel',
    padding: 'md',
    gap: 'snug',
    headerZone: sectionEyebrow(t, 'Legend & Signals'),
    itemZones: [...legendRows(t, hasUnknownStatus), separator(t)],
    footerZone: div()
      .text_size(TEXT_SIZE.compact)
      .text_color(t.textDim)
      .child('Click to inspect or double-click to zoom.'),
  });
}
function legendRows(t: UiTokens, hasUnknownStatus: boolean) {
  const legendItems: NativeElement[] = [
    div().text_size(TEXT_SIZE.body).text_color(t.working).child('◈ Working'),
    div().text_size(TEXT_SIZE.body).text_color(t.blocked).child('! Waiting for you'),
    div().text_size(TEXT_SIZE.body).text_color(t.done).child('● Finished · unseen result'),
  ];
  if (hasUnknownStatus) {
    legendItems.push(
      div().text_size(TEXT_SIZE.body).text_color(t.textDim).child('? Unknown status'),
    );
  }
  legendItems.push(
    div()
      .text_size(TEXT_SIZE.body)
      .text_color(t.textDim)
      .child('☾ Moon · child agent\nColor · provider / model\nClouds · context used'),
  );
  return legendItems;
}
