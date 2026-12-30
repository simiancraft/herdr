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
  readonly entry: KitCatalogueEntry;
}

/** Renders one component catalogue card and all of its interactive scenes. */
export function renderComponentsEntryCard(props: ComponentsEntryCardProps): NativeElement {
  const { ctx, tokens: t, skin, entry } = props;
  const skinStatus = resolveEntrySkinStatus(skin, entry.id);

  return v_flex()
    .id(`components-entry-${entry.id}`)
    .w_full()
    .p(t.space.s12)
    .gap(t.space.s10)
    .bg(t.colors.surface)
    .border(t.stroke.hairline)
    .border_color(t.colors.border)
    .rounded(t.radius.sm)
    .child(
      v_flex()
        .gap(t.space.s3)
        .child(
          h_flex()
            .justify_between()
            .items_center()
            .gap(t.space.s8)
            .flex_wrap()
            .child(
              h_flex()
                .gap(t.space.s8)
                .items_center()
                .child(
                  div()
                    .text_size(t.fontSize.title)
                    .font_weight(t.fontWeight.semibold)
                    .text_color(t.colors.foreground)
                    .child(entry.title),
                )
                .child(
                  div()
                    .id(`components-skin-badge-${entry.id}`)
                    .px(t.space.s6)
                    .py(t.space.s2)
                    .rounded(t.radius.xs)
                    .border(t.stroke.hairline)
                    .border_color(skinStatus.skinned ? t.colors.accent : t.colors.border)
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
                .child(`${KIT_CATEGORY_LABELS[entry.category]} · parts: ${entry.parts.join(', ')}`),
            ),
        )
        .child(div().text_size(t.fontSize.xs).text_color(t.colors.muted).child(entry.summary)),
    )
    .children(entry.scenes.map((scene) => renderEntryScene(ctx, t, scene)));
}

function renderEntryScene(
  ctx: KitRenderContext,
  t: KitTokens,
  scene: KitComponentScene,
): NativeElement {
  return v_flex()
    .id(`components-scene-${scene.id}`)
    .w_full()
    .p(t.space.s10)
    .gap(t.space.s8)
    .bg(t.colors.canvas)
    .border(t.stroke.hairline)
    .border_color(t.colors.border)
    .rounded(t.radius.xs)
    .child(
      v_flex()
        .gap(t.space.s2)
        .child(
          div()
            .text_size(t.fontSize.sm)
            .font_weight(t.fontWeight.medium)
            .text_color(t.colors.foreground)
            .child(scene.title),
        )
        .child(div().text_size(t.fontSize.xs).text_color(t.colors.dim).child(scene.description)),
    )
    .child(scene.render(ctx));
}
