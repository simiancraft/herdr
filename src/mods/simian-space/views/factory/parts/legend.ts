/**
 * Factory diagram footer legend and blueprint version bar.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { kindMark } from '../../../marks/kind-mark.ts';
import { ICONS } from '../../../model/assets.ts';
import { FACTORY_KIND_ORDER, ISSUE_KIND_PRESENTATION } from '../../../model/presentation.ts';
import type { Factory } from '../../../model/types.ts';
import { separator } from '../../../ui/separator.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { CONTROL, ICON_SIZE, RADIUS, SPACE, TEXT_SIZE, toneColor } from '../../../ui/tokens.ts';

/** Renders the hairline-separated legend and blueprint version footer bar. */
export function renderFactoryLegendBar(t: UiTokens, factory: Factory): NativeElement {
  return v_flex()
    .w_full()
    .bg(t.panelDenseBg)
    .px(SPACE.s10)
    .py(SPACE.s6)
    .gap(SPACE.s8)
    .child(separator(t))
    .child(
      h_flex()
        .w_full()
        .flex_wrap()
        .items_center()
        .justify_between()
        .gap(SPACE.s10)
        .child(renderFactoryLegend(t))
        .child(
          div()
            .text_size(TEXT_SIZE.caption)
            .text_color(factory.blueprintMismatchNote !== null ? t.decision : t.textDim)
            .max_w_full()
            .whitespace_normal()
            .child(factory.blueprintMismatchNote ?? factory.blueprintVersion),
        ),
    );
}

function renderFactoryLegend(t: UiTokens): NativeElement {
  return h_flex()
    .flex_wrap()
    .items_center()
    .gap(SPACE.s10)
    .children(
      FACTORY_KIND_ORDER.map((kind) => {
        const meta = ISSUE_KIND_PRESENTATION[kind];
        return h_flex()
          .items_center()
          .gap(SPACE.s3)
          .child(kindMark(kind, toneColor(t, meta.tone), ICON_SIZE.xs))
          .child(
            div()
              .text_size(TEXT_SIZE.caption)
              .text_color(t.textDim)
              .child(meta.label.toLowerCase()),
          );
      }),
    )
    .child(
      h_flex()
        .items_center()
        .gap(SPACE.s3)
        .child(svg(ICONS.branch).size(ICON_SIZE.xs).flex_none().text_color(t.link))
        .child(div().text_size(TEXT_SIZE.caption).text_color(t.textDim).child('parent')),
    )
    .child(renderLegendSwatch(t.cardFlag, 'decision or dead letter'))
    .child(renderLegendSwatch(t.discrepancy, 'discrepancy'));
}

function renderLegendSwatch(color: Color, label: string): NativeElement {
  return h_flex()
    .items_center()
    .gap(SPACE.s4)
    .child(
      div()
        .w(CONTROL.swatchSize)
        .h(CONTROL.swatchSize)
        .rounded(RADIUS.swatch)
        .flex_none()
        .bg(color),
    )
    .child(div().text_size(TEXT_SIZE.caption).text_color(color).child(label));
}
