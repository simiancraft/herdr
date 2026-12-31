import type { SkinFocusRingSpec } from '../contract.ts';
import type { KitTokens } from '../tokens.ts';

export function frame(t: KitTokens): SkinFocusRingSpec {
  return {
    inset: t.stroke.strong,
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    radius: t.radius.none,
  };
}

export function pending(t: KitTokens) {
  return {
    base: {
      minWidth: t.control.iconSm,
      flexShrink: 0,
      textColor: t.colors.accent,
      pendingIndicator: {
        color: t.colors.accent,
        frameMs: t.motion.spinnerFrameMs,
        staticMark: '…',
      },
    },
  };
}
