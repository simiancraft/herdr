/**
 * About section inside Settings (`views/settings/sections/about.ts`).
 * Renders the Simian Space credits, Simiancraft signature link, external links
 * (GitHub, X, and Ko-fi), keyboard focus destination readout, and inline launch
 * error alert as a page rather than a modal dialog.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import {
  ABOUT_BYLINE_BRAND,
  ABOUT_BYLINE_PREFIX,
  ABOUT_LINKS,
  ABOUT_TITLE,
  type AboutLinkSpec,
  type AboutOpenError,
  type AboutTargetId,
  findAboutLinkByMemberId,
} from '../../../model/about.ts';
import { alert } from '../../../ui/alert.ts';
import { displayTitle } from '../../../ui/display-title.ts';
import { applyKeyboardFocusMark } from '../../../ui/focus.ts';
import { panel } from '../../../ui/panel.ts';
import { scrollArea } from '../../../ui/scroll-area.ts';
import { separator } from '../../../ui/separator.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { CONTROL, HEADING_FONT, ICON_SIZE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';

const ABOUT_PAGE_MAX_W = 560;
const SHOW_DETAIL_MIN_W = 360;
const EXTERNAL_ARROW = '↗';

export interface SettingsAboutSectionProps {
  readonly t: UiTokens;
  readonly canvasWidth: number;
  readonly narrowWindow: boolean;
  readonly focusedMemberId: string | null;
  readonly openError: AboutOpenError | null;
  readonly launchAvailable?: boolean;
  readonly onOpenLink: (targetId: AboutTargetId, cx: Context) => void;
}

/** Renders the About Simian Space page inside Settings. */
export function renderSettingsAboutSection(props: SettingsAboutSectionProps): NativeElement {
  const { t, canvasWidth, narrowWindow, focusedMemberId, openError } = props;
  const launchAvailable = props.launchAvailable !== false;
  const showRowDetail = canvasWidth >= SHOW_DETAIL_MIN_W;
  const signatureLink = ABOUT_LINKS[0] as AboutLinkSpec;
  const secondaryLinks = ABOUT_LINKS.slice(1);
  const focusedLink = findAboutLinkByMemberId(focusedMemberId);

  const bodyZone = v_flex()
    .w_full()
    .gap(SPACE.s4)
    .child(renderSignatureRow(props, signatureLink, launchAvailable))
    .child(div().w_full().py(SPACE.s4).child(separator(t)))
    .child(
      v_flex()
        .w_full()
        .children(
          secondaryLinks.map((link) => renderLinkRow(props, link, launchAvailable, showRowDetail)),
        ),
    );

  if (focusedLink !== null) {
    bodyZone.child(
      div()
        .id('about-focus-destination')
        .w_full()
        .pt(SPACE.s6)
        .px(SPACE.s8)
        .text_size(TEXT_SIZE.caption)
        .text_color(t.textMuted)
        .truncate()
        .child(focusedLink.url),
    );
  }

  if (openError !== null) {
    bodyZone.child(
      div()
        .w_full()
        .pt(SPACE.s6)
        .child(
          alert(t, {
            id: 'about-open-error',
            tone: 'danger',
            variant: 'strip',
            contentZone: v_flex()
              .flex_1()
              .min_w(SPACE.s0)
              .gap(SPACE.s2)
              .child(
                div()
                  .whitespace_normal()
                  .text_size(TEXT_SIZE.compact)
                  .text_color(t.error)
                  .child(openError.message),
              )
              .child(
                div()
                  .whitespace_normal()
                  .text_size(TEXT_SIZE.caption)
                  .text_color(t.textMuted)
                  .child(openError.url),
              ),
          }),
        ),
    );
  }

  const pageCard = div()
    .id('settings-about-section')
    .w_full()
    .max_w(ABOUT_PAGE_MAX_W)
    .child(
      panel(t, {
        surface: 'dense',
        padding: 'lg',
        gap: 'md',
        headerZone: displayTitle(ABOUT_TITLE, 14, t.text).id('settings-about-title'),
        contentZone: bodyZone,
      }),
    );

  return scrollArea({
    id: 'settings-about-scroll',
    fullHeight: true,
    padding: narrowWindow ? SPACE.s12 : SPACE.s20,
    gap: SPACE.s12,
    itemZones: [v_flex().w_full().child(pageCard)],
  });
}

function renderSignatureRow(
  props: SettingsAboutSectionProps,
  link: AboutLinkSpec,
  launchAvailable: boolean,
): NativeElement {
  const { t, focusedMemberId } = props;
  const siteText = launchAvailable ? (link.detail ?? link.url) : link.url;
  const bylineZone = h_flex()
    .flex_wrap()
    .items_baseline()
    .font_family(HEADING_FONT)
    .text_size(TEXT_SIZE.lead)
    .child(div().text_color(t.textMuted).child(ABOUT_BYLINE_PREFIX))
    .child(div().text_color(t.text).font_medium().child(ABOUT_BYLINE_BRAND));

  const siteLine = h_flex()
    .w_full()
    .items_center()
    .justify_between()
    .gap(SPACE.s8)
    .child(
      div()
        .flex_1()
        .min_w(SPACE.s0)
        .text_size(TEXT_SIZE.body)
        .text_color(t.textMuted)
        .truncate()
        .child(siteText),
    );

  if (launchAvailable) {
    siteLine.child(div().flex_none().text_size(TEXT_SIZE.body).child(EXTERNAL_ARROW));
  }

  const row = h_flex()
    .id(link.id)
    .w_full()
    .min_h(CONTROL.dialogSignatureMinH)
    .px(SPACE.s8)
    .py(SPACE.s8)
    .gap(SPACE.s10)
    .items_center()
    .text_color(t.textMuted)
    .child(
      h_flex()
        .w(CONTROL.dialogLogoSize)
        .h(CONTROL.dialogLogoSize)
        .flex_none()
        .items_center()
        .justify_center()
        .child(svg(link.icon).size(CONTROL.dialogLogoSize).flex_none().text_color(t.text)),
    )
    .child(v_flex().flex_1().min_w(SPACE.s0).gap(SPACE.s4).child(bylineZone).child(siteLine));

  attachLinkBehavior(row, t, link, launchAvailable, props.onOpenLink);
  return applyKeyboardFocusMark(row, t, focusedMemberId === link.id, 'link');
}

function renderLinkRow(
  props: SettingsAboutSectionProps,
  link: AboutLinkSpec,
  launchAvailable: boolean,
  showRowDetail: boolean,
): NativeElement {
  const { t, focusedMemberId } = props;
  const detailText = launchAvailable ? (showRowDetail ? link.detail : null) : link.url;

  const row = h_flex()
    .id(link.id)
    .w_full()
    .h(CONTROL.dialogRowH)
    .px(SPACE.s8)
    .gap(SPACE.s10)
    .items_center()
    .text_color(t.textMuted)
    .child(
      h_flex()
        .w(CONTROL.dialogLogoSize)
        .flex_none()
        .items_center()
        .justify_center()
        .child(svg(link.icon).size(ICON_SIZE.xl).flex_none().text_color(t.textMuted)),
    )
    .child(
      div()
        .flex_none()
        .font_family(HEADING_FONT)
        .text_size(TEXT_SIZE.lead)
        .text_color(t.text)
        .child(link.label),
    );

  if (detailText !== null) {
    row.child(
      div()
        .flex_1()
        .min_w(SPACE.s0)
        .flex()
        .justify_end()
        .text_size(TEXT_SIZE.body)
        .text_color(t.textMuted)
        .truncate()
        .child(detailText),
    );
  } else {
    row.child(div().flex_1().min_w(SPACE.s0));
  }

  if (launchAvailable) {
    row.child(div().flex_none().text_size(TEXT_SIZE.body).child(EXTERNAL_ARROW));
  }

  attachLinkBehavior(row, t, link, launchAvailable, props.onOpenLink);
  return applyKeyboardFocusMark(row, t, focusedMemberId === link.id, 'link');
}

function attachLinkBehavior(
  row: NativeElement,
  t: UiTokens,
  link: AboutLinkSpec,
  launchAvailable: boolean,
  onOpenLink: (targetId: AboutTargetId, cx: Context) => void,
): void {
  row.tooltip(link.url);
  if (!launchAvailable) return;
  row
    .cursor_pointer()
    .hover((s) => s.bg(t.hoverBg).text_color(t.cyan).underline())
    .active((s) => s.bg(t.pressBg))
    .on_mouse_down('left', stopPointer)
    .on_click((_event, cx) => {
      cx.stop_propagation();
      onOpenLink(link.id, cx);
    });
}

function stopPointer(_event: unknown, cx: Context): void {
  cx.stop_propagation();
}
