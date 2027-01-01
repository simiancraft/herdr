import type { SkinFocusRingSpec } from './contract.ts';
import type { KitTokens } from './tokens.ts';

/** The ring around the part that has the keyboard focus, as the neutral skin draws it. */
export function neutralFocusRing(
  t: KitTokens,
  shape: Pick<SkinFocusRingSpec, 'inset' | 'radius'> = {},
): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
    ...shape,
  };
}
