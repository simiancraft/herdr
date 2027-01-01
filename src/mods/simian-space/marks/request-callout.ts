import { h_flex } from 'gpui-base';
import { div, type NativeElement, svg } from 'gpui-kit';
import { ICONS } from '../model/assets.ts';
import { formatRequestDirectory } from '../model/format/path.ts';
import { formatReportedRequest } from '../model/format/request.ts';
import { STATUS_PRESENTATION } from '../model/presentation.ts';
import type { Body } from '../model/types.ts';
import { card } from '../ui/card.ts';
import { tailLine } from '../ui/text.ts';
import { HEADING_FONT, ICON_SIZE, SPACE, TEXT_SIZE, type UiTokens } from '../ui/tokens.ts';
import { requestKindBadge } from './request-kind-badge.ts';

/** What an agent that waits asks for: its kind, its words, and the directory it asks from. */
export function requestCallout(
  t: UiTokens,
  body: Pick<Body, 'id' | 'cwd' | 'blockedKind' | 'blockedRequest'>,
): NativeElement {
  const requestDir = formatRequestDirectory(body.cwd);
  const req = formatReportedRequest(body.blockedRequest);

  const itemZones: NativeElement[] = [
    h_flex()
      .w_full()
      .items_center()
      .justify_between()
      .gap(SPACE.s8)
      .child(
        h_flex()
          .items_center()
          .gap(SPACE.s6)
          .child(svg(ICONS.attention).size(ICON_SIZE.md).flex_none().text_color(t.blocked))
          .child(
            div()
              .text_size(TEXT_SIZE.compact)
              .font_semibold()
              .text_color(t.blocked)
              .child(STATUS_PRESENTATION.blocked.label),
          ),
      )
      .when(body.blockedKind !== null, (badgeEl) =>
        body.blockedKind !== null ? badgeEl.child(requestKindBadge(t, body.blockedKind)) : badgeEl,
      ),
    div()
      .font_family(HEADING_FONT)
      .text_size(TEXT_SIZE.subhead)
      .text_color(req.known ? t.text : t.textMuted)
      .child(req.text),
  ];

  if (requestDir !== null) {
    itemZones.push(
      tailLine(t, requestDir, {
        id: `body-req-dir-${body.id}`,
        tooltip: body.cwd ?? '',
        size: TEXT_SIZE.compact,
        color: t.textDim,
      }),
    );
  }

  return card(t, {
    surface: 'tinted',
    tone: 'warning',
    accentBar: true,
    padding: 'compact',
    gap: 'sm',
    fullWidth: false,
    itemZones,
  });
}
