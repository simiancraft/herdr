import { describe, expect, test } from 'bun:test';
import type {
  ColorChannelKey,
  ColorChannelMode,
  ColorPickerChangeReason,
  ColorPickerController,
  ColorPickerSwatch,
  HslColor,
  RgbColor,
} from '../../../../src/lib/simian-herdr-ui/components/color-picker/color-picker.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const {
  colorPickerPrimitive,
  createColorPickerController,
  formatHexRgb,
  hslToRgb,
  parseHexColor,
  renderColorPicker,
  rgbToHsl,
} = await import('../../../../src/lib/simian-herdr-ui/components/color-picker/color-picker.ts');
const { COLOR_PICKER_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/color-picker/scene.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findNodeById,
  findNodesByRole,
  findNodesBySlot,
  readLastCallArg,
  roleOfNode,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/color-picker', () => {
  test('round-trips parseHexColor, formatHexRgb, rgbToHsl, and hslToRgb accurately', () => {
    const sky: RgbColor | null = parseHexColor('#38bdf8');
    expect(sky).toEqual({ r: 56, g: 189, b: 248 });
    expect(parseHexColor('38BDF8')).toEqual({ r: 56, g: 189, b: 248 });
    expect(parseHexColor('#3bf')).toEqual({ r: 51, g: 187, b: 255 });
    expect(parseHexColor('0f8')).toEqual({ r: 0, g: 255, b: 136 });
    expect(parseHexColor('#12345')).toBeNull();
    expect(parseHexColor('#GGGGGG')).toBeNull();
    expect(parseHexColor('')).toBeNull();

    expect(formatHexRgb(56, 189, 248)).toBe('#38BDF8');
    expect(formatHexRgb(-10, 300, 12.6)).toBe('#00FF0D');

    const pureRedHsl: HslColor = rgbToHsl(255, 0, 0);
    expect(pureRedHsl).toEqual({ h: 0, s: 100, l: 50 });
    expect(hslToRgb(0, 100, 50)).toEqual({ r: 255, g: 0, b: 0 });
    expect(rgbToHsl(0, 255, 0)).toEqual({ h: 120, s: 100, l: 50 });
    expect(hslToRgb(120, 100, 50)).toEqual({ r: 0, g: 255, b: 0 });
    expect(rgbToHsl(0, 0, 255)).toEqual({ h: 240, s: 100, l: 50 });
    expect(hslToRgb(240, 100, 50)).toEqual({ r: 0, g: 0, b: 255 });
    expect(rgbToHsl(128, 128, 128)).toEqual({ h: 0, s: 0, l: 50 });

    const skyHsl = rgbToHsl(56, 189, 248);
    const roundTripped = hslToRgb(skyHsl.h, skyHsl.s, skyHsl.l);
    expect(Math.abs(roundTripped.r - 56)).toBeLessThanOrEqual(3);
    expect(Math.abs(roundTripped.g - 189)).toBeLessThanOrEqual(3);
    expect(Math.abs(roundTripped.b - 248)).toBeLessThanOrEqual(3);
  });

  test('synchronizes hex text input, channel sliders, live swatch, and preset swatches bidirectionally', () => {
    const controller: ColorPickerController = createColorPickerController();
    const log: Array<{ value: string; reason: ColorPickerChangeReason }> = [];
    const customPresets: readonly ColorPickerSwatch[] = [
      { value: '#38bdf8', label: 'Sky' },
      { value: '#4ade80', label: 'Mint' },
      { value: '#fbbf24', label: 'Amber' },
    ];
    const mode: ColorChannelMode = 'rgb';

    const view = mountKit((ctx) =>
      renderColorPicker(ctx, {
        id: 'cp-sync',
        ariaLabel: 'Primary tint',
        defaultValue: '#38bdf8',
        channelMode: mode,
        presets: customPresets,
        controller,
        onValueChange: (value, details) => {
          log.push({ value, reason: details.reason });
        },
      }),
    );

    try {
      expect(colorPickerPrimitive.definitionName).toBe('color-picker');
      const swatch = findNodeById(view.root(), 'cp-sync-swatch');
      expect(swatch).not.toBeNull();
      expect(swatch !== null ? readLastCallArg(swatch, 'bg') : null).toBe('#38BDF8');
      expect(swatch !== null ? attrOfNode(swatch, 'aria-label') : null).toBe(
        'Selected color #38BDF8',
      );
      expect(findNodeById(view.root(), 'cp-sync-hostNote')).not.toBeNull();
      expect(collectNodeText(view.root()).join(' ')).toContain('OS screen eyedropper unavailable');

      // Step the Red slider up by 1 and verify swatch, hex input, and readout all update live.
      view.focus('cp-sync-channel-r-thumb');
      view.pressKey('ArrowRight');
      expect(controller.call((api) => api.getValue())).toBe('#39BDF8');
      const swatchAfterSlider = findNodeById(view.root(), 'cp-sync-swatch');
      expect(swatchAfterSlider !== null ? readLastCallArg(swatchAfterSlider, 'bg') : null).toBe(
        '#39BDF8',
      );
      expect(
        collectNodeText(findNodeById(view.root(), 'cp-sync-hex-surface') as never).join(''),
      ).toBe('#39BDF8');
      expect(
        collectNodeText(findNodeById(view.root(), 'cp-sync-metaReadout') as never).join(''),
      ).toContain('RGB(57, 189, 248)');

      // Click the Mint preset swatch and verify RGB sliders and hex input update live.
      view.click('cp-sync-presetSwatch-4ADE80');
      expect(controller.call((api) => api.getValue())).toBe('#4ADE80');
      expect(
        attrOfNode(findNodeById(view.root(), 'cp-sync-channel-r-thumb') as never, 'aria-valuenow'),
      ).toBe('74');
      expect(
        attrOfNode(findNodeById(view.root(), 'cp-sync-channel-g-thumb') as never, 'aria-valuenow'),
      ).toBe('222');
      expect(
        attrOfNode(findNodeById(view.root(), 'cp-sync-channel-b-thumb') as never, 'aria-valuenow'),
      ).toBe('128');
      expect(
        attrOfNode(
          findNodeById(view.root(), 'cp-sync-presetSwatch-4ADE80') as never,
          'aria-checked',
        ),
      ).toBe('true');

      // Type a 3-digit shorthand hex into the text input, then press Enter to canonicalize.
      view.focus('cp-sync-hex-editor');
      view.pressKey('a', { control: true });
      for (const ch of ['#', 'f', '0', 'a']) {
        view.pressKey(ch);
      }
      expect(controller.call((api) => api.getValue())).toBe('#FF00AA');
      expect(readLastCallArg(findNodeById(view.root(), 'cp-sync-swatch') as never, 'bg')).toBe(
        '#FF00AA',
      );
      expect(
        attrOfNode(findNodeById(view.root(), 'cp-sync-channel-r-thumb') as never, 'aria-valuenow'),
      ).toBe('255');
      view.pressKey('Enter');
      expect(controller.call((api) => api.getDraft())).toBe('#FF00AA');

      // Imperative HSL channel update via controller works too.
      const hueChannel: ColorChannelKey = 'h';
      controller.call((api) => api.setChannel(hueChannel, 120));
      view.rerender();
      expect(controller.call((api) => api.getHsl().h)).toBe(120);
      expect(log.some((entry) => entry.reason === 'channel-slider')).toBe(true);
      expect(log.some((entry) => entry.reason === 'preset-press')).toBe(true);
      expect(log.some((entry) => entry.reason === 'hex-input')).toBe(true);
    } finally {
      view.dispose();
    }
  });

  test('preserves invalid hex drafts with alert feedback without corrupting the last valid swatch', () => {
    const controller = createColorPickerController();
    const view = mountKit((ctx) =>
      renderColorPicker(ctx, {
        id: 'cp-invalid',
        ariaLabel: 'Accent swatch',
        defaultValue: '#38bdf8',
        controller,
      }),
    );

    try {
      view.focus('cp-invalid-hex-editor');
      view.pressKey('Backspace');
      expect(controller.call((api) => api.getDraft())).toBe('#38BDF');
      expect(controller.call((api) => api.isInvalid())).toBe(true);
      expect(controller.call((api) => api.getValue())).toBe('#38BDF8');

      // Last valid committed swatch remains intact.
      const swatch = findNodeById(view.root(), 'cp-invalid-swatch');
      expect(swatch !== null ? readLastCallArg(swatch, 'bg') : null).toBe('#38BDF8');

      // Input exposes aria-invalid and error alert renders the expected message.
      const hexEditor = findNodeById(view.root(), 'cp-invalid-hex-editor');
      expect(hexEditor !== null ? attrOfNode(hexEditor, 'aria-invalid') : null).toBe('true');
      const errorNode = findNodeById(view.root(), 'cp-invalid-error');
      expect(errorNode).not.toBeNull();
      expect(errorNode !== null ? roleOfNode(errorNode) : null).toBe('alert');
      expect(errorNode !== null ? collectNodeText(errorNode).join('') : '').toBe(
        'Enter a 6-digit hex color',
      );

      // Typing a valid final hex digit recovers cleanly and clears the alert.
      view.pressKey('0');
      expect(controller.call((api) => api.isInvalid())).toBe(false);
      expect(controller.call((api) => api.getValue())).toBe('#38BDF0');
      expect(findNodeById(view.root(), 'cp-invalid-error')).toBeNull();
      expect(readLastCallArg(findNodeById(view.root(), 'cp-invalid-swatch') as never, 'bg')).toBe(
        '#38BDF0',
      );
    } finally {
      view.dispose();
    }
  });

  test('supports roving focus across preset swatches and guards readOnly and disabled modes', () => {
    const presets: readonly ColorPickerSwatch[] = [
      { value: '#38bdf8', label: 'Sky' },
      { value: '#4ade80', label: 'Mint', disabled: true },
      { value: '#fbbf24', label: 'Amber' },
      { value: '#f87171', label: 'Coral' },
    ];

    const view = mountKit((ctx) =>
      renderColorPicker(ctx, {
        id: 'cp-roving',
        ariaLabel: 'Palette picker',
        defaultValue: '#38bdf8',
        presets,
      }),
    );

    try {
      const radioGroup = findNodeById(view.root(), 'cp-roving-presets');
      expect(radioGroup !== null ? roleOfNode(radioGroup) : null).toBe('radiogroup');
      const radios = findNodesByRole(view.root(), ['radio']);
      expect(radios.length).toBe(4);
      expect(findNodesBySlot(view.root(), 'color-picker-presetSwatch').length).toBe(4);

      // ArrowRight skips the disabled Mint swatch and selects Amber.
      view.focus('cp-roving-presetSwatch-38BDF8');
      view.pressKey('ArrowRight');
      expect(view.focusedId()).toBe('cp-roving-presetSwatch-FBBF24');
      expect(attrOfNode(view.root(), 'data-value')).toBe('#FBBF24');
      expect(
        attrOfNode(
          findNodeById(view.root(), 'cp-roving-presetSwatch-FBBF24') as never,
          'aria-checked',
        ),
      ).toBe('true');

      // End moves to Coral; Home returns to Sky.
      view.pressKey('End');
      expect(view.focusedId()).toBe('cp-roving-presetSwatch-F87171');
      expect(attrOfNode(view.root(), 'data-value')).toBe('#F87171');

      view.pressKey('Home');
      expect(view.focusedId()).toBe('cp-roving-presetSwatch-38BDF8');
      expect(attrOfNode(view.root(), 'data-value')).toBe('#38BDF8');
    } finally {
      view.dispose();
    }

    // Read-only blocks edits across hex input, sliders, and presets.
    const roCtrl = createColorPickerController();
    const roView = mountKit((ctx) =>
      renderColorPicker(ctx, {
        id: 'cp-ro',
        value: '#38bdf8',
        readOnly: true,
        presets,
        controller: roCtrl,
      }),
    );
    try {
      roView.click('cp-ro-presetSwatch-FBBF24');
      roView.focus('cp-ro-channel-r-thumb');
      roView.pressKey('ArrowRight');
      roView.focus('cp-ro-hex-editor');
      roView.pressKey('Backspace');
      expect(roCtrl.call((api) => api.getValue())).toBe('#38BDF8');
      expect(attrOfNode(roView.root(), 'data-readonly')).toBe('');
    } finally {
      roView.dispose();
    }

    // Disabled exposes aria-disabled and blocks all mutations.
    const disCtrl = createColorPickerController();
    const disView = mountKit((ctx) =>
      renderColorPicker(ctx, {
        id: 'cp-dis',
        value: '#fbbf24',
        disabled: true,
        presets,
        controller: disCtrl,
      }),
    );
    try {
      expect(attrOfNode(disView.root(), 'aria-disabled')).toBe('true');
      disView.click('cp-dis-presetSwatch-38BDF8');
      expect(disCtrl.call((api) => api.setValue('#000000'))).toBe(false);
      expect(disCtrl.call((api) => api.getValue())).toBe('#FBBF24');
    } finally {
      disView.dispose();
    }
  });

  test('supports HSL channel sliders, controlled mode, cancelable onValueChange, and reset', () => {
    let controlledHex = '#38BDF8';
    let cancelNext = false;
    const hslView = mountKit((ctx) =>
      renderColorPicker(ctx, {
        id: 'cp-hsl',
        ariaLabel: 'HSL accent',
        value: controlledHex,
        channelMode: 'hsl',
        onValueChange: (next, details) => {
          if (cancelNext) {
            details.cancel();
            return;
          }
          controlledHex = next;
        },
      }),
    );
    try {
      const hThumb = findNodeById(hslView.root(), 'cp-hsl-channel-h-thumb');
      const sThumb = findNodeById(hslView.root(), 'cp-hsl-channel-s-thumb');
      const lThumb = findNodeById(hslView.root(), 'cp-hsl-channel-l-thumb');
      expect(hThumb).not.toBeNull();
      expect(sThumb).not.toBeNull();
      expect(lThumb).not.toBeNull();
      expect(hThumb !== null ? attrOfNode(hThumb, 'aria-valuetext') : null).toBe('198°');

      // Cancelable onValueChange blocks slider updates cleanly.
      cancelNext = true;
      hslView.focus('cp-hsl-channel-h-thumb');
      hslView.pressKey('ArrowRight');
      expect(controlledHex).toBe('#38BDF8');

      // Unblocked Hue step updates controlled value and live swatch.
      cancelNext = false;
      hslView.pressKey('PageUp');
      expect(controlledHex).not.toBe('#38BDF8');
      expect(readLastCallArg(findNodeById(hslView.root(), 'cp-hsl-swatch') as never, 'bg')).toBe(
        controlledHex,
      );
    } finally {
      hslView.dispose();
    }

    // Uncontrolled reset restores initial color and clears invalid draft.
    const ctrl = createColorPickerController();
    const resetView = mountKit((ctx) =>
      renderColorPicker(ctx, {
        id: 'cp-reset',
        defaultValue: '#4ade80',
        controller: ctrl,
      }),
    );
    try {
      ctrl.call((api) => api.setHexDraft('xyz'));
      expect(ctrl.call((api) => api.isInvalid())).toBe(true);
      ctrl.call((api) => api.setValue('#FF0000'));
      expect(ctrl.call((api) => api.getValue())).toBe('#FF0000');
      ctrl.call((api) => api.reset());
      expect(ctrl.call((api) => api.getValue())).toBe('#4ADE80');
      expect(ctrl.call((api) => api.isInvalid())).toBe(false);
    } finally {
      resetView.dispose();
    }
  });

  test('the compact picker fits a card of 212 px, with its presets in as many rows as they need', () => {
    const presets = Array.from({ length: 10 }, (_unused, at) => ({
      value: `#38bd${10 + at}`,
      label: `Color ${at}`,
    }));
    const view = mountKit((ctx) =>
      renderColorPicker(ctx, { id: 'cp-narrow', density: 'compact', presets }),
    );
    try {
      const callsOf = (id: string) => findNodeById(view.root(), id)?.calls ?? [];
      const least = callsOf('cp-narrow').find(({ method }) => method === 'min_w')?.args[0];
      expect(Number(least)).toBeLessThanOrEqual(212);
      expect(callsOf('cp-narrow-presets').map(({ method }) => method)).toContain('flex_wrap');
    } finally {
      view.dispose();
    }
  });

  test('is listed in the catalogue', () => {
    expect(COLOR_PICKER_CATALOGUE_ENTRY.id).toBe('color-picker');
    expect(COLOR_PICKER_CATALOGUE_ENTRY.title).toBe('Color Picker');
    expect(COLOR_PICKER_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(COLOR_PICKER_CATALOGUE_ENTRY.scenes.length).toBe(3);
  });
});
