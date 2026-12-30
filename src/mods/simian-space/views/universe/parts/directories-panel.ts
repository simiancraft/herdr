import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { Body } from '../../../model/types.ts';
import { sectionEyebrow } from '../../../ui/eyebrow.ts';
import { tailLine } from '../../../ui/tail-line.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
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
        div().text_size(TEXT_SIZE.body).text_color(t.textDim).child('No directory reported'),
      ),
    )
    .child(
      h_flex()
        .w_full()
        .flex_wrap()
        .gap(SPACE.s8)
        .children(
          located.map((p) => {
            const trimmedPath = p.cwd?.trim() ?? '';
            return v_flex()
              .id(`directory-${p.id}`)
              .min_w(SPACE.s0)
              .w(DIRECTORY_TILE_W_PX)
              .flex_grow(1)
              .gap(SPACE.s4)
              .px(SPACE.s10)
              .py(SPACE.s8)
              .bg(t.panelBg)
              .border(RULE.hairline)
              .border_color(t.hairline)
              .cursor_pointer()
              .hover((st) => st.bg(t.hoverBg).border_color(t.cyan))
              .tooltip([p.cwd ?? '', p.branch].filter(Boolean).join(' · '))
              .on_click((_e, cx) => handlers.onSelectPlanet(p.id, cx))
              .child(
                div()
                  .text_size(TEXT_SIZE.body)
                  .text_color(t.cyanMuted)
                  .truncate()
                  .child([p.address, p.branch].filter(Boolean).join(' · ')),
              )
              .child(
                trimmedPath.length > 0
                  ? tailLine(t, trimmedPath, { size: TEXT_SIZE.lead, color: t.text })
                  : div()
                      .text_size(TEXT_SIZE.lead)
                      .text_color(t.text)
                      .truncate()
                      .child('Directory unavailable'),
              );
          }),
        ),
    );
}
