import { h_flex } from 'gpui-base';
import { type Color, div, type NativeElement, svg } from 'gpui-kit';
import {
  type KitRenderContext,
  resolveRenderEnvironment,
} from '../../../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import type { RetainedPictures } from '../../../../../../lib/simian-herdr-ui/adapter/retained-pictures.ts';
import { renderButton } from '../../../../../../lib/simian-herdr-ui/components/button/button.ts';
import { HEADING_FONT } from '../../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { ICONS } from '../../../../model/assets.ts';
import type { ActivityTileKind, ActivityTileText } from '../../../../model/format/activity.ts';
import { charsPerLine, cutToLines } from '../../../../model/format/lines.ts';
import { ICON_SIZE, SPACE, TEXT_SIZE, textWidth, type UiTokens } from '../../../../ui/tokens.ts';
import { TILE_PAD_X, tileLayout } from '../layout.ts';

export interface ActivityTileProps {
  readonly t: UiTokens;
  readonly kit: KitRenderContext;
  readonly text: ActivityTileText;
  readonly width: number;
  readonly height: number;
  readonly detailLines: number;
  /** Keeps the texts, which change far less often than the page is drawn. */
  readonly stills?: RetainedPictures | undefined;
  readonly selected: boolean;
  readonly onPress: () => void;
}

const TILE_ICONS: Record<ActivityTileKind, string> = {
  'needs-you': ICONS.attention,
  'finished-turns': ICONS.activity,
  merged: ICONS.brandGithub,
  closed: ICONS.factory,
};

/** One number with the time it covers; pressing it shows what it was counted from. */
export function renderActivityTile(props: ActivityTileProps): NativeElement {
  const { kit, text, width, height, stills } = props;
  const make = () => tileContent(props);
  const parts = [kit.tokens, width, height, props.detailLines, ...Object.values(text)];
  const content = stills?.draw(text.kind, parts, make) ?? make();
  const number = `${text.atLeast ? 'at least ' : ''}${text.headline} ${text.noun}`.trim();
  return renderButton(kit, {
    id: `activity-tile-${text.kind}`,
    ariaLabel: `${text.title}: ${number}. ${text.detail}. ${text.period}.`,
    tooltip: text.tooltip,
    selected: props.selected,
    trailingZone: div().relative().w(width).h(height).child(content),
    onPress: props.onPress,
  })
    .w(width)
    .h(height)
    .p(SPACE.s0)
    .overflow_hidden();
}

function tileContent(props: ActivityTileProps): NativeElement {
  const { t, kit, text, width, height, detailLines } = props;
  const color = tileColor(text, kit);
  const perLine = charsPerLine(width - 2 * TILE_PAD_X, TEXT_SIZE.compact);
  return tileLayout({
    t,
    width,
    height,
    ruleColor: color,
    captionZone: h_flex()
      .items_center()
      .gap(SPACE.s6)
      .child(svg(TILE_ICONS[text.kind]).size(ICON_SIZE.xs).flex_none().text_color(color))
      .child(text.title),
    valueZone: tileValue(t, text, width - 2 * TILE_PAD_X),
    detailZone: div().child(cutToLines(text.detail, perLine, detailLines)),
    periodZone: div().child(text.period),
  });
}

function tileValue(t: UiTokens, text: ActivityTileText, width: number): NativeElement {
  const fullUnit = text.atLeast ? `at least ${text.noun}` : text.noun;
  const isWhole =
    textWidth(fullUnit, TEXT_SIZE.compact) +
      textWidth(text.headline, TEXT_SIZE.displayLg) +
      2 * SPACE.s5 <=
    width;
  const noun = isWhole ? text.noun : (text.shortNoun ?? text.noun);
  const hasNumber = text.noun.length > 0;
  const small = (words: string, color: Color) =>
    div().flex_none().text_size(TEXT_SIZE.compact).text_color(color).child(words);
  return h_flex()
    .items_end()
    .gap(SPACE.s5)
    .text_color(t.text)
    .children([
      ...(text.atLeast ? [small('at least', t.textMuted)] : []),
      div()
        .font_family(HEADING_FONT)
        .font_semibold()
        .text_size(hasNumber ? TEXT_SIZE.displayLg : TEXT_SIZE.titleSm)
        .child(text.headline),
      ...(hasNumber ? [small(noun, t.textMuted)] : []),
    ]);
}

// The color of the marks the number was counted from.
function tileColor(text: ActivityTileText, kit: KitRenderContext): Color {
  const { colors } = resolveRenderEnvironment(kit).tokens;
  switch (text.kind) {
    case 'needs-you':
      return text.headline === '0' ? colors.soft : colors.danger;
    case 'finished-turns':
      return colors.accent;
    case 'merged':
      return colors.info;
    case 'closed':
      return colors.foreground;
  }
}
