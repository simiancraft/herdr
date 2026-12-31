import type { ComponentSkinParts } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';
import { pending } from './shared.ts';

export function label(t: KitTokens): ComponentSkinParts {
  const { colors: c, space: s, fontSize: size, lineHeight: line } = t;
  const control = { textSize: size.sm, lineHeight: line.sm, fontWeight: t.fontWeight.medium };
  const type = {
    densities: { compact: { textSize: size.xs } },
    sizes: {
      xs: { textSize: size.xs, lineHeight: line.tight },
      sm: { textSize: size.xs },
      md: control,
      lg: { textSize: size.md, lineHeight: line.body },
    },
    states: { disabled: { textColor: c.disabled } },
  };
  const spinner = pending(t);
  return {
    root: { base: { width: 'full', gap: s.s4, padding: { bottom: s.s4 } } },
    caption: { ...type, base: { ...control, minWidth: 0, flexShrink: 1, textColor: c.soft } },
    required: { ...type, base: { ...control, flexShrink: 0, textColor: c.foreground } },
    spinner: {
      ...spinner,
      states: {
        disabled: {
          textColor: c.disabled,
          pendingIndicator: { ...spinner.base.pendingIndicator, color: c.disabled },
        },
      },
    },
  };
}
