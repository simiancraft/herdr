import { h_flex, v_flex } from 'gpui-base';
import { div, image, type NativeElement, svg } from 'gpui-kit';
import { ART, ICONS, planetArtPath } from '../../../model/assets.ts';
import { displayTitle } from '../../../ui/display-title.ts';
import { scrollArea } from '../../../ui/scroll-area.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

export interface SettingsGuideSectionProps {
  readonly t: UiTokens;
  readonly narrowWindow: boolean;
}

const topics = [
  [
    ART.galaxy,
    'Universe',
    'Drag to pan. Scroll over a system to zoom toward it. Choose Fit to bring the whole map back into view.',
  ],
  [
    ICONS.tree,
    'Tree',
    'Open a machine, then a system. Keep several branches open to compare them. Use Show in Universe to find the same agent on the map.',
  ],
  [
    planetArtPath('waiting'),
    'Needs you',
    'Follow the exclamation marks from a machine to a waiting agent. Select its name to inspect the request.',
  ],
  [
    planetArtPath('agent'),
    'Planets and moons',
    'A moon is a helper. Working agents turn. When usage is reported, faster orbits mean more tokens per second and more clouds mean more context used.',
  ],
] as const;

export function renderSettingsGuideSection({
  t,
  narrowWindow,
}: SettingsGuideSectionProps): NativeElement {
  const guide = v_flex()
    .id('settings-guide-section')
    .w_full()
    .max_w(760)
    .gap(SPACE.s12)
    .child(
      h_flex()
        .items_center()
        .gap(SPACE.s16)
        .py(SPACE.s12)
        .child(displayTitle('Guide', 16, t.text).id('settings-guide-title'))
        .child(div().h(RULE.hairline).flex_1().bg(t.borderStrong)),
    );
  for (const [art, title, description] of topics)
    guide.child(
      h_flex()
        .w_full()
        .items_center()
        .p(narrowWindow ? SPACE.s10 : SPACE.s16)
        .gap(SPACE.s16)
        .bg(t.panelBg)
        .border_l(RULE.medium)
        .border_color(title === 'Needs you' ? t.attentionBeacon : t.cyanMuted)
        .child(illustration(t, art, title, narrowWindow ? 48 : 84))
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .gap(SPACE.s6)
            .child(div().text_size(TEXT_SIZE.title).text_color(t.text).child(title))
            .child(
              div()
                .whitespace_normal()
                .text_size(TEXT_SIZE.lead)
                .text_color(t.textMuted)
                .child(description),
            ),
        ),
    );
  return scrollArea({
    id: 'settings-guide-scroll',
    fullHeight: true,
    padding: narrowWindow ? SPACE.s12 : SPACE.s24,
    itemZones: [v_flex().w_full().items_center().child(guide)],
  });
}

function illustration(t: UiTokens, art: string, title: string, d: number) {
  const frame = div().relative().flex_none().size(d).flex().items_center().justify_center();
  if (title === 'Tree')
    return frame.child(
      svg(art)
        .size(d * 0.65)
        .text_color(t.cyan),
    );
  if (title === 'Universe') return frame.child(image(art).size(d));
  frame.child(image(art).size(d * 0.72));
  if (title === 'Needs you')
    return frame.child(
      div()
        .absolute()
        .right(0)
        .top(0)
        .size(22)
        .flex()
        .items_center()
        .justify_center()
        .rounded_full()
        .bg(t.attentionBeacon)
        .text_color(t.onAccent)
        .font_semibold()
        .child('!'),
    );
  return frame.child(svg(ART.orbit).absolute().inset_0().size(d).text_color(t.cyanMuted)).child(
    image(planetArtPath('helper'))
      .size(d * 0.28)
      .absolute()
      .top(0)
      .right(0),
  );
}
