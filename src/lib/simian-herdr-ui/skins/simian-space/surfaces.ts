import type { ComponentSkinParts, SkinPartStyle } from '../contract.ts';
import { HEADING_FONT, type KitTokens, READOUT_FONT } from '../tokens.ts';

/** Change the paint only. Keep density, state combinations, and key focus from each control. */
export function paintParts(
  parts: ComponentSkinParts,
  paint: Record<string, SkinPartStyle>,
): ComponentSkinParts {
  return Object.fromEntries(
    Object.entries(parts).map(([name, rule]) => [
      name,
      paint[name] ? { ...rule, base: { ...rule.base, ...paint[name] } } : rule,
    ]),
  );
}
export function surfacePaint(t: KitTokens) {
  const { colors: c, fontWeight: w, radius, stroke } = t;
  const square = { radius: radius.none };
  const plate = {
    ...square,
    bg: c.plate,
    shadow: 'none' as const,
    borderColor: c.border,
    fontFamily: READOUT_FONT,
  };
  const band = {
    ...square,
    bg: c.well,
    textColor: c.accent,
    fontFamily: READOUT_FONT,
    fontWeight: w.regular,
  };
  const title = { fontFamily: HEADING_FONT, fontWeight: w.regular, textColor: c.foreground };
  const label = { fontFamily: READOUT_FONT, fontWeight: w.regular };
  const rule = { borderWidth: { bottom: stroke.hairline }, borderColor: c.rule };
  const caption = { ...label, textColor: c.soft };
  const panel = { ...plate, edgeRules: { top: { width: stroke.strong, color: c.accent } } };
  return { square, plate, band, title, label, rule, caption, panel };
}
