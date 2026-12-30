/**
 * Shared types and scene composer for the Simian Space primitive gallery.
 *
 * Each gallery entry pairs a Tier 1 (`ui/`) or Tier 2 (`bodies/`, `marks/`) primitive file
 * with its visual variants. `renderGalleryEntryScene` composes all variants of an entry into
 * one inspectable element frame using `gpui-kit` and `gpui-base` so the same catalogue works
 * both in automated render tests and in a future live Demo gallery view.
 */

import { importMod, installKitStandin, type RecordedNode } from '../kit-standin.ts';

await installKitStandin();

export type GalleryTier = 'ui' | 'bodies' | 'marks';

export type GalleryTokens = Record<string, string>;

export interface GalleryElement extends RecordedNode {
  id(name: string): GalleryElement;
  w_full(): GalleryElement;
  p(px: number): GalleryElement;
  px(px: number): GalleryElement;
  py(px: number): GalleryElement;
  gap(px: number): GalleryElement;
  bg(color: string): GalleryElement;
  border(px: number): GalleryElement;
  border_color(color: string): GalleryElement;
  text_size(px: number): GalleryElement;
  font_semibold(): GalleryElement;
  font_medium(): GalleryElement;
  text_color(color: string): GalleryElement;
  items_center(): GalleryElement;
  justify_between(): GalleryElement;
  flex_wrap(): GalleryElement;
  child(c: unknown): GalleryElement;
  children(cs: readonly unknown[]): GalleryElement;
}

export interface PrimitiveGalleryVariant<TTokens = GalleryTokens, TElement = RecordedNode> {
  readonly label: string;
  readonly render: (tokens: TTokens) => TElement;
}

export interface PrimitiveGalleryEntry<TTokens = GalleryTokens, TElement = RecordedNode> {
  readonly file: string;
  readonly tier: GalleryTier;
  readonly name: string;
  /** True for primitives that have only one visual form. */
  readonly singleForm?: boolean;
  readonly variants: readonly PrimitiveGalleryVariant<TTokens, TElement>[];
}

const { div } = (await import('gpui-kit' as string)) as {
  div: () => GalleryElement;
};

const { h_flex, v_flex } = (await import('gpui-base' as string)) as {
  h_flex: () => GalleryElement;
  v_flex: () => GalleryElement;
};

const { RULE, SPACE, TEXT_SIZE } = await importMod<{
  RULE: Readonly<Record<string, number>>;
  SPACE: Readonly<Record<string, number>>;
  TEXT_SIZE: Readonly<Record<string, number>>;
}>('ui/tokens.ts');

export function galleryEntrySlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function tokenOrEmpty(tokens: GalleryTokens, key: string): string {
  return tokens[key] ?? '';
}

/**
 * Composes all variants of a single primitive entry into one labeled gallery frame.
 */
export function renderGalleryEntryScene(
  tokens: GalleryTokens,
  entry: PrimitiveGalleryEntry,
): GalleryElement {
  const slug = galleryEntrySlug(entry.name);
  const hairline = RULE.hairline ?? 1;
  const s6 = SPACE.s6 ?? 6;
  const s8 = SPACE.s8 ?? 8;
  const s10 = SPACE.s10 ?? 10;
  const s12 = SPACE.s12 ?? 12;
  const tagSize = TEXT_SIZE.tag ?? 10.5;
  const captionSize = TEXT_SIZE.caption ?? 11;
  const leadSize = TEXT_SIZE.lead ?? 13;

  const tiles = entry.variants.map((variant, index) =>
    v_flex()
      .id(`gallery-variant-${slug}-${index}`)
      .p(s8)
      .gap(s6)
      .bg(tokenOrEmpty(tokens, 'cardBg'))
      .border(hairline)
      .border_color(tokenOrEmpty(tokens, 'hairline'))
      .child(
        div()
          .text_size(tagSize)
          .font_medium()
          .text_color(tokenOrEmpty(tokens, 'textDim'))
          .child(variant.label),
      )
      .child(variant.render(tokens)),
  );

  return v_flex()
    .id(`gallery-entry-${slug}`)
    .w_full()
    .p(s12)
    .gap(s10)
    .bg(tokenOrEmpty(tokens, 'panelBg'))
    .border(hairline)
    .border_color(tokenOrEmpty(tokens, 'hairline'))
    .child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .gap(s8)
        .child(
          div()
            .text_size(leadSize)
            .font_semibold()
            .text_color(tokenOrEmpty(tokens, 'text'))
            .child(entry.name),
        )
        .child(
          div()
            .text_size(captionSize)
            .text_color(tokenOrEmpty(tokens, 'textDim'))
            .child(`${entry.tier} · ${entry.file}`),
        ),
    )
    .child(h_flex().w_full().flex_wrap().gap(s10).children(tiles));
}
