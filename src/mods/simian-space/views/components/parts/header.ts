import { HEADING_FONT } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
/**
 * Live host, token, skin, density, and interaction diagnostic header for the Components screen.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { hasVectorPaintSupport } from '../../../../../lib/simian-herdr-ui/adapter/apply-skin.ts';
import type { KitHost } from '../../../../../lib/simian-herdr-ui/adapter/host.ts';
import { detectKitchenSinkPlatform } from '../../../../../lib/simian-herdr-ui/kitchen-sink.ts';
import type { KitDensity, KitSkin } from '../../../../../lib/simian-herdr-ui/skins/contract.ts';
import { auditKitTokens, type KitTokens } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';

export interface ComponentsHeaderProps {
  readonly tokens: KitTokens;
  readonly skin: KitSkin;
  readonly host: KitHost | undefined;
  readonly density: KitDensity;
  readonly reducedMotion: boolean;
  readonly componentCount: number;
  readonly sceneCount: number;
  readonly platformLabel?: string | undefined;
}

/** Renders the top status and cross-platform diagnostic strip on the Components screen. */
export function renderComponentsHeader(props: ComponentsHeaderProps): NativeElement {
  const { tokens: t, skin, host, density, reducedMotion, componentCount, sceneCount } = props;
  const tokenAudit = auditKitTokens(t);
  const vectorPaint = hasVectorPaintSupport();
  const interactions = host?.interactions();
  const platform = props.platformLabel ?? detectKitchenSinkPlatform();

  const tokenStatus = tokenAudit.ok
    ? `tokens: ${tokenAudit.colorCount}/${tokenAudit.colorCount} hex ok`
    : `tokens: INVALID [${tokenAudit.invalidKeys.join(', ')}]`;
  const vectorStatus = vectorPaint ? 'vector-paint: ok' : 'vector-paint: unavailable';
  const motionStatus = reducedMotion ? 'motion: reduced' : 'motion: full';
  const interactionStatus =
    interactions !== undefined
      ? `interactions: ${interactions.count}${interactions.lastTarget !== null ? ` (${interactions.lastTarget} via ${interactions.lastSource ?? 'unknown'})` : ''}`
      : 'interactions: stateless';

  return v_flex()
    .id('components-screen-header')
    .w_full()
    .px(t.space.s16)
    .py(t.space.s12)
    .gap(t.space.s4)
    .bg(t.colors.glass)
    .border_b(t.stroke.hairline)
    .border_color(tokenAudit.ok ? t.colors.border : t.colors.danger)
    .child(
      h_flex()
        .justify_between()
        .items_center()
        .gap(t.space.s8)
        .flex_wrap()
        .child(
          div()
            .font_family(HEADING_FONT)
            .text_size(t.fontSize.subject)
            .font_weight(t.fontWeight.regular)
            .text_color(t.colors.foreground)
            .child('Simian Herdr UI'),
        )
        .child(
          div()
            .text_size(t.fontSize.sm)
            .text_color(t.colors.soft)
            .child(
              `${componentCount} components · ${sceneCount} scenes · ${skin.name} · density: ${density}`,
            ),
        ),
    )
    .child(
      div()
        .id('components-screen-host-status')
        .w_full()
        .whitespace_normal()
        .tooltip(interactionStatus)
        .text_size(t.fontSize.xs)
        .text_color(tokenAudit.ok ? t.colors.muted : t.colors.danger)
        .child(
          `host: ${platform} · theme: ${t.appearance} · ${tokenStatus} · ${vectorStatus} · ${motionStatus} · ${interactions ? `interactions: ${interactions.count}` : interactionStatus}`,
        ),
    );
}
