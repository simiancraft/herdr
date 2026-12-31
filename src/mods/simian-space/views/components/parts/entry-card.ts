import { renderButton } from '../../../../../lib/simian-herdr-ui/components/button/button.ts';
import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { displayTitle } from '../../../ui/display-title.ts';
/**
 * Single catalogue entry card for the Components screen, displaying its skin status
 * (`headless · neutral skin` vs `skinned · <skin>`), slot contract, and interactive scenes.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import type { KitRenderContext } from '../../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import {
  KIT_CATEGORY_LABELS,
  type KitCatalogueEntry,
  type KitComponentScene,
  resolveEntrySkinStatus,
} from '../../../../../lib/simian-herdr-ui/components/scene-types.ts';
import type { KitSkin } from '../../../../../lib/simian-herdr-ui/skins/contract.ts';
import type { KitTokens } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';

export interface ComponentsEntryCardProps {
  readonly ctx: KitRenderContext;
  readonly tokens: KitTokens;
  readonly skin: KitSkin;
  readonly onShowAll?: (() => void) | undefined;
  readonly entry: KitCatalogueEntry;
}

/** Renders one component catalogue card and its interactive scenes. */
export function renderComponentsEntryCard(props: ComponentsEntryCardProps): NativeElement {
  const { ctx, tokens: t, skin, entry } = props;
  const skinStatus = resolveEntrySkinStatus(skin, entry.id);

  return v_flex()
    .id(`components-entry-${entry.id}`)
    .w_full()
    .bg(t.colors.glass)
    .border(t.stroke.hairline)
    .border_color(t.colors.border)
    .child(
      v_flex()
        .gap(t.space.s4)
        .bg(t.colors.plate)
        .px(t.space.s16)
        .py(t.space.s12)
        .child(
          h_flex()
            .justify_between()
            .items_center()
            .gap(t.space.s8)
            .flex_wrap()
            .child(
              h_flex()
                .flex_wrap()
                .gap(t.space.s8)
                .items_center()
                .child(displayTitle(entry.title, 12, t.colors.foreground))
                .when(Boolean(props.onShowAll), (el) =>
                  el.child(
                    renderButton(ctx, {
                      id: `components-examples-${entry.id}`,
                      label: `All examples (${entry.scenes.length})`,
                      size: 'xs',
                      variant: 'subtle',
                      onPress: props.onShowAll,
                    }),
                  ),
                )
                .child(
                  div()
                    .id(`components-skin-badge-${entry.id}`)
                    .px(t.space.s6)
                    .py(t.space.s2)

                    .bg(skinStatus.skinned ? t.colors.accentSubtle : t.colors.raised)
                    .text_size(t.fontSize.xs)
                    .text_color(skinStatus.skinned ? t.colors.accent : t.colors.soft)
                    .child(skinStatus.label),
                ),
            )
            .child(
              div()
                .text_size(t.fontSize.xs)
                .text_color(t.colors.dim)
                .id(`components-parts-${entry.id}`)
                .tooltip(entry.parts.join(' · '))
                .child(`${KIT_CATEGORY_LABELS[entry.category]} · ${entry.parts.length} parts`),
            ),
        )
        .child(
          div()
            .font_family(HEADING_FONT)
            .text_size(t.fontSize.md)
            .text_color(t.colors.soft)
            .child(entry.summary),
        ),
    )
    .children(
      (props.onShowAll ? entry.scenes.slice(0, 1) : entry.scenes).map((scene) =>
        renderEntryScene(ctx, t, scene),
      ),
    );
}

function renderEntryScene(
  ctx: KitRenderContext,
  t: KitTokens,
  scene: KitComponentScene,
): NativeElement {
  return v_flex()
    .id(`components-scene-${scene.id}`)
    .w_full()
    .px(t.space.s16)
    .py(t.space.s12)
    .gap(t.space.s10)
    .border_t(t.stroke.hairline)
    .border_color(t.colors.border)
    .child(
      v_flex()
        .gap(t.space.s2)
        .child(
          div()
            .font_family(HEADING_FONT)
            .text_size(t.fontSize.title)
            .font_weight(t.fontWeight.medium)
            .text_color(t.colors.foreground)
            .child(scene.title),
        )
        .child(div().text_size(t.fontSize.sm).text_color(t.colors.soft).child(scene.description)),
    )
    .child(scene.render(ctx));
}
