/**
 * What the Components section shows while its file is not there: nothing but a word while it comes,
 * and a sentence with a way out when it cannot be used. Retry stands there only when trying again can
 * help; a copied folder needs no press, since Herdr then loads the mod again.
 */

import { v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import type { KitRenderContext } from '../../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import { renderButton } from '../../../../../lib/simian-herdr-ui/components/button/button.ts';
import { ICONS } from '../../../model/assets.ts';
import { alert } from '../../../ui/alert.ts';
import { SPACE, TEXT_SIZE, uiTokens } from '../../../ui/tokens.ts';

export type ComponentsProblem = 'unreadable' | 'other-build';

const PROBLEMS: Record<ComponentsProblem, string> = {
  unreadable:
    'The Components screen could not be opened: its file, components.js, is missing or damaged. Copy the whole simian-space folder again.',
  'other-build':
    'The Components screen could not be opened: components.js belongs to another version of Simian Space. Copy the whole simian-space folder again.',
};

export function renderComponentsWaiting(): NativeElement {
  return v_flex()
    .id('components-waiting')
    .size_full()
    .p(SPACE.s16)
    .child(
      div()
        .text_size(TEXT_SIZE.body)
        .text_color(uiTokens().textMuted)
        .child('Opening Components...'),
    );
}

export function renderComponentsProblem(
  kit: KitRenderContext,
  problem: ComponentsProblem,
  onRetry: (() => void) | null,
): NativeElement {
  const t = uiTokens();
  return v_flex()
    .id('components-problem')
    .size_full()
    .p(SPACE.s16)
    .child(
      alert(t, {
        tone: 'amber',
        variant: 'card',
        contentZone: div()
          .flex_1()
          .min_w(SPACE.s0)
          .whitespace_normal()
          .text_size(TEXT_SIZE.body)
          .text_color(t.text)
          .child(PROBLEMS[problem]),
        actionZone:
          onRetry === null
            ? null
            : renderButton(kit, {
                id: 'components-retry',
                label: 'Retry',
                leadingIcon: ICONS.refresh,
                tooltip: 'Open Components again',
                size: 'sm',
                onPress: onRetry,
              }),
      }),
    );
}
