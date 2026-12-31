import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import type { Body } from '../../../model/types.ts';
import { card } from '../../../ui/card.ts';
import { emptyState } from '../../../ui/empty.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { tailLine } from '../../../ui/text.ts';
import { SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import type { UniverseViewHandlers } from '../types.ts';

const DIRECTORY_TILE_W_PX = 244;

/** Renders the reported working directories strip below the System peer grid. */
export function renderDirectories(
  t: UiTokens,
  peers: readonly Body[],
  handlers: UniverseViewHandlers,
): NativeElement {
  const located = peers.filter((p) => p.cwd || p.branch);
  return v_flex()
    .w_full()
    .gap(SPACE.s7)
    .child(sectionEyebrow(t, 'Working directories', String(located.length)))
    .when(!located.length, (el) =>
      el.child(
        emptyState(t, {
          variant: 'inline',
          tone: 'dim',
          size: 'body',
          description: 'No directory reported',
        }),
      ),
    )
    .child(
      h_flex()
        .w_full()
        .flex_wrap()
        .gap(SPACE.s8)
        .children(located.map((peer) => renderDirectoryTile(t, peer, handlers))),
    );
}

function renderDirectoryTile(
  t: UiTokens,
  peer: Body,
  handlers: UniverseViewHandlers,
): NativeElement {
  const trimmedPath = peer.cwd?.trim() ?? '';
  return card(t, {
    id: `directory-${peer.id}`,
    surface: 'panel',
    fullWidth: false,
    minWidth: SPACE.s0,
    width: DIRECTORY_TILE_W_PX,
    grow: true,
    padding: 'tile',
    gap: 'xs',
    tooltip: [peer.cwd ?? '', peer.branch].filter(Boolean).join(' · '),
    onClick: (cx) => handlers.onSelectPlanet(peer.id, cx),
    headerZone: div()
      .text_size(TEXT_SIZE.body)
      .text_color(t.cyanMuted)
      .truncate()
      .child([peer.address, peer.branch].filter(Boolean).join(' · ')),
    contentZone:
      trimmedPath.length > 0
        ? tailLine(t, trimmedPath, { size: TEXT_SIZE.lead, color: t.text })
        : div()
            .font_family(HEADING_FONT)
            .text_size(TEXT_SIZE.lead)
            .text_color(t.text)
            .truncate()
            .child('Directory unavailable'),
  });
}
