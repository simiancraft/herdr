/**
 * Guide placeholder section inside Settings (`views/settings/sections/guide.ts`).
 * Placeholder until the guide is written; no dead links.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { panel } from '../../../ui/panel.ts';
import { scrollArea } from '../../../ui/scroll-area.ts';
import { HEADING_FONT, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

const GUIDE_MAX_W = 560;

const GUIDE_PLACEHOLDER_SENTENCE = 'The guide is being written. It will appear here.';

export interface SettingsGuideSectionProps {
  readonly t: UiTokens;
  readonly narrowWindow: boolean;
}

/** Renders the calm Guide placeholder page inside Settings. */
export function renderSettingsGuideSection(props: SettingsGuideSectionProps): NativeElement {
  const { t, narrowWindow } = props;
  const card = div()
    .id('settings-guide-section')
    .w_full()
    .max_w(GUIDE_MAX_W)
    .child(
      panel(t, {
        surface: 'dense',
        padding: 'lg',
        gap: 'md',
        headerZone: div()
          .id('settings-guide-title')
          .font_family(HEADING_FONT)
          .text_size(TEXT_SIZE.title)
          .font_medium()
          .text_color(t.text)
          .child('Guide'),
        contentZone: div()
          .id('settings-guide-placeholder')
          .whitespace_normal()
          .text_size(TEXT_SIZE.lead)
          .text_color(t.textMuted)
          .child(GUIDE_PLACEHOLDER_SENTENCE),
      }),
    );

  return scrollArea({
    id: 'settings-guide-scroll',
    fullHeight: true,
    padding: narrowWindow ? SPACE.s12 : SPACE.s20,
    gap: SPACE.s12,
    itemZones: [v_flex().w_full().child(card)],
  });
}
