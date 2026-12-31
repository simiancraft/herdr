import { h_flex, v_flex } from 'gpui-base';
import { div, image, type NativeElement } from 'gpui-kit';
import type { AgentIdentity } from '../../../model/body/agent-worlds.ts';
import { numericStepper } from '../../../ui/stepper.ts';
import { toggleChip } from '../../../ui/toggle.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import type { DebugTabProps } from '../index.ts';

export const GALLERY_COUNT = 10;
export interface GalleryTile {
  readonly agent: AgentIdentity;
  readonly planet: string;
  readonly moon: string;
  readonly seed: number;
}
export interface GalleryPage {
  readonly tiles: readonly GalleryTile[];
  readonly total: number;
  readonly extra: number;
  readonly error?: boolean;
}

export function renderIdentities({
  t,
  state,
  onDispatch,
  identityGallery: page,
}: DebugTabProps): NativeElement {
  const { identityPage: index, identityLocal: local, identityContext } = state;
  const root = v_flex().gap(SPACE.s12).text_color(t.textMuted).text_size(TEXT_SIZE.body);
  if (!page) return root.child('Preparing identity worlds…');
  if (page.error)
    return root.child('Could not prepare the gallery. Check the image cache.').child(
      toggleChip(t, {
        id: 'identity-retry',
        label: 'Show families',
        active: false,
        onClick: (cx) => onDispatch({ type: 'identity-list', local: false }, cx),
      }),
    );
  const pages = Math.max(1, Math.ceil(page.total / GALLERY_COUNT));
  return root
    .child(
      h_flex()
        .items_center()
        .flex_wrap()
        .gap(SPACE.s8)
        .children(
          (page.extra ? [false, true] : [false]).map((value) =>
            toggleChip(t, {
              id: value ? 'identity-extra' : 'identity-public',
              label: value ? 'Private roster' : 'Public families',
              active: value === local,
              onClick: (cx) => onDispatch({ type: 'identity-list', local: value }, cx),
            }),
          ),
        )
        .child(
          numericStepper(t, {
            id: 'identity-nav',
            valueLabel: `${index + 1} / ${pages}`,
            canDecrement: index > 0,
            canIncrement: index + 1 < pages,
            onDecrement: (cx) => onDispatch({ type: 'identity-page', index: index - 1 }, cx),
            onIncrement: (cx) => onDispatch({ type: 'identity-page', index: index + 1 }, cx),
          }),
        )
        .child('Sample context')
        .children(
          ([null, 0, 0.5, 1] as const).map((value) =>
            toggleChip(t, {
              id: `identity-ctx-${value}`,
              label: value === null ? 'Not reported' : `${value * 100}%`,
              active: identityContext === value,
              onClick: (cx) => onDispatch({ type: 'identity-context', value }, cx),
            }),
          ),
        ),
    )
    .child(
      div()
        .whitespace_normal()
        .child(
          '96 px planet · 32 px moon with provider badge · Fixed comparison sizes. The top mark identifies the model family or program.',
        ),
    )
    .child(
      h_flex()
        .flex_wrap()
        .gap(SPACE.s10)
        .children(page.tiles.map((row) => tile(t, row))),
    )
    .child(
      div()
        .whitespace_normal()
        .child(
          'Provider sets colour and landforms. Model sets terrain seed. Live readings can change diameter with model size, clouds with context used, and moon speed with token rate.',
        ),
    );
}

function tile(t: UiTokens, row: GalleryTile): NativeElement {
  const { agent, planet, moon, seed } = row;
  return v_flex()
    .w(204)
    .tooltip([agent.label, agent.providerLabel, agent.app].filter(Boolean).join(' · '))
    .gap(SPACE.s6)
    .p(SPACE.s10)
    .bg(t.panelBg)
    .border(RULE.hairline)
    .border_color(t.hairline)
    .child(
      h_flex()
        .gap(SPACE.s6)
        .items_center()
        .child(image(agent.icon).size(22))
        .child(
          div()
            .flex_1()
            .truncate()
            .text_size(TEXT_SIZE.body)
            .font_semibold()
            .text_color(t.text)
            .child(agent.label),
        ),
    )
    .child(
      h_flex()
        .items_center()
        .justify_center()
        .gap(SPACE.s16)
        .child(image(planet).size(96))
        .child(
          div()
            .relative()
            .size(32)
            .child(image(moon).size(32))
            .child(
              div()
                .absolute()
                .bottom(SPACE.s0)
                .right(SPACE.s0)
                .child(image(agent.providerIcon).size(16)),
            ),
        ),
    )
    .child(
      h_flex()
        .items_center()
        .gap(SPACE.s6)
        .child(image(agent.providerIcon).size(20))
        .child(
          div().truncate().text_size(TEXT_SIZE.body).text_color(t.text).child(agent.providerLabel),
        ),
    )
    .child(
      div()
        .truncate()
        .text_size(TEXT_SIZE.caption)
        .text_color(t.textMuted)
        .child([agent.app, `#${seed}`].filter(Boolean).join(' · ')),
    );
}
