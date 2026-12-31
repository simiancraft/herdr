import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { frame } from './shared.ts';

export function resizable(t: KitTokens): ComponentSkinParts {
  const {
    colors: c,
    space: s,
    density: { regular, compact },
  } = t;
  const pane = {
    base: {
      minWidth: 0,
      minHeight: 0,
      overflowHidden: true,
      bg: c.plate,
      padding: { x: regular.rowInsetX, y: s.s10 },
      gap: s.s6,
      textColor: c.soft,
      textSize: t.fontSize.sm,
      lineHeight: t.lineHeight.sm,
    },
    densities: { compact: { padding: { x: compact.rowInsetX, y: s.s6 }, gap: s.s4 } },
    variants: { horizontal: { width: 0 }, vertical: { height: 0 } },
  };
  const horizontal = (width: number) => ({ width, height: 'full' }) as const;
  const vertical = (height: number) => ({ height, width: 'full' }) as const;
  const pressed = { bg: c.accent };
  return {
    root: { base: { width: 'full', height: 'full', alignItems: 'stretch', overflowHidden: true } },
    firstPane: pane,
    secondPane: pane,
    handle: {
      base: {
        position: 'relative',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        cursor: 'pointer',
      },
      variants: {
        'horizontal-compact': horizontal(compact.rowInsetX),
        'horizontal-regular': horizontal(regular.rowInsetX),
        'vertical-compact': vertical(compact.rowInsetX),
        'vertical-regular': vertical(regular.rowInsetX),
      },
      states: {
        focused: { focusRing: { ...frame(t), inset: 0 } },
        disabled: { cursor: 'not-allowed' },
      },
    },
    line: {
      base: { bg: c.edge, flexShrink: 0 },
      variants: {
        horizontal: horizontal(t.stroke.hairline),
        vertical: vertical(t.stroke.hairline),
      },
      states: { disabled: { bg: c.rule } },
    },
    grip: {
      base: { position: 'absolute', bg: c.soft, radius: t.radius.pill },
      variants: {
        horizontal: { width: t.stroke.strong, height: s.s20 },
        vertical: { height: t.stroke.strong, width: s.s20 },
      },
      states: {
        highlighted: { bg: c.foreground },
        active: pressed,
        pressed,
        disabled: { bg: c.disabled },
      },
    },
  };
}
