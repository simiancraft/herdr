import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import type { factoryHome } from '../../../model/factory/activity.ts';
/** Contextual Universe left-rail cards: cold-start jump, board setup, planet peer stepper, and legend. */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { ICONS } from '../../../model/assets.ts';
import { bodyLabel, formatRoleHeading, formatSoftwareLine } from '../../../model/format/agent.ts';
import { DOORS } from '../../../model/nav/way-in.ts';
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
    fullWidth: false,
    surface: 'panel',
    tone: 'neutral',
    padding: narrowWindow ? 'compact' : 'md',
    gap: 'tiny',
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
    footerZone: button(t, {
      id: 'current-system',
      size: 'compact',
      tone: 'accent',
      ...DOORS.system,
      focused: focusedId === 'current-system',
      onClick: (cx) => handlers.onCrumbSystem(coldStartSystem.system.id, cx),
    }),
  });
}

/** Shows the local factory register and any saved activity on Universe. */
export function renderBoardSetupCard(
  t: UiTokens,
  narrowWindow: boolean,
  focusedId: string | null,
  handlers: ShellHandlers,
  home: ReturnType<typeof factoryHome>,
): NativeElement {
  return card(t, {
    id: 'rail-board-setup',
    fixedHeight: narrowWindow ? 78 : 90,
    tooltip: home.hint,
    fullWidth: false,
    surface: 'panel',
    tone: 'neutral',
    padding: narrowWindow ? 'compact' : 'md',
    gap: 'tiny',
    focused: focusedId === 'rail-board-setup',
    headerZone: sectionEyebrow(t, 'Factories'),
    contentZone: div().text_size(TEXT_SIZE.bodyLg).text_color(t.link).child(home.line),
    footerZone: div()
      .text_size(TEXT_SIZE.caption)
      .text_color(home.settings ? t.link : t.textDim)
      .truncate()
      .child(home.detail),
    onClick: (cx) =>
      home.settings ? handlers.onAddFactory(cx) : handlers.onSelectTab('factories', cx),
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
          icon: ICONS.chevronLeft,
          label: 'Prev',
          tooltip: 'Previous peer',
          tone: 'ghost',
          size: 'toolbar',
          layout: 'fill',
          focused: focusedId === 'rail-peer-prev',
          onClick: (cx) => handlers.onPeerPrev(cx),
        }),
      )
      .child(
        button(t, {
          id: 'rail-peer-next',
          icon: ICONS.chevronRight,
          label: 'Next',
          tooltip: 'Next peer',
          tone: 'ghost',
          size: 'toolbar',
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
      .child('Click to inspect or double-click to go closer.'),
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
      .child(
        '☾ Moon · child agent\nColor · provider / model\nClouds · context used\nPlanet and moon speed · token use\nDashed orbit · rate unknown',
      ),
  );
  return legendItems;
}
