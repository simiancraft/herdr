import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { labelValuePrimitive, renderLabelValue } = await import(
  '../../../../src/lib/simian-herdr-ui/components/label-value/label-value.ts'
);
const { LABEL_VALUE_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/label-value/scene.ts'
);
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  attrOfNode,
  collectNodeText,
  findDuplicateIds,
  findNodesBySlot,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/label-value', () => {
  test('renders inline telemetry row with glyph, soft caption, end-aligned truncating value, and caption unit', () => {
    const tokens = resolveKitTokens();
    const view = mountKit((ctx) =>
      renderLabelValue(ctx, {
        id: 'lv-temp',
        glyphText: '▼',
        label: 'Surface Temp',
        value: '-14.2',
        unit: '°C',
      }),
    );

    try {
      const root = view.root();
      expect(labelValuePrimitive.definitionName).toBe('label-value');
      expect(roleOfNode(root)).toBe('group');
      expect(attrOfNode(root, 'data-layout')).toBe('inline');
      expect(attrOfNode(root, 'aria-label')).toBe('Surface Temp: -14.2 °C');
      expect(tabStopInfoOf(root)).toEqual({ tabIndex: null, tabStop: false });

      const labelGroup = findNodesBySlot(root, 'label-value-labelGroup')[0];
      expect(labelGroup).toBeDefined();
      if (labelGroup !== undefined) {
        expect(readLastCallArg(labelGroup, 'gap')).toBe(tokens.space.s4);
      }

      const glyph = findNodesBySlot(root, 'label-value-glyph')[0];
      expect(glyph).toBeDefined();
      if (glyph !== undefined) {
        expect(roleOfNode(glyph)).toBe('presentation');
        expect(readLastCallArg(glyph, 'w')).toBe(tokens.density.regular.glyph);
        expect(readLastCallArg(glyph, 'h')).toBe(tokens.density.regular.glyph);
        expect(collectNodeText(glyph)).toEqual(['▼']);
      }

      const caption = findNodesBySlot(root, 'label-value-caption')[0];
      expect(caption).toBeDefined();
      if (caption !== undefined) {
        expect(roleOfNode(caption)).toBe('term');
        expect(collectNodeText(caption)).toEqual(['Surface Temp']);
        expect(readLastCallArg(caption, 'text_color')).toBe(tokens.colors.soft);
        expect(readLastCallArg(caption, 'text_size')).toBe(tokens.fontSize.sm);
        expect(readLastCallArg(caption, 'font_weight')).toBe(tokens.fontWeight.medium);
      }

      const valueGroup = findNodesBySlot(root, 'label-value-valueGroup')[0];
      expect(valueGroup).toBeDefined();
      if (valueGroup !== undefined) {
        expect(valueGroup.calls.some((c) => c.method === 'justify_end')).toBe(true);
      }

      const value = findNodesBySlot(root, 'label-value-value')[0];
      expect(value).toBeDefined();
      if (value !== undefined) {
        expect(roleOfNode(value)).toBe('definition');
        expect(collectNodeText(value)).toEqual(['-14.2']);
        expect(readLastCallArg(value, 'text_color')).toBe(tokens.colors.foreground);
        expect(readLastCallArg(value, 'text_size')).toBe(tokens.fontSize.md);
        expect(readLastCallArg(value, 'line_height')).toBe(`${tokens.lineHeight.body}px`);
        expect(value.calls.some((c) => c.method === 'truncate')).toBe(true);
        expect(value.tooltipText).toBe('-14.2 °C');
      }

      const unit = findNodesBySlot(root, 'label-value-unit')[0];
      expect(unit).toBeDefined();
      if (unit !== undefined) {
        expect(collectNodeText(unit)).toEqual(['°C']);
        expect(readLastCallArg(unit, 'text_color')).toBe(tokens.colors.soft);
        expect(readLastCallArg(unit, 'text_size')).toBe(tokens.fontSize.xs);
        expect(readLastCallArg(unit, 'font_weight')).toBe(tokens.fontWeight.medium);
      }

      expect(findNodesBySlot(root, 'label-value-spinner').length).toBe(0);
    } finally {
      view.dispose();
    }
  });

  test('renders Not reported in unknown ink and omits unit when value is null or missing is true', () => {
    const tokens = resolveKitTokens();

    const nullView = mountKit((ctx) =>
      renderLabelValue(ctx, {
        id: 'lv-null',
        label: 'Beacon Drift',
        value: null,
        unit: 'ms',
      }),
    );
    try {
      const root = nullView.root();
      expect(attrOfNode(root, 'data-missing')).toBe('');
      expect(findNodesBySlot(root, 'label-value-glyph').length).toBe(0);
      expect(findNodesBySlot(root, 'label-value-unit').length).toBe(0);

      const value = findNodesBySlot(root, 'label-value-value')[0];
      expect(value).toBeDefined();
      if (value !== undefined) {
        expect(attrOfNode(value, 'data-missing')).toBe('');
        expect(collectNodeText(value)).toEqual(['Not reported']);
        expect(readLastCallArg(value, 'text_color')).toBe(tokens.colors.unknown);
        expect(value.tooltipText).toBe('Not reported');
      }
    } finally {
      nullView.dispose();
    }

    const explicitMissingView = mountKit((ctx) =>
      renderLabelValue(ctx, {
        id: 'lv-missing-flag',
        label: 'Telemetry Feed',
        value: 42,
        unit: 'Hz',
        missing: true,
        tone: 'success',
      }),
    );
    try {
      const root = explicitMissingView.root();
      expect(findNodesBySlot(root, 'label-value-unit').length).toBe(0);
      const value = findNodesBySlot(root, 'label-value-value')[0];
      expect(value !== undefined ? collectNodeText(value) : []).toEqual(['Not reported']);
      expect(value !== undefined ? readLastCallArg(value, 'text_color') : undefined).toBe(
        tokens.colors.unknown,
      );
    } finally {
      explicitMissingView.dispose();
    }

    const zeroView = mountKit((ctx) =>
      renderLabelValue(ctx, {
        id: 'lv-zero',
        label: 'Packet Loss',
        value: 0,
        unit: '%',
      }),
    );
    try {
      const root = zeroView.root();
      expect(attrOfNode(root, 'data-missing')).toBeUndefined();
      expect(findNodesBySlot(root, 'label-value-unit').length).toBe(1);
      const value = findNodesBySlot(root, 'label-value-value')[0];
      expect(value !== undefined ? collectNodeText(value) : []).toEqual(['0']);
      expect(value?.tooltipText).toBe('0%');
    } finally {
      zeroView.dispose();
    }
  });

  test('exposes full value via tooltip for long truncating text and honors explicit tooltip override', () => {
    const longValue = 'deep-sector-telemetry-collector-alpha-09.mesh.local';
    const autoTooltipView = mountKit((ctx) =>
      renderLabelValue(ctx, {
        id: 'lv-long',
        label: 'Active Relay',
        value: longValue,
      }),
    );
    try {
      const value = findNodesBySlot(autoTooltipView.root(), 'label-value-value')[0];
      expect(value).toBeDefined();
      if (value !== undefined) {
        expect(value.calls.some((c) => c.method === 'truncate')).toBe(true);
        expect(value.tooltipText).toBe(longValue);
      }
    } finally {
      autoTooltipView.dispose();
    }

    const explicitTooltipView = mountKit((ctx) =>
      renderLabelValue(ctx, {
        id: 'lv-explicit-tip',
        label: 'Active Relay',
        value: longValue,
        tooltip: 'Primary ingest node in sector 09',
      }),
    );
    try {
      const root = explicitTooltipView.root();
      const value = findNodesBySlot(root, 'label-value-value')[0];
      expect(root.tooltipText).toBe('Primary ingest node in sector 09');
      expect(value?.tooltipText).toBe('Primary ingest node in sector 09');
    } finally {
      explicitTooltipView.dispose();
    }
  });

  test('supports stacked layout, compact and regular density, glyph icons, pending spinner, and visible disabled state', () => {
    const tokens = resolveKitTokens();

    const stackedCompact = mountKit((ctx) =>
      renderLabelValue(ctx, {
        id: 'lv-stacked',
        layout: 'stacked',
        density: 'compact',
        glyphIcon: 'icons/signal.svg',
        label: 'Uplink',
        value: '412',
        unit: 'ms',
        pending: true,
        disabled: true,
      }),
    );
    try {
      const root = stackedCompact.root();
      expect(attrOfNode(root, 'data-layout')).toBe('stacked');
      expect(attrOfNode(root, 'aria-busy')).toBe('true');
      expect(attrOfNode(root, 'data-disabled')).toBe('');
      expect(readLastCallArg(root, 'min_h')).toBe(tokens.density.compact.hitH);
      expect(readLastCallArg(root, 'opacity')).toBeUndefined();

      const glyph = findNodesBySlot(root, 'label-value-glyph')[0];
      expect(glyph).toBeDefined();
      if (glyph !== undefined) {
        expect(readLastCallArg(glyph, 'w')).toBe(tokens.density.compact.glyph);
        expect(readLastCallArg(glyph, 'h')).toBe(tokens.density.compact.glyph);
      }

      const valueGroup = findNodesBySlot(root, 'label-value-valueGroup')[0];
      expect(valueGroup).toBeDefined();
      if (valueGroup !== undefined) {
        expect(valueGroup.calls.some((c) => c.method === 'justify_start')).toBe(true);
      }

      const value = findNodesBySlot(root, 'label-value-value')[0];
      expect(value !== undefined ? readLastCallArg(value, 'text_color') : undefined).toBe(
        tokens.colors.foreground,
      );

      expect(findNodesBySlot(root, 'label-value-spinner').length).toBe(1);
    } finally {
      stackedCompact.dispose();
    }
  });

  test('syncs primitive API and renders every scene in LABEL_VALUE_CATALOGUE_ENTRY without duplicate IDs', () => {
    const inst = labelValuePrimitive.create({
      id: 'lv-api',
      label: 'Temp',
      value: '-14.2',
      unit: '°C',
    });
    expect(inst.api.getValue()).toBe('-14.2');
    expect(inst.api.getDisplayValue()).toBe('-14.2');
    expect(inst.api.getFullValueText()).toBe('-14.2 °C');
    expect(inst.api.getLayout()).toBe('inline');
    expect(inst.api.isMissing()).toBe(false);
    expect(inst.api.isPending()).toBe(false);

    inst.api.setValue(null);
    expect(inst.api.isMissing()).toBe(true);
    expect(inst.api.getDisplayValue()).toBe('Not reported');
    expect(inst.api.getFullValueText()).toBe('Not reported');

    inst.api.setLayout('stacked');
    expect(inst.api.getLayout()).toBe('stacked');

    inst.setOptions({
      id: 'lv-api',
      label: 'Temp',
      value: 21.5,
      unit: '°C',
      pending: true,
    });
    expect(inst.api.isMissing()).toBe(false);
    expect(inst.api.isPending()).toBe(true);
    expect(inst.api.getDisplayValue()).toBe('21.5');
    inst.destroy();

    expect(LABEL_VALUE_CATALOGUE_ENTRY.category).toBe('basics');
    for (const scene of LABEL_VALUE_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      try {
        expect(view.root().childNodes.length).toBeGreaterThan(0);
        expect(findDuplicateIds(view.root())).toEqual([]);
      } finally {
        view.dispose();
      }
    }
  });
});
