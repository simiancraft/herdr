import { h_flex, v_flex } from 'gpui-base';
import { type Context, div, image, type NativeElement } from 'gpui-kit';
import { ICONS } from '../../../model/assets.ts';
import { type Backgrounds, places, screens } from '../../../model/backgrounds.ts';
import { button } from '../../../ui/button.ts';
import { panel } from '../../../ui/panel.ts';
import { scrollArea } from '../../../ui/scroll-area.ts';
import { toggleChip } from '../../../ui/toggle.ts';
import { SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

interface Controls {
  value: Backgrounds;
  failed: boolean;
  update: (change: Partial<Backgrounds>, cx: Context) => void;
}

export function renderBackgrounds(
  t: UiTokens,
  width: number,
  controls: Controls,
  reduced: boolean,
  toggleMotion: (cx: Context) => void,
  scroll?: import('gpui-base').ScrollHandle | null,
): NativeElement {
  const prefs = controls.value;
  const narrow = width < 465;
  const label = (s: string) => div().text_color(t.text).text_size(TEXT_SIZE.titleSm).child(s);
  const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const row = (s: string, items: NativeElement[]) => {
    const options = h_flex().gap(SPACE.s6).flex_wrap();
    for (const item of items) options.child(item);
    return (width < 360 ? v_flex() : h_flex().items_center().justify_between())
      .w_full()
      .gap(SPACE.s6)
      .child(label(s))
      .child(options);
  };
  const card = (id: string, itemZones: NativeElement[]) =>
    panel(t, {
      id,
      surface: 'dense',
      fullWidth: true,
      padding: narrow ? 'md' : 'lg',
      gap: 'md',
      itemZones,
    });
  const column = v_flex().w_full().max_w(680).gap(SPACE.s12);
  if (controls.failed)
    column
      .child(
        div()
          .text_color(t.textMuted)
          .text_size(TEXT_SIZE.body)
          .child('Could not sync backgrounds.'),
      )
      .child(
        button(t, {
          id: 'background-retry',
          icon: ICONS.refresh,
          label: 'Retry',
          tooltip: 'Sync backgrounds again',
          onClick: (cx) => controls.update({}, cx),
        }),
      );
  column.child(
    card('background-motion', [
      row(
        'Motion',
        [true, false].map((on) =>
          toggleChip(t, {
            id: on ? 'background-on' : 'background-off',
            label: on ? 'On' : 'Off',
            active: on !== reduced,
            onClick: (cx) => {
              if (on === reduced) toggleMotion(cx);
            },
          }),
        ),
      ),
    ]),
  );
  const skies = ['cinder', 'cygnus', 'plain'] as const;
  const previews = h_flex().w_full().gap(SPACE.s8);
  for (const sky of skies) {
    const swatch = v_flex().flex_1().items_center().gap(SPACE.s6);
    const art = div()
      .w_full()
      .h(narrow ? 48 : 84)
      .overflow_hidden()
      .bg(t.canvasBg);
    if (sky !== 'plain')
      for (const layer of ['base', 'stars'])
        art.child(
          image(`mods/simian-space/sky-${sky}-${layer}.svg`)
            .absolute()
            .w_full()
            .h(narrow ? 120 : 156)
            .top(-36),
        );
    previews.child(swatch.child(art).child(label(title(sky))));
  }
  column.child(
    card('background-screens', [
      previews,
      ...screens.map((tab) =>
        row(
          title(tab),
          skies.map((sky) =>
            toggleChip(t, {
              id: `background-${tab}-${sky}`,
              label: title(sky),
              compact: narrow,
              active: prefs[tab] === sky,
              onClick: (cx) => controls.update({ [tab]: sky }, cx),
            }),
          ),
        ),
      ),
    ]),
  );
  column.child(
    card('background-places', [
      div()
        .text_color(t.textMuted)
        .text_size(TEXT_SIZE.body)
        .child(
          'Give each place its own sky or keep the background of the screen you opened it from.',
        ),
      ...places.map((kind) =>
        row(
          kind === 'factory' ? 'Factories' : `${title(kind)}s`,
          [true, false].map((own) =>
            toggleChip(t, {
              id: `background-${kind}-${own ? 'own' : 'match'}`,
              label: own ? 'Own sky' : 'Match screen',
              active: prefs[kind] === own,
              onClick: (cx) => controls.update({ [kind]: own }, cx),
            }),
          ),
        ),
      ),
    ]),
  );
  return scrollArea({
    handle: scroll,
    id: 'background-scroll',
    fullHeight: true,
    padding: SPACE.s12,
    itemZones: [v_flex().w_full().items_center().child(column)],
  });
}
