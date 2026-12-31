import type { ComponentSkinParts } from '../contract.ts';
import { HEADING_FONT, type KitTokens, READOUT_FONT } from '../tokens.ts';
import { frame, pending } from './shared.ts';

export function accordion(t: KitTokens): ComponentSkinParts {
  const {
    colors: c,
    density: { compact, regular },
    space: s,
  } = t;
  const rule = t.stroke.hairline;
  const fixed = { flexShrink: 0 };
  const disabled = { textColor: c.disabled };
  const ghost = { bg: c.transparent };
  type Metrics = KitTokens['density']['regular' | 'compact'];
  // Line up the body with the text following the disclosure glyph. Leave the gutter
  // visible to distinguish the nested body from its sibling triggers.
  const body = (m: Metrics) => ({
    left: m.rowInsetX + m.indicator + s.s6,
    right: m.rowInsetX,
    top: m.panelPadBottom,
    bottom: m.panelPadBottom,
  });
  return {
    root: {
      base: { width: 'full' },
      variants: { ghost, separated: { ...ghost, gap: s.s6 } },
    },
    item: {
      base: { width: 'full', borderWidth: { bottom: rule }, borderColor: c.rule },
      variants: { separated: { borderWidth: rule } },
    },
    header: { base: { width: 'full' } },
    trigger: {
      base: {
        width: 'full',
        minHeight: regular.rowH,
        padding: { x: regular.rowInsetX, y: s.s6 },
        gap: s.s8,
        alignItems: 'center',
        justifyContent: 'between',
        cursor: 'pointer',
        textSize: t.fontSize.title,
        lineHeight: t.lineHeight.title,
        fontWeight: t.fontWeight.regular,
        textColor: c.soft,
        bg: c.plate,
        hover: { bg: c.hover, textColor: c.foreground },
        active: { bg: c.press },
      },
      densities: {
        compact: {
          minHeight: compact.rowH,
          padding: { x: compact.rowInsetX, y: s.s4 },
          textSize: t.fontSize.md,
        },
      },
      variants: { ghost },
      states: {
        open: { bg: c.raised, textColor: c.foreground, fontWeight: t.fontWeight.medium },
        selected: {
          bg: c.selected,
          textColor: c.foreground,
          edgeRules: { left: { width: t.stroke.strong, color: c.accent } },
          hover: { bg: c.selectedHover },
        },
        disabled: { ...disabled, cursor: 'not-allowed' },
        focused: { focusRing: frame(t) },
      },
    },
    // Text triangles keep open and closed distinct on hosts that flatten path chevrons.
    indicator: {
      base: {
        ...fixed,
        width: regular.indicator,
        textColor: c.soft,
        textSize: t.fontSize.title,
        alignItems: 'center',
        justifyContent: 'center',
        glyph: { text: '▸' },
      },
      densities: { compact: { width: compact.indicator } },
      states: { open: { glyph: { text: '▾' }, textColor: c.foreground }, disabled },
    },
    identity: {
      base: { ...fixed, width: t.control.iconMd, justifyContent: 'center', textColor: c.soft },
      states: { disabled },
    },
    title: { base: { fontFamily: HEADING_FONT, minWidth: 0, flexGrow: 1, truncate: true } },
    count: {
      base: {
        ...fixed,
        minWidth: s.s32 + s.s4,
        justifyContent: 'end',
        fontFamily: READOUT_FONT,
        textColor: c.soft,
        textSize: t.fontSize.sm,
        lineHeight: t.lineHeight.sm,
        borderWidth: { left: rule },
        borderColor: c.rule,
        padding: { left: s.s8 },
      },
      states: { selected: { textColor: c.foreground }, disabled },
    },
    status: {
      base: {
        ...fixed,
        width: t.control.iconSm,
        justifyContent: 'center',
        textSize: t.fontSize.sm,
        fontWeight: t.fontWeight.semibold,
      },
      tones: {
        neutral: { textColor: c.soft },
        info: { textColor: c.info },
        accent: { textColor: c.accent },
        warning: { textColor: c.warning },
        success: { textColor: c.success },
        danger: { textColor: c.danger },
      },
    },
    spinner: pending(t),
    panel: {
      base: {
        width: 'full',
        bg: c.glass,
        textSize: t.fontSize.md,
        lineHeight: t.lineHeight.body,
        textColor: c.soft,
        padding: body(regular),
        gap: s.s4,
        borderWidth: { top: rule },
        borderColor: c.rule,
      },
      densities: { compact: { padding: body(compact) } },
      variants: { ghost },
    },
  };
}
