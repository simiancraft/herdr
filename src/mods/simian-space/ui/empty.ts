import { v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { UiTokens } from './tokens.ts';
import { HEADING_FONT, RULE, SPACE, TEXT_SIZE } from './tokens.ts';

export type EmptyVariant = 'card' | 'box' | 'panel' | 'inline' | 'block';

export type EmptyTone = 'primary' | 'muted' | 'dim' | 'success' | 'danger';

export type EmptySize = 'xs' | 'sm' | 'body' | 'body-lg' | 'lead' | 'md';

export interface EmptyStateOptions {
  variant?: EmptyVariant | undefined;
  tone?: EmptyTone | undefined;
  size?: EmptySize | undefined;
  marginTop?: number | undefined;
  paddingY?: number | undefined;
  eyebrow?: string | undefined;
  title?: string | undefined;
  description?: string | undefined;
  actionZone?: NativeElement | undefined;
  id?: string | undefined;
  tooltip?: string | undefined;
}

interface EmptySizeSpec {
  inlineTextSize: number;
  titleSize: number;
  descriptionSize: number;
}

interface EmptyVariantSpec {
  bordered: boolean;
  padding: number | null;
  gap: number;
  useCardTitleSize: boolean;
  semiboldBeforeColor?: boolean;
}

/**
 * Domain-free empty or unavailable state primitive.
 * Presents only the copy, tone, and optional action zone supplied by the caller.
 */
export function emptyState(t: UiTokens, options: EmptyStateOptions): NativeElement {
  const variant = options.variant ?? 'inline';
  const tone = options.tone ?? (variant === 'card' ? 'primary' : 'dim');
  const size = options.size ?? 'md';

  const variantSpec = EMPTY_VARIANT_SPEC[variant];
  const sizeSpec = EMPTY_SIZE_SPEC[size];
  const toneColor = EMPTY_TONE_COLOR[tone](t);

  const singleLineText = resolveSingleInlineText(variant, options);
  if (singleLineText !== null) {
    const line = div();
    if (options.marginTop !== undefined) line.mt(options.marginTop);
    if (options.paddingY !== undefined) line.py(options.paddingY);
    if (variant === 'box') {
      line.p(SPACE.s8).bg(t.panelBg).border(RULE.hairline).border_color(t.hairline);
    }
    line.text_size(sizeSpec.inlineTextSize).text_color(toneColor);
    if (options.id !== undefined) line.id(options.id);
    if (options.tooltip !== undefined && options.tooltip.length > 0) {
      line.tooltip(options.tooltip);
    }
    return line.child(singleLineText);
  }

  let root = v_flex().w_full().min_w(SPACE.s0).gap(variantSpec.gap);
  if (options.id !== undefined) root = root.id(options.id);
  if (options.tooltip !== undefined && options.tooltip.length > 0) {
    root = root.tooltip(options.tooltip);
  }
  if (variantSpec.bordered) {
    root = root.bg(t.panelDenseBg).border(RULE.hairline).border_color(t.hairline);
  }
  if (variantSpec.padding !== null) {
    root = root.p(variantSpec.padding);
  }

  if (options.eyebrow !== undefined && options.eyebrow.length > 0) {
    root = root.child(
      div()
        .text_size(TEXT_SIZE.caption)
        .font_semibold()
        .text_color(t.textMuted)
        .child(options.eyebrow.toUpperCase()),
    );
  }

  if (options.title !== undefined && options.title.length > 0) {
    const titleSize = variantSpec.useCardTitleSize ? sizeSpec.titleSize : sizeSpec.inlineTextSize;
    let titleEl = div().text_size(titleSize);
    if (variantSpec.useCardTitleSize && variantSpec.semiboldBeforeColor === true) {
      titleEl = titleEl.font_semibold().text_color(toneColor);
    } else {
      titleEl = titleEl.text_color(toneColor);
      if (variantSpec.useCardTitleSize) titleEl = titleEl.font_semibold();
    }
    root = root.child(titleEl.font_family(HEADING_FONT).child(options.title));
  }

  if (options.description !== undefined && options.description.length > 0) {
    const descColor = options.title !== undefined ? t.textMuted : toneColor;
    root = root.child(
      div()
        .w_full()
        .min_w(SPACE.s0)
        .whitespace_normal()
        .text_size(sizeSpec.descriptionSize)
        .text_color(descColor)
        .child(options.description),
    );
  }

  if (options.actionZone !== undefined) {
    root = root.child(options.actionZone);
  }

  return root;
}

const EMPTY_TONE_COLOR: Record<EmptyTone, (t: UiTokens) => Color> = {
  primary: (t) => t.text,
  muted: (t) => t.textMuted,
  dim: (t) => t.textDim,
  success: (t) => t.working,
  danger: (t) => t.error,
};

const EMPTY_SIZE_SPEC: Record<EmptySize, EmptySizeSpec> = {
  xs: {
    inlineTextSize: TEXT_SIZE.caption,
    titleSize: TEXT_SIZE.body,
    descriptionSize: TEXT_SIZE.caption,
  },
  sm: {
    inlineTextSize: TEXT_SIZE.compact,
    titleSize: TEXT_SIZE.leadLg,
    descriptionSize: TEXT_SIZE.compact,
  },
  body: {
    inlineTextSize: TEXT_SIZE.body,
    titleSize: TEXT_SIZE.subhead,
    descriptionSize: TEXT_SIZE.body,
  },
  'body-lg': {
    inlineTextSize: TEXT_SIZE.bodyLg,
    titleSize: TEXT_SIZE.subhead,
    descriptionSize: TEXT_SIZE.bodyLg,
  },
  lead: {
    inlineTextSize: TEXT_SIZE.lead,
    titleSize: TEXT_SIZE.title,
    descriptionSize: TEXT_SIZE.lead,
  },
  md: {
    inlineTextSize: TEXT_SIZE.leadLg,
    titleSize: TEXT_SIZE.title,
    descriptionSize: TEXT_SIZE.lead,
  },
};

const EMPTY_VARIANT_SPEC: Record<EmptyVariant, EmptyVariantSpec> = {
  card: { bordered: true, padding: SPACE.s20, gap: SPACE.s12, useCardTitleSize: true },
  box: { bordered: true, padding: SPACE.s8, gap: SPACE.s4, useCardTitleSize: false },
  panel: { bordered: false, padding: SPACE.s18, gap: SPACE.s8, useCardTitleSize: false },
  inline: { bordered: false, padding: null, gap: SPACE.s4, useCardTitleSize: false },
  block: {
    bordered: false,
    padding: null,
    gap: SPACE.s8,
    useCardTitleSize: true,
    semiboldBeforeColor: true,
  },
};

function resolveSingleInlineText(variant: EmptyVariant, options: EmptyStateOptions): string | null {
  if (variant !== 'inline' && variant !== 'box') return null;
  if (options.eyebrow !== undefined || options.actionZone !== undefined) return null;
  const hasTitle = options.title !== undefined && options.title.length > 0;
  const hasDesc = options.description !== undefined && options.description.length > 0;
  if (hasTitle && hasDesc) return null;
  if (hasTitle) return options.title ?? null;
  if (hasDesc) return options.description ?? null;
  return null;
}
