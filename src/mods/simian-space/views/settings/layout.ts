/**
 * Pure zone layout for the Settings screen (`views/settings/`).
 * Arranges the persistent section-navigation strip above the active section content zone.
 * Zero `model/` imports (enforced by structure tests).
 */

import { h_flex, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { RULE, SPACE, type UiTokens } from '../../ui/tokens.ts';

export interface SettingsScreenLayoutZones {
  readonly t: UiTokens;
  readonly narrowWindow: boolean;
  readonly sectionsNavZone: NativeElement;
  readonly contentZone: NativeElement;
}

/** Arranges the Settings section strip above the active section content zone. */
export function settingsScreenLayout(zones: SettingsScreenLayoutZones): NativeElement {
  const { t, narrowWindow } = zones;
  return v_flex()
    .id('settings-screen-root')
    .size_full()
    .min_w(SPACE.s0)
    .min_h(SPACE.s0)
    .child(
      h_flex()
        .id('settings-sections-bar')
        .w_full()
        .flex_none()
        .px(narrowWindow ? SPACE.s12 : SPACE.s16)
        .py(SPACE.s10)
        .items_center()
        .bg(t.panelDenseBg)
        .border_b(RULE.hairline)
        .border_color(t.hairline)
        .child(zones.sectionsNavZone),
    )
    .child(
      div()
        .id('settings-section-content')
        .flex_1()
        .min_w(SPACE.s0)
        .min_h(SPACE.s0)
        .w_full()
        .overflow_hidden()
        .child(zones.contentZone),
    );
}
