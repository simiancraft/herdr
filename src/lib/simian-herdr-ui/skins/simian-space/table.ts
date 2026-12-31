import type { ComponentSkinParts } from '../contract.ts';
import { buildNeutralTableSkin } from '../neutral-table.ts';
import { type KitTokens, READOUT_FONT } from '../tokens.ts';

/** Keep the grid's density and interaction rules shared with the neutral layout. */
export function table(t: KitTokens): ComponentSkinParts {
  const parts = buildNeutralTableSkin(t);
  const { colors: c, stroke, fontWeight } = t;
  const divider = { borderWidth: { right: stroke.hairline }, borderColor: c.rule };
  const active = {
    textColor: c.accent,
    bg: c.accentSubtle,
    edgeRules: { bottom: { width: stroke.strong, color: c.accent } },
  };
  return {
    ...parts,
    root: {
      ...parts.root,
      base: { ...parts.root?.base, fontFamily: READOUT_FONT, bg: c.glass, borderColor: c.border },
    },
    header: { ...parts.header, base: { ...parts.header?.base, bg: c.well } },
    columnHeader: {
      ...parts.columnHeader,
      base: { ...parts.columnHeader?.base, ...divider, fontWeight: fontWeight.regular },
    },
    sortTrigger: {
      ...parts.sortTrigger,
      base: { ...parts.sortTrigger?.base, fontWeight: fontWeight.regular },
      states: { ...parts.sortTrigger?.states, active },
    },
    row: {
      ...parts.row,
      states: {
        ...parts.row?.states,
        selected: { ...parts.row?.states?.selected, hover: { bg: c.selected } },
      },
    },
    cell: { ...parts.cell, base: { ...parts.cell?.base, ...divider } },
    cellText: {
      ...parts.cellText,
      base: { ...parts.cellText?.base, fontWeight: fontWeight.regular },
      variants: {
        ...parts.cellText?.variants,
        numeric: { ...parts.cellText?.variants?.numeric, textColor: c.accent },
        missing: { ...parts.cellText?.variants?.missing, textColor: c.foreground },
      },
    },
    thumbnail: {
      ...parts.thumbnail,
      base: { ...parts.thumbnail?.base, borderWidth: 0, bg: c.transparent, radius: t.radius.pill },
    },
  };
}
