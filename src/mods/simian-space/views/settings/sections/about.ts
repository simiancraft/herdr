/**
 * About section inside Settings (`views/settings/sections/about.ts`).
 * Renders the Simian Space credits, Simiancraft signature link, external links
 * (GitHub, X, and Ko-fi), keyboard focus destination readout, and inline launch
 * error alert as a page rather than a modal dialog.
 */

import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, image, svg } from 'gpui-kit';
import { onPressClick } from '../../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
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
import { ART, ICONS } from '../../../model/assets.ts';
import { alert } from '../../../ui/alert.ts';
import { displayTitle } from '../../../ui/display-title.ts';
import { applyKeyboardFocusMark } from '../../../ui/focus.ts';
import { panel } from '../../../ui/panel.ts';
import { scrollArea } from '../../../ui/scroll-area.ts';
import { separator } from '../../../ui/separator.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { CONTROL, HEADING_FONT, ICON_SIZE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';

const ABOUT_PAGE_MAX_W = 620;
const SHOW_DETAIL_MIN_W = 360;

export interface SettingsAboutSectionProps {
  readonly scroll?: import('gpui-base').ScrollHandle | null | undefined;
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
    .child(separator(t))
    .children(
      secondaryLinks.map((link) => renderLinkRow(props, link, launchAvailable, showRowDetail)),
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

  const pageCard = panel(t, {
    surface: 'dense',
    id: 'settings-about-section',
    fullWidth: true,
    maxWidth: ABOUT_PAGE_MAX_W,
    padding: 'lg',
    gap: 'md',
    headerZone: v_flex()
      .w_full()
      .items_center()
      .gap(SPACE.s12)
      .py(SPACE.s16)
      .child(
        image(ART.galaxy)
          .size(narrowWindow ? 96 : 152)
          .flex_none(),
      )
      .child(displayTitle(ABOUT_TITLE, narrowWindow ? 11 : 16, t.text).id('settings-about-title')),
    contentZone: bodyZone,
  });

  return scrollArea({
    handle: props.scroll,
    id: 'settings-about-scroll',
    fullHeight: true,
    padding: narrowWindow ? SPACE.s12 : SPACE.s20,
    gap: SPACE.s12,
    align: 'center',
    itemZones: [pageCard],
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
    .text_color(t.textMuted)
    .child(ABOUT_BYLINE_PREFIX)
    .child(div().text_color(t.text).font_medium().child(ABOUT_BYLINE_BRAND));

  const siteLine = h_flex()
    .w_full()
    .items_center()
    .justify_between()
    .gap(SPACE.s8)
    .text_size(TEXT_SIZE.body)
    .text_color(t.textMuted)
    .child(div().flex_1().min_w(SPACE.s0).truncate().child(siteText));

  if (launchAvailable) {
    siteLine.child(svg(ICONS.external).size(ICON_SIZE.sm).flex_none().text_color(t.textMuted));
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
    .child(svg(link.icon).size(CONTROL.dialogLogoSize).flex_none().text_color(t.text))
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
    .text_size(TEXT_SIZE.body)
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
    row.child(svg(ICONS.external).size(ICON_SIZE.sm).flex_none().text_color(t.textMuted));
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
    .active((s) => s.bg(t.pressBg));
  onPressClick(row, link.id, (_event, cx) => onOpenLink(link.id, cx), { stopMouseDown: true });
}
