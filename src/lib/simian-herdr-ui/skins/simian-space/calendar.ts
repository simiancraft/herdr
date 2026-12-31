import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralCalendarSkin } from '../neutral-calendar.ts';
import type { KitTokens } from '../tokens.ts';
import { paintParts, surfacePaint } from './surfaces.ts';

export function calendar(t: KitTokens): ComponentSkinParts {
  const { square, plate, band, title, label, rule, caption } = surfacePaint(t);
  return paintParts(buildNeutralCalendarSkin(t), {
    root: { ...plate, bg: t.colors.glass, maxWidth: 320 },
    header: rule,
    monthLabel: title,
    weekdayRow: band,
    weekday: { ...caption, flexGrow: 1 },
    day: { flexGrow: 1, ...label, ...square },
    footer: caption,
  });
}
