import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Color } from 'gpui-kit';
import type { FactoryLoaderHost } from '../../../../../src/mods/simian-space/io/async-host.ts';
import type { Backgrounds } from '../../../../../src/mods/simian-space/model/backgrounds.ts';
import type {
  FactoryLooksDoc,
  ResolvedFactoryLook,
} from '../../../../../src/mods/simian-space/model/factory/looks.ts';
import type {
  FactoryLooksController as FactoryLooksControllerType,
  FactoryLooksIoDeps,
} from '../../../../../src/mods/simian-space/runtime/factory-looks.ts';
import type { createFactoryLooksRegistrationAdapter as CreateAdapterFn } from '../../../../../src/mods/simian-space/runtime/factory-looks-view.ts';
import type { PlaceSkies as PlaceSkiesType } from '../../../../../src/mods/simian-space/runtime/place-skies.ts';
import { findNodes } from '../../../../drawn-tree.ts';
import {
  collectText,
  findById,
  herdrMock,
  importMod,
  installKitStandin,
  makeFakeContext,
  makeFakeInputState,
  type RecordedNode,
  resetHerdrMock,
} from '../../kit-standin.ts';
import { taskTracker } from '../../settle.ts';

await installKitStandin();

const {
  assignFactoryLooks,
  chooseFactoryColor,
  chooseFactoryPicture,
  EMPTY_FACTORY_LOOKS,
  FACTORY_BROKEN_PICTURE_NOTICE,
  FACTORY_LOOK_SWATCHES,
  FACTORY_SKY_COUNT,
  FACTORY_SKY_PRESETS,
  factorySkyPreviewFocus,
  isOwnedFactoryPictureFile,
  oklabDistance,
  pruneFactoryLooks,
  resetFactoryLookToDefaults,
  resolveFactoryLook,
  resolveFactoryLooksMap,
} = await import('../../../../../src/mods/simian-space/model/factory/looks.ts');
const { looksReadable, readFactoryLooks, serializeFactoryLooks } = await import(
  '../../../../../src/mods/simian-space/model/factory/looks-file.ts'
);

const { SVG_EFFECT_NOTICE } = await import(
  '../../../../../src/mods/simian-space/model/factory/svg-risk.ts'
);

const PLAIN_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="36"><rect width="64" height="36"/></svg>';
const CLOSING_SVG = PLAIN_SVG.replace(
  '<rect',
  '<filter id="f"><feDisplacementMap in="SourceGraphic" in2="SourceGraphic" scale="9"/></filter><rect filter="url(#f)"',
);

const noRest = () => Promise.resolve();

const {
  inspectFactoryPictureBytes,
  MAX_FACTORY_PICTURE_BYTES,
  MAX_FACTORY_PICTURE_SIDE_PX,
  MAX_FACTORY_SVG_BYTES,
} = await import('../../../../../src/mods/simian-space/model/factory/picture-header.ts');

const {
  cleanupUnreferencedOwnedPictures,
  checkFactoryPictureFiles,
  loadFactoryLooks,
  pickAndCopyFactoryPicture,
  updateFactoryLooks,
} = await importMod<{
  cleanupUnreferencedOwnedPictures: (
    doc: FactoryLooksDoc,
    candidates?: readonly string[],
  ) => Promise<void>;
  checkFactoryPictureFiles: (doc: FactoryLooksDoc) => Promise<Map<string, string | null>>;
  loadFactoryLooks: () => Promise<FactoryLooksDoc>;
  pickAndCopyFactoryPicture: (
    factoryId: string,
    rest: () => Promise<void>,
    picker?: () => Promise<string[] | null>,
  ) => Promise<
    | { kind: 'cancelled' }
    | { kind: 'rejected'; message: string }
    | { kind: 'imported'; file: string; path: string }
  >;
  updateFactoryLooks: (fn: (doc: FactoryLooksDoc) => FactoryLooksDoc) => Promise<FactoryLooksDoc>;
}>('io/factory-looks.ts');

const { FactoryLooksController } = await importMod<{
  FactoryLooksController: new (deps?: FactoryLooksIoDeps) => FactoryLooksControllerType;
}>('runtime/factory-looks.ts');
const { PlaceSkyStore } = await importMod<{
  PlaceSkyStore: new () => {
    forFactorySlot(slot: number, current: () => boolean): Promise<string | null>;
    forFactoryPreviewSlot(slot: number, current: () => boolean): Promise<string | null>;
  };
}>('io/place-skies.ts');
const { createFactoryLooksRegistrationAdapter } = await importMod<{
  createFactoryLooksRegistrationAdapter: typeof CreateAdapterFn;
}>('runtime/factory-looks-view.ts');
const { renderRegistration } = await importMod<{
  renderRegistration: (...args: unknown[]) => RecordedNode;
}>('runtime/registration-view.ts');
const { PlaceSkies } = await importMod<{
  PlaceSkies: new (...args: ConstructorParameters<typeof PlaceSkiesType>) => PlaceSkiesType;
}>('runtime/place-skies.ts');
const { buildDemoSnapshot } = await import('../../../../../src/mods/simian-space/model/demo.ts');
const { buildFocusPath } = await import('../../../../../src/mods/simian-space/model/focus/path.ts');
const { shellModePresentation } = await import(
  '../../../../../src/mods/simian-space/model/mode.ts'
);
const { indexSnapshot } = await import(
  '../../../../../src/mods/simian-space/model/select/snapshot-index.ts'
);
const { contrastRatio, TEXT_SIZE, uiTokens } = await import(
  '../../../../../src/mods/simian-space/ui/tokens.ts'
);
const { renderFactoryOverview } = await importMod<{
  renderFactoryOverview: (...args: unknown[]) => RecordedNode;
}>('views/factory/parts/overview.ts');
const { renderFactoryCanvas } = await importMod<{
  renderFactoryCanvas: (props: unknown) => RecordedNode;
}>('views/factory/index.ts');
const { renderEmptyReadyState, renderStaleBanner } = await importMod<{
  renderEmptyReadyState: (...args: unknown[]) => RecordedNode;
  renderStaleBanner: (...args: unknown[]) => RecordedNode;
}>('views/factory/parts/state-view.ts');
const { renderFactoryRailCard } = await importMod<{
  renderFactoryRailCard: (...args: unknown[]) => RecordedNode;
}>('views/shell/parts/factory-rail-card.ts');
const { renderWorkspaceShell } = await importMod<{
  renderWorkspaceShell: (props: unknown) => RecordedNode;
}>('views/shell/index.ts');
const { SIMIAN_SPACE_SKIN } = await import(
  '../../../../../src/lib/simian-herdr-ui/skins/simian-space/skin.ts'
);
const { simianSpaceTokens } = await import(
  '../../../../../src/lib/simian-herdr-ui/skins/tokens.ts'
);

interface SimianSpaceInstance {
  init(props: unknown, cx: unknown): void;
  close(cx: unknown): void;
  render(): RecordedNode;
}

const { default: SimianSpace } = await importMod<{ default: new () => SimianSpaceInstance }>(
  'main.ts',
);

function hexToRgb(hex: string): [number, number, number, number] {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  const a = clean.length >= 8 ? Number.parseInt(clean.slice(6, 8), 16) / 255 : 1;
  return [r, g, b, a];
}

function compositeOver(fgHex: string, bgHex: string): Color {
  const [fr, fg, fb, fa] = hexToRgb(fgHex);
  const [br, bg, bb] = hexToRgb(bgHex);
  const r = Math.round(fr * fa + br * (1 - fa));
  const g = Math.round(fg * fa + bg * (1 - fa));
  const b = Math.round(fb * fa + bb * (1 - fa));
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}` as Color;
}

function rgbToHue(hex: string): { h: number; s: number; l: number } {
  const [r8, g8, b8] = hexToRgb(hex);
  const r = r8 / 255;
  const g = g8 / 255;
  const b = b8 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s, l };
}

function makePngBytes(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(33);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  buf.set([0x00, 0x00, 0x00, 0x0d], 8);
  buf.set([0x49, 0x48, 0x44, 0x52], 12);
  buf[16] = (width >>> 24) & 0xff;
  buf[17] = (width >>> 16) & 0xff;
  buf[18] = (width >>> 8) & 0xff;
  buf[19] = width & 0xff;
  buf[20] = (height >>> 24) & 0xff;
  buf[21] = (height >>> 16) & 0xff;
  buf[22] = (height >>> 8) & 0xff;
  buf[23] = height & 0xff;
  buf[24] = 8;
  buf[25] = 2;
  return buf;
}

function makeJpegBytes(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(24);
  buf.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46], 0);
  buf.set([0xff, 0xc0, 0x00, 0x0b, 0x08], 8);
  buf[13] = (height >>> 8) & 0xff;
  buf[14] = height & 0xff;
  buf[15] = (width >>> 8) & 0xff;
  buf[16] = width & 0xff;
  buf[17] = 3;
  buf.set([0xff, 0xd9], 22);
  return buf;
}

function makeWebpLossyBytes(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(30);
  const ascii = (s: string, offset: number) => {
    for (let i = 0; i < s.length; i += 1) buf[offset + i] = s.charCodeAt(i);
  };
  ascii('RIFF', 0);
  ascii('WEBP', 8);
  ascii('VP8 ', 12);
  buf[23] = 0x9d;
  buf[24] = 0x01;
  buf[25] = 0x2a;
  buf[26] = width & 0xff;
  buf[27] = (width >>> 8) & 0x3f;
  buf[28] = height & 0xff;
  buf[29] = (height >>> 8) & 0x3f;
  return buf;
}

function makeWebpLosslessBytes(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(25);
  const ascii = (s: string, offset: number) => {
    for (let i = 0; i < s.length; i += 1) buf[offset + i] = s.charCodeAt(i);
  };
  ascii('RIFF', 0);
  ascii('WEBP', 8);
  ascii('VP8L', 12);
  buf[20] = 0x2f;
  const bits = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14);
  buf[21] = bits & 0xff;
  buf[22] = (bits >>> 8) & 0xff;
  buf[23] = (bits >>> 16) & 0xff;
  buf[24] = (bits >>> 24) & 0xff;
  return buf;
}

function makeWebpVp8xBytes(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(30);
  const ascii = (s: string, offset: number) => {
    for (let i = 0; i < s.length; i += 1) buf[offset + i] = s.charCodeAt(i);
  };
  ascii('RIFF', 0);
  ascii('WEBP', 8);
  ascii('VP8X', 12);
  const wMinus1 = width - 1;
  const hMinus1 = height - 1;
  buf[24] = wMinus1 & 0xff;
  buf[25] = (wMinus1 >>> 8) & 0xff;
  buf[26] = (wMinus1 >>> 16) & 0xff;
  buf[27] = hMinus1 & 0xff;
  buf[28] = (hMinus1 >>> 8) & 0xff;
  buf[29] = (hMinus1 >>> 16) & 0xff;
  return buf;
}

function encodeAscii(text: string): Uint8Array {
  return new Uint8Array(Array.from(text, (ch) => ch.charCodeAt(0)));
}

describe('factory looks palette, non-color marks, and immutable registration-order defaults', () => {
  test('ten swatches exclude amber, red, done-green, and selection cyan and carry unique marks and dashes', () => {
    expect(FACTORY_LOOK_SWATCHES).toHaveLength(10);
    expect(FACTORY_SKY_PRESETS).toHaveLength(FACTORY_SKY_COUNT);

    const ids = new Set(FACTORY_LOOK_SWATCHES.map((s) => s.id));
    const hexes = new Set(FACTORY_LOOK_SWATCHES.map((s) => s.hex.toLowerCase()));
    const marks = new Set(FACTORY_LOOK_SWATCHES.map((s) => s.mark));
    const dashNames = new Set(FACTORY_LOOK_SWATCHES.map((s) => s.dashName));
    expect(ids.size).toBe(10);
    expect(hexes.size).toBe(10);
    expect(marks.size).toBe(10);
    expect(dashNames.size).toBe(10);

    for (const swatch of FACTORY_LOOK_SWATCHES) {
      const { h } = rgbToHue(swatch.hex);
      // Forbidden: red [345..360, 0..18], amber/orange/gold [18..58], emerald/done-green [105..175], selection cyan [180..205]
      const inRed = h >= 345 || h <= 18;
      const inAmber = h > 18 && h < 58;
      const inEmerald = h >= 105 && h <= 175;
      const inCyan = h >= 180 && h <= 205;
      expect(inRed || inAmber || inEmerald || inCyan).toBe(false);
      // Strong stroke/chart visibility against dark panels
      expect(contrastRatio(swatch.hex as Color, '#0a1120')).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('assigned defaults in registration order never recolor or re-sky existing factories when adding or removing neighbors', () => {
    const step1 = assignFactoryLooks(EMPTY_FACTORY_LOOKS, ['fac-alpha', 'fac-beta', 'fac-gamma']);
    expect(step1.changed).toBe(true);
    const lookAlpha1 = resolveFactoryLook(step1.doc, 'fac-alpha');
    const lookBeta1 = resolveFactoryLook(step1.doc, 'fac-beta');
    const lookGamma1 = resolveFactoryLook(step1.doc, 'fac-gamma');

    expect(new Set([lookAlpha1.colorId, lookBeta1.colorId, lookGamma1.colorId]).size).toBe(3);
    expect(
      new Set([lookAlpha1.assignedSky, lookBeta1.assignedSky, lookGamma1.assignedSky]).size,
    ).toBe(3);
    expect(lookAlpha1.hasCustomColor).toBe(false);
    expect(lookAlpha1.hasCustomPicture).toBe(false);

    // Prepending an earlier-sorting id and appending new ids must not move existing assignments
    const step2 = assignFactoryLooks(step1.doc, [
      'aaa-first',
      'fac-alpha',
      'fac-beta',
      'fac-gamma',
      'zzz-last',
    ]);
    expect(resolveFactoryLook(step2.doc, 'fac-alpha').colorId).toBe(lookAlpha1.colorId);
    expect(resolveFactoryLook(step2.doc, 'fac-alpha').assignedSky).toBe(lookAlpha1.assignedSky);
    expect(resolveFactoryLook(step2.doc, 'fac-beta').colorId).toBe(lookBeta1.colorId);
    expect(resolveFactoryLook(step2.doc, 'fac-gamma').colorId).toBe(lookGamma1.colorId);

    // Removing fac-beta and adding another factory still preserves fac-alpha and fac-gamma
    const afterRemove = pruneFactoryLooks(
      step2.doc,
      new Set(['aaa-first', 'fac-alpha', 'fac-gamma', 'zzz-last']),
    ).doc;
    const step3 = assignFactoryLooks(afterRemove, [
      'aaa-first',
      'fac-alpha',
      'fac-gamma',
      'zzz-last',
      'fac-delta',
    ]);
    expect(resolveFactoryLook(step3.doc, 'fac-alpha').colorId).toBe(lookAlpha1.colorId);
    expect(resolveFactoryLook(step3.doc, 'fac-gamma').colorId).toBe(lookGamma1.colorId);

    // User choice overrides only that factory and resets cleanly back to stored assigned defaults
    const targetColor =
      FACTORY_LOOK_SWATCHES.find((s) => s.id !== lookAlpha1.colorId)?.id ?? 'orchid';
    const targetSky = (lookAlpha1.assignedSky + 5) % FACTORY_SKY_COUNT;
    const customized = chooseFactoryPicture(
      chooseFactoryColor(step3.doc, 'fac-alpha', targetColor),
      'fac-alpha',
      { kind: 'sky', slot: targetSky },
    );
    const customAlpha = resolveFactoryLook(customized, 'fac-alpha');
    expect(customAlpha.colorId).toBe(targetColor);
    expect(customAlpha.hasCustomColor).toBe(true);
    expect(customAlpha.picture).toEqual({ kind: 'sky', slot: targetSky });
    expect(customAlpha.hasCustomPicture).toBe(true);
    expect(resolveFactoryLook(customized, 'fac-gamma').colorId).toBe(lookGamma1.colorId);

    // Round-trip through JSON serialization preserves assigned vs chosen distinction
    const roundTripped = readFactoryLooks(serializeFactoryLooks(customized));
    expect(resolveFactoryLook(roundTripped, 'fac-alpha')).toEqual(customAlpha);

    const reset = resetFactoryLookToDefaults(roundTripped, 'fac-alpha');
    const restoredAlpha = resolveFactoryLook(reset, 'fac-alpha');
    expect(restoredAlpha.colorId).toBe(lookAlpha1.colorId);
    expect(restoredAlpha.picture).toEqual({ kind: 'sky', slot: lookAlpha1.assignedSky });
    expect(restoredAlpha.hasCustomColor).toBe(false);
    expect(restoredAlpha.hasCustomPicture).toBe(false);
  });

  test('five Demo factories receive five distinct colors, marks, and skies on every start', () => {
    const demo = buildDemoSnapshot(1_760_000_000_000);
    expect(demo.factories).toHaveLength(5);
    const looks = resolveFactoryLooksMap(
      EMPTY_FACTORY_LOOKS,
      demo.factories.map((f) => f.id),
    );
    expect(new Set(Array.from(looks.values(), (l) => l.colorId)).size).toBe(5);
    expect(new Set(Array.from(looks.values(), (l) => l.mark)).size).toBe(5);
    expect(new Set(Array.from(looks.values(), (l) => l.assignedSky)).size).toBe(5);
  });
});

describe('picture header validation (<= 8 MiB and <= 4096 px across PNG, JPEG, WebP, and SVG)', () => {
  test('accepts valid PNG, JPEG, WebP (VP8, VP8L, VP8X), and SVG up to 4096 px', () => {
    expect(inspectFactoryPictureBytes(makePngBytes(4096, 2048))).toEqual({
      ok: true,
      format: 'png',
      ext: 'png',
      width: 4096,
      height: 2048,
    });
    expect(inspectFactoryPictureBytes(makeJpegBytes(1920, 4096))).toEqual({
      ok: true,
      format: 'jpeg',
      ext: 'jpg',
      width: 1920,
      height: 4096,
    });
    expect(inspectFactoryPictureBytes(makeWebpLossyBytes(1440, 900))).toEqual({
      ok: true,
      format: 'webp',
      ext: 'webp',
      width: 1440,
      height: 900,
    });
    expect(inspectFactoryPictureBytes(makeWebpLosslessBytes(2560, 1440))).toEqual({
      ok: true,
      format: 'webp',
      ext: 'webp',
      width: 2560,
      height: 1440,
    });
    expect(inspectFactoryPictureBytes(makeWebpVp8xBytes(3840, 2160))).toEqual({
      ok: true,
      format: 'webp',
      ext: 'webp',
      width: 3840,
      height: 2160,
    });
    expect(
      inspectFactoryPictureBytes(
        encodeAscii(
          '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1456 816"><rect width="1456" height="816" fill="#ffffff"/></svg>',
        ),
      ),
    ).toEqual({
      ok: true,
      format: 'svg',
      ext: 'svg',
      width: 1456,
      height: 816,
    });
  });

  test('rejects pictures above 4096 px on the longer side, above 8 MiB, corrupt headers, or unsupported formats with one sentence', () => {
    for (const oversized of [
      makePngBytes(MAX_FACTORY_PICTURE_SIDE_PX + 1, 800),
      makeJpegBytes(800, MAX_FACTORY_PICTURE_SIDE_PX + 1),
      makeWebpLosslessBytes(5000, 1000),
      encodeAscii('<svg xmlns="http://www.w3.org/2000/svg" width="4097" height="512"></svg>'),
    ]) {
      const res = inspectFactoryPictureBytes(oversized);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.message).toContain('4096 px');
      }
    }

    const tooLarge = new Uint8Array(MAX_FACTORY_PICTURE_BYTES + 1);
    tooLarge.set(makePngBytes(128, 128), 0);
    expect(inspectFactoryPictureBytes(tooLarge)).toEqual({
      ok: false,
      message: 'Choose a picture up to 8 MB.',
    });

    const padded = (size: number) =>
      encodeAscii(PLAIN_SVG.replace('<rect', `<!--${'x'.repeat(size)}--><rect`));
    expect(inspectFactoryPictureBytes(padded(MAX_FACTORY_SVG_BYTES))).toEqual({
      ok: false,
      message: 'Choose an SVG picture up to 4 MB, or a PNG up to 8 MB.',
    });
    expect(inspectFactoryPictureBytes(padded(MAX_FACTORY_SVG_BYTES - 1000)).ok).toBe(true);

    expect(inspectFactoryPictureBytes(new Uint8Array(0))).toEqual({
      ok: false,
      message: 'The chosen picture file is empty.',
    });

    expect(inspectFactoryPictureBytes(encodeAscii('GIF89a'))).toEqual({
      ok: false,
      message: 'Choose a PNG, JPEG, WebP, or SVG picture.',
    });

    expect(
      looksReadable(
        JSON.stringify({
          version: 1,
          factories: {
            'f-1': {
              assignedColor: 'cobalt',
              assignedSky: 0,
              chosenPicture: { kind: 'file', file: '../secret.png' },
            },
          },
        }),
      ),
    ).toBe(false);
  });
});

describe('scrim contrast >= 4.5:1 against plain white and black-and-white checkerboard', () => {
  test('panelDenseBg scrim keeps text, textMuted, and textDim >= 4.5:1 over both #ffffff and #000000', () => {
    const t = uiTokens();
    for (const pixelUnderPicture of ['#ffffff', '#000000'] as const) {
      const surface = compositeOver(t.panelDenseBg, pixelUnderPicture);
      expect(contrastRatio(t.text, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.textMuted, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.textDim, surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('custom own pictures mount the workspace sky scrim, suppress procedural stars, and scrim card banners', () => {
    const demo = buildDemoSnapshot(1_760_000_000_000);
    const index = indexSnapshot(demo);
    const t = uiTokens();
    const ownPath = 'data/simian-space/looks/own-fac-nebula-1234abcd.png';
    const doc = chooseFactoryPicture(
      assignFactoryLooks(
        EMPTY_FACTORY_LOOKS,
        demo.factories.map((f) => f.id),
      ).doc,
      'fac-nebula',
      { kind: 'file', file: 'own-fac-nebula-1234abcd.png' },
    );
    const looks = resolveFactoryLooksMap(
      doc,
      demo.factories.map((f) => f.id),
    );

    const overview = renderFactoryOverview(
      t,
      demo.factories,
      demo.capturedAtMs,
      1280,
      800,
      null,
      () => {},
      undefined,
      () => {},
      new Map([['fac-nebula', ownPath]]),
      null,
      looks,
    ) as unknown as RecordedNode;

    const card = findById(overview, 'factory-open-fac-nebula') as RecordedNode;
    const cardImages = findNodes(card, (n) => n.kind === 'image');
    expect(cardImages.map((n) => n.srcPath)).toEqual([ownPath]);

    const noop = () => {};
    const shell = renderWorkspaceShell({
      viewportWidth: 1440,
      viewportHeight: 900,
      placeSky: {
        scene: 'cinder',
        path: ownPath,
        overlays: [],
        customPicture: true,
        topCustomPicture: true,
        preload: null,
        loaded: noop,
      },
      shellProps: {
        t,
        snapshot: demo,
        index,
        tab: 'factories',
        scale: 'all',
        scan: 'activity',
        machineId: null,
        systemId: null,
        planetId: null,
        factoryId: 'fac-nebula',
        factoryLooks: looks,
        canGoBack: true,
        isOverlay: true,
        narrowWindow: false,
        inspectorOpen: false,
        replayEventId: null,
        reducedMotion: false,
        modePresentation: shellModePresentation('demo'),
        nowMs: demo.capturedAtMs,
        handlers: {
          onAddFactory: noop,
          onSelectTab: noop,
          onSelectScan: noop,
          onBack: noop,
          onCrumbUniverse: noop,
          onCrumbMachine: noop,
          onCrumbSystem: noop,
          onOpenNeedsYou: noop,
          onOpenFactoryDecisions: noop,
          onToggleDemo: noop,
          onCloseOverlay: noop,
          onPeerPrev: noop,
          onPeerNext: noop,
          onSelectFactory: noop,
          onSelectReplayEvent: noop,
          onReturnToLive: noop,
          onToggleReducedMotion: noop,
          onOpenAbout: noop,
        },
      },
      canvasZone: findById(overview, 'factory-activity') as never,
      inspectorZone: null,
      actionNotice: null,
      onDismissActionNotice: noop,
      focusHint: null,
      onInspectorMouseDown: noop,
    }) as unknown as RecordedNode;

    const skyScrim = findById(shell, 'simian-space-sky-scrim');
    expect(skyScrim).not.toBeNull();
    const skyZone = findById(shell, 'simian-space-sky') as RecordedNode;
    const starAndGlintAndMeteorLayers = findNodes(
      skyZone,
      (n) =>
        typeof n.srcPath === 'string' &&
        (n.srcPath.includes('-stars.svg') ||
          n.srcPath.includes('sky-glint') ||
          n.srcPath.includes('sky-meteor')),
    );
    expect(starAndGlintAndMeteorLayers).toHaveLength(0);
  });
});

describe('IO persistence, Undo retention, safe file cleanup, and broken-picture fallback', () => {
  let homeDir = '';

  beforeEach(() => {
    resetHerdrMock();
    homeDir = mkdtempSync(join(tmpdir(), 'simian-looks-test-'));
    herdrMock.appHome = () => homeDir;
    herdrMock.checking = () => false;
    herdrMock.readTextFile = (path: string) =>
      Promise.resolve(existsSync(path) ? readFileSync(path, 'utf8') : null);
    herdrMock.writeTextFile = (path: string, text: string, expected: string | null) => {
      const current = existsSync(path) ? readFileSync(path, 'utf8') : null;
      if (current !== expected) return Promise.reject(new Error('CAS mismatch'));
      mkdirSync(join(path, '..'), { recursive: true });
      writeFileSync(path, text, 'utf8');
      return Promise.resolve(null);
    };
  });

  afterEach(() => {
    if (homeDir) rmSync(homeDir, { recursive: true, force: true });
  });

  test('copies picked picture, retains looks while Undo can restore a removed factory, and deletes only owned files after Undo clears', async () => {
    const srcImgPath = join(homeDir, 'source-white.png');
    writeFileSync(srcImgPath, makePngBytes(640, 360));

    const looksDir = join(homeDir, 'data/simian-space/looks');
    mkdirSync(looksDir, { recursive: true });
    const foreignFile = join(looksDir, 'user-keep-me.png');
    writeFileSync(foreignFile, makePngBytes(32, 32));
    expect(isOwnedFactoryPictureFile('user-keep-me.png')).toBe(false);

    const imported = await pickAndCopyFactoryPicture('f-1', noRest, () =>
      Promise.resolve([srcImgPath]),
    );
    expect(imported.kind).toBe('imported');
    if (imported.kind !== 'imported') return;
    expect(isOwnedFactoryPictureFile(imported.file)).toBe(true);
    const copiedAbs = join(looksDir, imported.file);
    expect(existsSync(copiedAbs)).toBe(true);

    await updateFactoryLooks((doc) =>
      chooseFactoryPicture(
        chooseFactoryColor(assignFactoryLooks(doc, ['f-1', 'f-2']).doc, 'f-1', 'cerise'),
        'f-1',
        { kind: 'file', file: imported.file },
      ),
    );

    const controller = new FactoryLooksController();
    const cx = makeFakeContext();
    const tasks = taskTracker();
    const host: FactoryLoaderHost = {
      notify: () => cx.notify(),
      spawn: (fn) => {
        tasks.track(fn(host));
        return { cancel: () => {} };
      },
    };

    controller.prime(host);
    await tasks.settled();

    // Remove f-1 while Undo still holds f-1: entry and copied picture file MUST stay intact
    controller.observeLiveFactories(['f-2'], 'f-1', true, host);
    await tasks.settled();
    expect(existsSync(copiedAbs)).toBe(true);
    expect((await loadFactoryLooks()).entries.get('f-1')?.chosenColor).toBe('cerise');

    // Undo cleared without restoring f-1: owned picture and entry are pruned, foreign file stays
    controller.observeLiveFactories(['f-2'], null, true, host);
    await tasks.settled();
    expect(existsSync(copiedAbs)).toBe(false);
    expect(existsSync(foreignFile)).toBe(true);
    expect((await loadFactoryLooks()).entries.has('f-1')).toBe(false);
    expect((await loadFactoryLooks()).entries.has('f-2')).toBe(true);

    // Direct cleanup sweep also refuses to touch non-owned filenames
    await cleanupUnreferencedOwnedPictures(EMPTY_FACTORY_LOOKS);
    expect(existsSync(foreignFile)).toBe(true);
    controller.close();
  });

  test('a large picture is read in short parts, and copied only after the last one', async () => {
    const bytes = new Uint8Array(3 * 1024 * 1024 + 7);
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = i % 251;
    bytes.set(makePngBytes(64, 36), 0);
    const source = join(homeDir, 'large.png');
    writeFileSync(source, bytes);
    const looksDir = join(homeDir, 'data/simian-space/looks');
    let rests = 0;
    const rest = () => {
      rests += 1;
      expect(existsSync(looksDir)).toBe(false);
      return Promise.resolve();
    };
    const result = await pickAndCopyFactoryPicture('f-1', rest, () => Promise.resolve([source]));
    // Once before the picture is looked at, and before each half MB of its digest.
    expect(rests).toBe(1 + 7);
    // The name of a file chosen before this change stays the same.
    let hash = 2166136261;
    for (const byte of bytes) hash = Math.imul(hash ^ byte, 16777619);
    const digest = ((hash ^ (hash >>> 16)) >>> 0).toString(16).padStart(8, '0');
    expect(result).toMatchObject({ kind: 'imported', file: `own-f-1-${digest}.png` });
    expect(readFileSync(join(looksDir, `own-f-1-${digest}.png`)).equals(bytes)).toBe(true);
  });

  test('the press on Own picture rests in the task that reads the picture', async () => {
    const controller = new FactoryLooksController({
      pickPicture: async (_id, rest) => {
        await rest();
        await rest();
        return { kind: 'cancelled' };
      },
    });
    const tasks = taskTracker();
    const slept: number[] = [];
    const cx = {
      notify: () => {},
      spawn: (run: (task: unknown) => Promise<void>) => tasks.track(run(cx)),
      sleep: (ms: number) => {
        slept.push(ms);
        return Promise.resolve();
      },
    };
    controller.pickOwnPicture('live', 'f-1', cx as never);
    await tasks.settled();
    expect(slept).toEqual([0, 0]);
    controller.close();
  });

  test('an SVG that can close the app is refused when it is chosen, and nothing is copied', async () => {
    const source = join(homeDir, 'chosen.svg');
    writeFileSync(source, CLOSING_SVG, 'utf8');
    expect(await pickAndCopyFactoryPicture('f-1', noRest, () => Promise.resolve([source]))).toEqual(
      {
        kind: 'rejected',
        message: SVG_EFFECT_NOTICE,
      },
    );
    expect(existsSync(join(homeDir, 'data/simian-space/looks'))).toBe(false);
    expect(readFileSync(source, 'utf8')).toBe(CLOSING_SVG);
  });

  test('a saved SVG that can close the app is never drawn; its factory shows the assigned sky, and file and entry stay', async () => {
    const closing = 'own-f-1-11111111.svg';
    const fine = 'own-f-2-22222222.svg';
    const looksDir = join(homeDir, 'data/simian-space/looks');
    mkdirSync(looksDir, { recursive: true });
    writeFileSync(join(looksDir, closing), CLOSING_SVG, 'utf8');
    writeFileSync(join(looksDir, fine), PLAIN_SVG, 'utf8');
    const ids = ['f-1', 'f-2', 'f-3'];
    await updateFactoryLooks((doc) =>
      chooseFactoryPicture(
        chooseFactoryPicture(assignFactoryLooks(doc, ids.slice(0, 2)).doc, 'f-1', {
          kind: 'file',
          file: closing,
        }),
        'f-2',
        { kind: 'file', file: fine },
      ),
    );

    // Looks at every moment the app could draw: after each task, and while the files are read.
    const controller = new FactoryLooksController({
      checkPictures: async (doc) => {
        look();
        const checks = await checkFactoryPictureFiles(doc);
        look();
        return checks;
      },
    });
    const drawn = new Set<string>();
    const look = () => {
      for (const { picture } of controller.resolveMap('live', ids).values())
        if (picture.kind === 'file') drawn.add(picture.file);
    };
    const tasks = taskTracker();
    const host: FactoryLoaderHost = {
      notify: look,
      spawn: (run) => {
        tasks.track(run(host));
        return { cancel: () => {} };
      },
    };
    // The third factory is new, so the looks are also written once on the way.
    controller.observeLiveFactories(ids, null, true, host);
    look();
    expect(drawn.size).toBe(0);
    await tasks.settled();
    look();

    expect([...drawn]).toEqual([fine]);
    const refused = controller.resolveMap('live', ids).get('f-1');
    expect(refused?.picture).toEqual({ kind: 'sky', slot: refused?.assignedSky ?? -1 });
    expect(refused?.brokenPictureNotice).toBe(SVG_EFFECT_NOTICE);
    expect(controller.resolveMap('live', ids).get('f-2')?.brokenPictureNotice).toBeNull();
    expect(readFileSync(join(looksDir, closing), 'utf8')).toBe(CLOSING_SVG);
    expect((await loadFactoryLooks()).entries.get('f-1')?.chosenPicture).toEqual({
      kind: 'file',
      file: closing,
    });
    controller.close();
  });

  test('missing or damaged saved own picture falls back to assigned sky with one sentence in Settings, and damaged looks.json is set aside', async () => {
    const looksJsonPath = join(homeDir, 'data/simian-space/looks.json');
    mkdirSync(join(homeDir, 'data/simian-space/looks'), { recursive: true });
    writeFileSync(looksJsonPath, '{corrupt json', 'utf8');

    const recovered = await loadFactoryLooks();
    expect(recovered.entries.size).toBe(0);
    expect(readFileSync(join(homeDir, 'data/simian-space/looks.unreadable.json'), 'utf8')).toBe(
      '{corrupt json',
    );

    const missingFile = 'own-f-1-deadbeef.png';
    const doc = chooseFactoryPicture(assignFactoryLooks(EMPTY_FACTORY_LOOKS, ['f-1']).doc, 'f-1', {
      kind: 'file',
      file: missingFile,
    });
    const checks = await checkFactoryPictureFiles(doc);
    expect(checks.get(missingFile)).toBe(FACTORY_BROKEN_PICTURE_NOTICE);

    const resolved = resolveFactoryLook(doc, 'f-1', checks);
    expect(resolved.picture).toEqual({ kind: 'sky', slot: resolved.assignedSky });
    expect(resolved.brokenPictureNotice).toBe(FACTORY_BROKEN_PICTURE_NOTICE);

    // Render Settings card with broken picture notice and More > Looks editor
    const controller = new FactoryLooksController();
    const looksMap: ReadonlyMap<string, ResolvedFactoryLook> = new Map([['f-1', resolved]]);
    const adapter = createFactoryLooksRegistrationAdapter({
      mode: 'live',
      controller,
      looks: looksMap,
      skySlotPaths: new Map([[0, 'data/simian-space/looks/sky-slot-0.svg']]),
      kitContext: {
        skin: SIMIAN_SPACE_SKIN,
        tokens: simianSpaceTokens(),
        density: 'compact',
        reducedMotion: true,
      },
    });
    const entry = {
      id: 'f-1',
      name: 'Orbital Forge',
      url: 'https://github.com/orgs/example/projects/1',
      machine: null,
    };
    const state = {
      busy: false,
      menu: 'f-1' as string | null,
      editing: null,
      machine: null,
      message: '',
      register: { version: 1, entries: [entry] },
      lastRead: new Map(),
      found: [],
      discoveryWarning: '',
      draft: '',
      undo: null,
      save: () => {},
      edit: () => {},
      check: () => {},
      find: () => {},
      load: () => {},
      select: () => {},
      submit: () => {},
    };
    const liveSnap = { ...buildDemoSnapshot(1_760_000_000_000), mode: 'live' as const };
    const cardTree = renderRegistration(
      uiTokens(),
      state as never,
      liveSnap,
      makeFakeInputState(),
      new Map(),
      () => {},
      1_760_000_000_000,
      undefined,
      900,
      null,
      adapter,
    ) as unknown as RecordedNode;

    expect(collectText(findById(cardTree, 'registration-broken-look-f-1') as RecordedNode)).toEqual(
      [FACTORY_BROKEN_PICTURE_NOTICE],
    );
    const menu = findById(cardTree, 'registration-menu-f-1') as RecordedNode;
    expect(collectText(menu)).toEqual(['Pause', 'Rename', 'Looks', 'Remove']);

    findById(menu, 'registration-looks-f-1')?.onClick?.({ click_count: 1 }, makeFakeContext());
    expect(controller.openEditorId).toBe('f-1');

    const withEditor = renderRegistration(
      uiTokens(),
      state as never,
      liveSnap,
      makeFakeInputState(),
      new Map(),
      () => {},
      1_760_000_000_000,
      undefined,
      900,
      null,
      createFactoryLooksRegistrationAdapter({
        mode: 'live',
        controller,
        looks: looksMap,
        skySlotPaths: new Map([[0, 'data/simian-space/looks/sky-slot-0.svg']]),
        kitContext: {
          skin: SIMIAN_SPACE_SKIN,
          tokens: simianSpaceTokens(),
          density: 'compact',
          reducedMotion: true,
        },
      }),
    ) as unknown as RecordedNode;

    expect(findById(withEditor, 'registration-looks-panel-f-1')).not.toBeNull();
    expect(findById(withEditor, 'registration-color-f-1')).not.toBeNull();
    expect(findById(withEditor, 'registration-sky-f-1-0')).not.toBeNull();
    expect(findById(withEditor, 'registration-sky-f-1-15')).not.toBeNull();
    expect(findById(withEditor, 'registration-own-picture-f-1')).not.toBeNull();
    controller.close();
  });
});

describe('opened factory paging, native sky blend, and Backgrounds Match screen switch', () => {
  beforeEach(() => {
    resetHerdrMock();
  });

  test('opened factory exposes Previous and Next buttons with neighbor tooltips, focus stops, and PlaceSkies crossfade', () => {
    herdrMock.props = () => ({ demo: true, tab: 'factories' });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = view.render();
      findById(root, 'factory-open-fac-nebula')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();

      const prevBtn = findById(root, 'factory-prev') as RecordedNode;
      const nextBtn = findById(root, 'factory-next') as RecordedNode;
      expect(prevBtn).not.toBeNull();
      expect(nextBtn).not.toBeNull();
      expect(prevBtn.tooltipText).toBe('Previous: Solstice Array');
      expect(nextBtn.tooltipText).toBe('Next: Ember Kiln');

      // Focus path includes factory-prev and factory-next in shell:back-crumbs
      const demo = buildDemoSnapshot(1_760_000_000_000);
      const focusPath = buildFocusPath({
        snapshot: demo,
        index: indexSnapshot(demo),
        tab: 'factories',
        scale: 'all',
        scan: 'activity',
        machineId: null,
        systemId: null,
        planetId: null,
        factoryId: 'fac-nebula',
        canGoBack: true,
        isOverlay: true,
        narrowWindow: false,
        inspectorOpen: false,
        replayEventId: null,
        actionNotice: null,
        modePresentation: shellModePresentation('demo'),
        railWidth: 220,
        canvasWidth: 1220,
        canvasHeight: 800,
      });
      const backStop = focusPath.stops.find((s) => s.id === 'shell:back-crumbs');
      expect(backStop?.members.map((m) => m.id)).toEqual([
        'top-back',
        'factory-prev',
        'factory-next',
      ]);

      // Clicking Next pages to Ember Kiln and updates tooltips
      nextBtn.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(collectText(findById(root, 'view-title') as RecordedNode)).toEqual(['Ember Kiln']);
      expect(findById(root, 'factory-prev')?.tooltipText).toBe('Previous: Aurora Loom');
      expect(findById(root, 'factory-next')?.tooltipText).toBe('Next: Tidal Archive');

      // Clicking Previous twice wraps back through Aurora Loom to Solstice Array
      findById(root, 'factory-prev')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      findById(root, 'factory-prev')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();
      expect(collectText(findById(root, 'view-title') as RecordedNode)).toEqual(['Solstice Array']);
    } finally {
      view.close(cx);
    }
  });

  test('PlaceSkies crossfades between factories without jumping and respects Backgrounds Match screen while keeping factory colors', async () => {
    const demo = buildDemoSnapshot(1_760_000_000_000);
    const doc = chooseFactoryPicture(
      chooseFactoryColor(
        assignFactoryLooks(
          EMPTY_FACTORY_LOOKS,
          demo.factories.map((f) => f.id),
        ).doc,
        'fac-nebula',
        'cerise',
      ),
      'fac-nebula',
      { kind: 'file', file: 'own-fac-nebula-aabbccdd.png' },
    );
    const looks = resolveFactoryLooksMap(
      doc,
      demo.factories.map((f) => f.id),
    );
    const skies = new PlaceSkies(
      {
        forPlace: () => Promise.resolve('data/simian-space/skies/sky-3-1-2.svg'),
        forFactorySlot: (slot) => Promise.resolve(`data/simian-space/looks/sky-slot-${slot}.svg`),
      },
      () => true,
    );
    const cx = makeFakeContext();
    const flush = () => new Promise((r) => setTimeout(r, 10));

    // Factory 1 (own picture) loads and mounts into blend overlay; shooting stars stay away
    let state = skies.present(
      false,
      demo,
      { tab: 'factories', factoryId: 'fac-nebula' },
      undefined,
      1440,
      900,
      looks,
    );
    skies.flush(cx as never);
    await flush();
    state = skies.present(
      false,
      demo,
      { tab: 'factories', factoryId: 'fac-nebula' },
      undefined,
      1440,
      900,
      looks,
    );
    expect(state.preload).toBe('data/simian-space/looks/own-fac-nebula-aabbccdd.png');
    state.loaded(cx as never);
    state = skies.present(
      false,
      demo,
      { tab: 'factories', factoryId: 'fac-nebula' },
      undefined,
      1440,
      900,
      looks,
    );
    expect(state.customPicture).toBe(true);
    expect(state.starReveal).toBeNull();
    expect(state.shootingStar).toBeNull();
    expect(skies.triggerShootingStar(cx as never)).toBeNull();
    expect(state.overlays).toHaveLength(1);
    expect(state.overlays[0]?.path).toBe('data/simian-space/looks/own-fac-nebula-aabbccdd.png');

    // When Settings > Backgrounds sets factory: false ("Match screen"), skies match screen while color stays cerise
    const matchPrefs: Backgrounds = {
      universe: 'cinder',
      tree: 'cinder',
      factories: 'cygnus',
      agents: 'cinder',
      events: 'cinder',
      settings: 'cinder',
      machine: true,
      system: true,
      factory: false,
      reducedMotion: false,
    };
    const matched = skies.present(
      true,
      demo,
      { tab: 'factories', factoryId: 'fac-nebula' },
      matchPrefs,
      1440,
      900,
      looks,
    );
    expect(matched.scene).toBe('cygnus');
    expect(matched.customPicture).toBe(false);
    expect(looks.get('fac-nebula')?.colorId).toBe('cerise');
    skies.close();
  });

  test('2,000 random sets of five factories keep closest pairwise OKLab distance >= 0.099 and never alter stored colors', () => {
    let seed = 0x51a7_2026;
    const nextRand = () => {
      seed = (seed + 0x6d2b79f5) >>> 0;
      let z = seed;
      z = Math.imul(z ^ (z >>> 15), z | 1);
      z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
      return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
    };

    let globalMin = Number.POSITIVE_INFINITY;
    for (let trial = 0; trial < 2000; trial += 1) {
      const ids = Array.from(
        { length: 5 },
        (_, idx) =>
          `org-${Math.floor(nextRand() * 1_000_000)}/line-${trial}-${idx}-${Math.floor(nextRand() * 99999)}`,
      );
      const { doc } = assignFactoryLooks(EMPTY_FACTORY_LOOKS, ids);
      const resolved = ids.map((id) => resolveFactoryLook(doc, id));
      let setMin = Number.POSITIVE_INFINITY;
      for (let i = 0; i < resolved.length; i += 1) {
        for (let j = i + 1; j < resolved.length; j += 1) {
          const a = resolved[i];
          const b = resolved[j];
          if (!(a && b)) continue;
          const dist = oklabDistance(a.hex, b.hex);
          if (dist < setMin) setMin = dist;
        }
      }
      expect(setMin).toBeGreaterThanOrEqual(0.099);
      if (setMin < globalMin) globalMin = setMin;

      // Appending a 6th factory or pruning the 1st never changes any stored factory color
      const firstId = ids[0] ?? '';
      const keptIds = ids.slice(1);
      const expanded = assignFactoryLooks(doc, [...ids, `extra-${trial}`]).doc;
      for (const id of ids) {
        expect(resolveFactoryLook(expanded, id).colorId).toBe(resolveFactoryLook(doc, id).colorId);
      }
      const pruned = pruneFactoryLooks(expanded, new Set(keptIds)).doc;
      expect(pruned.entries.has(firstId)).toBe(false);
      for (const id of keptIds) {
        expect(resolveFactoryLook(pruned, id).colorId).toBe(resolveFactoryLook(doc, id).colorId);
      }
    }
    expect(globalMin).toBeGreaterThanOrEqual(0.099);
  });

  test('closed-issue bars use one neutral light gray, and band legend explains factory-color PRs', () => {
    const demo = buildDemoSnapshot(1_760_000_000_000);
    const t = uiTokens();
    const kitTokens = simianSpaceTokens();
    const lilac = kitTokens.colors.series2.toLowerCase();
    const neutralGray = kitTokens.colors.unknown.toLowerCase();
    expect(neutralGray).not.toBe(lilac);

    // Force mauve and amethyst onto the first two factories to test adjacent purple/pink bars
    let doc = assignFactoryLooks(
      EMPTY_FACTORY_LOOKS,
      demo.factories.map((f) => f.id),
    ).doc;
    doc = chooseFactoryColor(doc, 'fac-nebula', 'orchid');
    doc = chooseFactoryColor(doc, 'fac-forge', 'amethyst');
    const looks = resolveFactoryLooksMap(
      doc,
      demo.factories.map((f) => f.id),
    );

    const overview = renderFactoryOverview(
      t,
      demo.factories,
      demo.capturedAtMs,
      1440,
      900,
      null,
      () => {},
      undefined,
      () => {},
      undefined,
      null,
      looks,
    ) as unknown as RecordedNode;

    const band = findById(overview, 'factory-activity') as RecordedNode;
    const bandTexts = collectText(band);
    expect(bandTexts).toContain("Merged PRs in the factory's color");
    expect(bandTexts).toContain('Closed issues');
    expect(bandTexts).not.toContain('■ Merged PRs');

    const bandLilacNodes = findNodes(
      band,
      (n) =>
        (typeof n.paintColor === 'string' && n.paintColor.toLowerCase() === lilac) ||
        n.calls.some(
          (c) =>
            (c.method === 'bg' || c.method === 'text_color') &&
            typeof c.args[0] === 'string' &&
            c.args[0].toLowerCase() === lilac,
        ),
    );
    expect(bandLilacNodes).toHaveLength(0);

    const bandGraySwatches = findNodes(band, (n) =>
      n.calls.some(
        (c) =>
          c.method === 'bg' &&
          typeof c.args[0] === 'string' &&
          c.args[0].toLowerCase() === neutralGray,
      ),
    );
    const factoriesWithHistory = demo.factories.filter((f) => Boolean(f.demoHistory));
    expect(bandGraySwatches.length).toBeGreaterThanOrEqual(factoriesWithHistory.length);
  });

  test('preview sky SVGs crop to the brightest quadrant and boost opacity while opened factory skies stay full-frame calm', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'simian-preview-sky-'));
    try {
      herdrMock.appHome = () => dir;
      herdrMock.checking = () => false;
      herdrMock.readTextFile = (path: string) =>
        Promise.resolve(existsSync(path) ? readFileSync(path, 'utf8') : null);
      herdrMock.writeTextFile = (path: string, text: string) => {
        mkdirSync(join(path, '..'), { recursive: true });
        writeFileSync(path, text, 'utf8');
        return Promise.resolve(null);
      };

      const store = new PlaceSkyStore();
      for (const slot of [0, 5, 10, 15]) {
        const bgRel = await store.forFactorySlot(slot, () => true);
        const prevRel = await store.forFactoryPreviewSlot(slot, () => true);
        expect(bgRel).toBe(`data/simian-space/looks/sky-slot-${slot}.svg`);
        expect(prevRel).toBe(`data/simian-space/looks/sky-preview-bright-${slot}.svg`);

        const bgSvg = readFileSync(join(dir, bgRel ?? ''), 'utf8');
        const prevSvg = readFileSync(join(dir, prevRel ?? ''), 'utf8');

        // Opened background stays full 1456 x 816 at .51 gas opacity
        expect(bgSvg).toContain('viewBox="0 0 1456 816"');
        expect(bgSvg).toContain('<g opacity=".51" filter="url(#gas)">');

        // Preview keeps native viewBox (preventing resvg displacement panics), boosts gas + starlight, and crops via focal coordinates
        expect(prevSvg).toContain('viewBox="0 0 1456 816"');
        expect(prevSvg).toContain('<g opacity="1" filter="url(#gas)">');
        expect(prevSvg).toContain('feComponentTransfer in="rawPreview"');
        expect(prevSvg).toContain('opacity=".82"');

        const focus = factorySkyPreviewFocus(prevRel ?? '');
        expect(focus.zoom).toBeGreaterThan(2);
        const quadrant = Math.floor(slot / 4);
        if (quadrant % 2 === 0) expect(focus.focusX).toBeLessThan(0.5);
        else expect(focus.focusX).toBeGreaterThan(0.5);
        if (quadrant < 2) expect(focus.focusY).toBeLessThan(0.5);
        else expect(focus.focusY).toBeGreaterThan(0.5);
      }

      // PlaceSkies uses forFactoryPreviewSlot for thumbnails/strips and forFactorySlot for opened background
      const fullCalls: number[] = [];
      const previewCalls: number[] = [];
      const demo = buildDemoSnapshot(1_760_000_000_000);
      const looks = resolveFactoryLooksMap(
        EMPTY_FACTORY_LOOKS,
        demo.factories.map((f) => f.id),
      );
      const skies = new PlaceSkies(
        {
          forPlace: () => Promise.resolve(null),
          forFactorySlot: (s) => {
            fullCalls.push(s);
            return Promise.resolve(`data/simian-space/looks/sky-slot-${s}.svg`);
          },
          forFactoryPreviewSlot: (s) => {
            previewCalls.push(s);
            return Promise.resolve(`data/simian-space/looks/sky-preview-bright-${s}.svg`);
          },
        },
        () => true,
      );
      const cx = makeFakeContext();
      skies.previews(demo, true, undefined, undefined, looks);
      skies.flush(cx as never);
      await new Promise((r) => setTimeout(r, 10));
      expect(previewCalls.length).toBe(1);
      expect(fullCalls.length).toBe(0);

      skies.present(
        false,
        demo,
        { tab: 'factories', factoryId: 'fac-nebula' },
        undefined,
        1440,
        900,
        looks,
      );
      skies.flush(cx as never);
      await new Promise((r) => setTimeout(r, 10));
      expect(fullCalls.length).toBe(1);
      skies.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('Previous and Next use chevron icons placed after the factory name at both 1440 px and 700 px', () => {
    herdrMock.props = () => ({ demo: true, tab: 'factories' });
    herdrMock.window = () => ({
      focused: true,
      visible: true,
      width: 700,
      height: 600,
      scale: 1,
      fullscreen: false,
      maximized: false,
      platform: 'linux',
    });
    const cx = makeFakeContext();
    const view = new SimianSpace();
    view.init({}, cx);
    try {
      let root = view.render();
      findById(root, 'factory-open-fac-nebula')?.onClick?.({ click_count: 1 }, cx);
      root = view.render();

      const backBtn = findById(root, 'top-back') as RecordedNode;
      const titleEl = findById(root, 'view-title') as RecordedNode;
      const prevBtn = findById(root, 'factory-prev') as RecordedNode;
      const nextBtn = findById(root, 'factory-next') as RecordedNode;

      // Verify chevron SVG icons (distinct from back.svg, no text arrows)
      const backSvgs = findNodes(backBtn, (n) => n.kind === 'svg').map((n) => n.srcPath);
      const prevSvgs = findNodes(prevBtn, (n) => n.kind === 'svg').map((n) => n.srcPath);
      const nextSvgs = findNodes(nextBtn, (n) => n.kind === 'svg').map((n) => n.srcPath);
      expect(backSvgs).toEqual(['mods/simian-space/back.svg']);
      expect(prevSvgs).toEqual(['mods/simian-space/chevron-left.svg']);
      expect(nextSvgs).toEqual(['mods/simian-space/chevron-right.svg']);
      expect(collectText(prevBtn)).toEqual([]);
      expect(collectText(nextBtn)).toEqual([]);

      // Verify left-to-right tree order: top-back -> view-title -> factory-prev -> factory-next
      const orderedIds: string[] = [];
      findNodes(root, (n) => {
        if (
          n.idName === 'top-back' ||
          n.idName === 'view-title' ||
          n.idName === 'factory-prev' ||
          n.idName === 'factory-next'
        ) {
          orderedIds.push(n.idName);
        }
        return false;
      });
      expect(orderedIds).toEqual(['top-back', 'view-title', 'factory-prev', 'factory-next']);
      expect(collectText(titleEl)).toEqual(['Aurora Loom']);
    } finally {
      view.close(cx);
    }
  });

  test('unread boards (refreshedAtMs = 0) say "Not read yet" in rail, ready header, and state views', () => {
    const now = 1_760_000_000_000;
    const demo = buildDemoSnapshot(now);
    const baseFactory = demo.factories[0];
    expect(baseFactory).toBeDefined();
    if (!baseFactory) return;
    const unreadFactory = {
      ...baseFactory,
      refreshedAtMs: 0,
      boardUpdatedAtMs: null,
    };
    const t = uiTokens();
    const noop = () => {};

    const rail = renderFactoryRailCard(
      t,
      [unreadFactory],
      unreadFactory,
      now,
      null,
      {
        onAddFactory: noop,
        onSelectTab: noop,
        onSelectScan: noop,
        onBack: noop,
        onCrumbUniverse: noop,
        onCrumbMachine: noop,
        onCrumbSystem: noop,
        onOpenNeedsYou: noop,
        onOpenFactoryDecisions: noop,
        onToggleDemo: noop,
        onCloseOverlay: noop,
        onPeerPrev: noop,
        onPeerNext: noop,
        onSelectFactory: noop,
        onSelectReplayEvent: noop,
        onReturnToLive: noop,
        onToggleReducedMotion: noop,
        onOpenAbout: noop,
      },
      false,
    );
    const railText = collectText(rail).join(' ');
    expect(railText).toContain('Not read yet');
    expect(railText).not.toContain('20818d');

    const unreadSnapshot = { ...demo, factories: [unreadFactory] };
    const readyCanvas = renderFactoryCanvas({
      t,
      index: indexSnapshot(unreadSnapshot),
      selection: { kind: 'none' },
      narrowBranch: false,
      factory: unreadFactory,
      loadState: { kind: 'ready', current: { factory: unreadFactory, fetchedAtMs: 0 } },
      registered: true,
      cacheNoticeText: null,
      selectedStationId: null,
      selectedCardId: null,
      selectedUnclassified: false,
      focusedPhaseId: null,
      family: null,
      nowMs: now,
      canvasWidth: 1100,
      canvasHeight: 760,
      collapsedPhases: new Set(),
      expandedStations: new Set(),
      handlers: {
        onSelectStation: noop,
        onSelectCard: noop,
        onSelectUnclassified: noop,
        onFocusPhase: noop,
        onClearFamily: noop,
        onTogglePhaseCollapse: noop,
        onToggleStationExpand: noop,
        onRefreshBoard: noop,
      },
    });
    const readyText = collectText(readyCanvas).join(' ');
    expect(readyText).toContain('Not read yet');
    expect(readyText).not.toContain('Refreshed Not read yet');
    expect(readyText).not.toContain('20818d');

    const emptyView = renderEmptyReadyState(
      t,
      { ...unreadFactory, phases: [], stations: [], cards: [] },
      0,
      now,
      true,
      {
        onSelectStation: noop,
        onSelectCard: noop,
        onSelectUnclassified: noop,
        onFocusPhase: noop,
        onClearFamily: noop,
        onTogglePhaseCollapse: noop,
        onToggleStationExpand: noop,
        onRefreshBoard: noop,
      },
      600,
    );
    const emptyText = collectText(emptyView).join(' ');
    expect(emptyText).toContain('Not read yet');
    expect(emptyText).not.toContain('20818d');

    const staleBanner = renderStaleBanner(t, 'Network timeout', 0, now, true, {
      onSelectStation: noop,
      onSelectCard: noop,
      onSelectUnclassified: noop,
      onFocusPhase: noop,
      onClearFamily: noop,
      onTogglePhaseCollapse: noop,
      onToggleStationExpand: noop,
      onRefreshBoard: noop,
    });
    const staleText = collectText(staleBanner).join(' ');
    expect(staleText).toContain('Showing last complete snapshot (Not read yet)');
    expect(staleText).not.toContain('20818d');
  });

  test('Demo disables Own picture with tooltip, sky thumbnail says Default, Live failed save deletes copy and targets changed factory, and color change skips checkPictures', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'simian-looks-safety-'));
    try {
      herdrMock.appHome = () => dir;
      herdrMock.checking = () => false;
      const t = uiTokens();
      const demo = buildDemoSnapshot(1_760_000_000_000);

      let pickCalls = 0;
      const demoController = new FactoryLooksController({
        pickPicture: () => {
          pickCalls += 1;
          return Promise.resolve({ kind: 'cancelled' });
        },
      });
      const demoLooks = demoController.resolveMap(
        'demo',
        demo.factories.map((f) => f.id),
      );
      demoController.toggleEditor('fac-nebula');
      const demoAdapter = createFactoryLooksRegistrationAdapter({
        mode: 'demo',
        controller: demoController,
        looks: demoLooks,
        skySlotPaths: new Map([[0, 'data/simian-space/looks/sky-preview-v2-0.svg']]),
        kitContext: {
          skin: SIMIAN_SPACE_SKIN,
          tokens: simianSpaceTokens(),
          density: 'compact',
          reducedMotion: true,
        },
      });
      const demoItems: RecordedNode[] = [];
      demoAdapter.appendDemoCards(t, demoItems as never, demo, undefined, demo.capturedAtMs, 1200);
      const demoRoot = {
        kind: 'div',
        childNodes: demoItems,
        calls: [],
        texts: [],
      } as unknown as RecordedNode;

      // The repository and the read time stand on lines of their own, so neither cuts the other.
      const cardTexts = collectText(
        findById(demoRoot, 'registration-board-fac-nebula') as RecordedNode,
      );
      expect(cardTexts).toContain('example/nebula-factory');
      expect(cardTexts.filter((text) => /^Read \d+\w ago$/.test(text))).toHaveLength(1);

      const ownBtn = findById(demoRoot, 'registration-own-picture-fac-nebula') as RecordedNode;
      expect(ownBtn).not.toBeNull();
      expect(ownBtn.tooltipText).toBe('Switch to Live to use your own picture');
      expect(ownBtn.onClick).toBeNull();

      // Direct programmatic call in Demo is also blocked without touching disk
      demoController.pickOwnPicture('demo', 'fac-nebula', makeFakeContext() as never);
      expect(pickCalls).toBe(0);

      // Assigned sky thumbnail says "Default" (never "def")
      const assignedSlot = demoLooks.get('fac-nebula')?.assignedSky ?? 0;
      const assignedThumb = findById(
        demoRoot,
        `registration-sky-fac-nebula-${assignedSlot}`,
      ) as RecordedNode;
      expect(collectText(assignedThumb)).toContain('Default');
      expect(collectText(assignedThumb)).not.toContain('def');
      demoController.close();

      // Live: selectColor skips checkPictures; failed save records notice on changed factory even when openEditorId moved; failed save after copy deletes the copied file
      const looksDir = join(dir, 'data/simian-space/looks');
      mkdirSync(looksDir, { recursive: true });
      const copiedFile = 'own-f-1-a1b2c3d4.png';
      const copiedAbs = join(looksDir, copiedFile);

      let checkCalls = 0;
      let shouldFailSave = false;
      let storedDoc = assignFactoryLooks(EMPTY_FACTORY_LOOKS, ['f-1', 'f-2']).doc;

      const liveController = new FactoryLooksController({
        load: () => Promise.resolve(storedDoc),
        update: (transform) => {
          if (shouldFailSave) return Promise.reject(new Error('disk full'));
          storedDoc = transform(storedDoc);
          return Promise.resolve(storedDoc);
        },
        checkPictures: () => {
          checkCalls += 1;
          return Promise.resolve(new Map());
        },
        pickPicture: () => {
          writeFileSync(copiedAbs, makePngBytes(64, 64));
          return Promise.resolve({
            kind: 'imported',
            file: copiedFile,
            path: `data/simian-space/looks/${copiedFile}`,
          });
        },
      });

      const cx = makeFakeContext();
      const tasks = taskTracker();
      const spawn = cx.spawn;
      cx.spawn = (run) =>
        spawn((task) => {
          const work = run(task);
          tasks.track(work);
          return work;
        });

      // Color change saves without calling checkPictures
      liveController.selectColor('live', 'f-1', 'citron', cx as never);
      await tasks.settled();
      expect(checkCalls).toBe(0);
      expect(storedDoc.entries.get('f-1')?.chosenColor).toBe('citron');

      // Sky picture change DOES check checkPictures
      liveController.selectSkySlot('live', 'f-1', 3, cx as never);
      await tasks.settled();
      expect(checkCalls).toBe(1);

      // Failed color save while f-2 editor is open records notice on f-1, not f-2
      shouldFailSave = true;
      liveController.openEditorId = 'f-2';
      liveController.selectColor('live', 'f-1', 'cerise', cx as never);
      await tasks.settled();
      expect(liveController.noticeFor('f-1')).toBe(
        'Could not save looks to data/simian-space/looks.json.',
      );
      expect(liveController.noticeFor('f-2')).toBeNull();
      expect(liveController.doc.entries.get('f-1')?.chosenColor).toBe('citron');

      // Failed save after pickOwnPicture copied file deletes the copied file from disk
      liveController.pickOwnPicture('live', 'f-1', cx as never);
      await tasks.settled();
      expect(existsSync(copiedAbs)).toBe(false);
      expect(liveController.noticeFor('f-1')).toBe(
        'Could not save looks to data/simian-space/looks.json.',
      );
      expect(liveController.doc.entries.get('f-1')?.chosenPicture).toEqual({
        kind: 'sky',
        slot: 3,
      });
      liveController.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('Live saves assigned defaults to looks.json when resolveMap runs before observeLiveFactories and when prime finishes before register read', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'simian-looks-live-save-'));
    try {
      herdrMock.appHome = () => dir;
      herdrMock.checking = () => false;
      herdrMock.readTextFile = (path: string) =>
        Promise.resolve(existsSync(path) ? readFileSync(path, 'utf8') : null);
      herdrMock.writeTextFile = (path: string, text: string) => {
        mkdirSync(join(path, '..'), { recursive: true });
        writeFileSync(path, text, 'utf8');
        return Promise.resolve(null);
      };

      const fiveIds = ['fac-one', 'fac-two', 'fac-three', 'fac-four', 'fac-five'];
      const looksJsonPath = join(dir, 'data/simian-space/looks.json');
      const tasks = taskTracker();
      const host: FactoryLoaderHost = {
        notify: () => {},
        spawn: (fn) => {
          tasks.track(fn(host));
          return { cancel: () => {} };
        },
      };

      let updateCalls = 0;
      const controller1 = new FactoryLooksController({
        load: () => loadFactoryLooks(),
        update: (fn) => {
          updateCalls += 1;
          return updateFactoryLooks(fn);
        },
        checkPictures: (doc) => checkFactoryPictureFiles(doc),
        cleanupFiles: (doc, files) => cleanupUnreferencedOwnedPictures(doc, files),
      });

      // Real startup order: prime finishes load() before the register is read, then render() calls resolveMap('live'), then watch() calls observeLiveFactories
      controller1.prime(host);
      await tasks.settled();
      expect(existsSync(looksJsonPath)).toBe(false);

      const drawnMap = controller1.resolveMap('live', fiveIds);
      expect(drawnMap.size).toBe(5);
      // resolveMap('live') must compute purely in memory without mutating controller1.doc
      expect(controller1.doc.entries.size).toBe(0);

      controller1.observeLiveFactories(fiveIds, null, true, host);
      await tasks.settled();

      expect(updateCalls).toBe(1);
      expect(existsSync(looksJsonPath)).toBe(true);
      const savedDoc = await loadFactoryLooks();
      expect(Array.from(savedDoc.entries.keys())).toEqual(fiveIds);

      // Repeat observeLiveFactories with unchanged register: zero redundant writes
      controller1.observeLiveFactories(fiveIds, null, true, host);
      await tasks.settled();
      expect(updateCalls).toBe(1);
      controller1.close();

      // A second controller loading that looks.json shows the exact same looks after one factory is removed
      const fourIds = fiveIds.slice(1);
      const controller2 = new FactoryLooksController({
        load: () => loadFactoryLooks(),
        update: (fn) => updateFactoryLooks(fn),
        checkPictures: (doc) => checkFactoryPictureFiles(doc),
        cleanupFiles: (doc, files) => cleanupUnreferencedOwnedPictures(doc, files),
      });
      controller2.prime(host);
      await tasks.settled();
      controller2.observeLiveFactories(fourIds, null, true, host);
      await tasks.settled();

      const reloadedMap = controller2.resolveMap('live', fourIds);
      for (const id of fourIds) {
        const before = drawnMap.get(id);
        const after = reloadedMap.get(id);
        expect(after?.colorId).toBe(before?.colorId);
        expect(after?.assignedColor).toBe(before?.assignedColor);
        expect(after?.assignedSky).toBe(before?.assignedSky);
        expect(after?.picture).toEqual(before?.picture);
      }
      controller2.close();

      // Reverse startup race: resolveMap and observeLiveFactories run BEFORE slow io.load() completes
      rmSync(looksJsonPath, { force: true });
      let slowUpdates = 0;
      let releaseLoad = (): void => {};
      const controller3 = new FactoryLooksController({
        load: () =>
          new Promise<FactoryLooksDoc>((resolve, reject) => {
            releaseLoad = () => {
              loadFactoryLooks().then(resolve, reject);
            };
          }),
        update: (fn) => {
          slowUpdates += 1;
          return updateFactoryLooks(fn);
        },
        checkPictures: (doc) => checkFactoryPictureFiles(doc),
        cleanupFiles: (doc, files) => cleanupUnreferencedOwnedPictures(doc, files),
      });
      controller3.prime(host);
      controller3.resolveMap('live', fiveIds);
      controller3.observeLiveFactories(fiveIds, null, true, host);
      // The load is held back, so there is no task end to wait for: let queued work run.
      await new Promise((r) => setTimeout(r, 0));
      expect(slowUpdates).toBe(0);
      releaseLoad();
      await tasks.settled();
      expect(slowUpdates).toBe(1);
      expect(Array.from((await loadFactoryLooks()).entries.keys())).toEqual(fiveIds);
      controller3.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('default sky matches nearest non-orange palette, separates same-palette crops, and follows color changes while picture stays on Default', () => {
    const expectedPalette = new Map<string, number>([
      ['cobalt', 0],
      ['glacier', 0],
      ['periwinkle', 0],
      ['citron', 2],
      ['chartreuse', 2],
      ['orchid', 3],
      ['iris', 3],
      ['cerise', 3],
      ['amethyst', 3],
      ['mauve', 3],
    ]);

    // Across 200 random 5-factory sets, default sky is never orange (palette 1) and always matches color palette
    for (let trial = 0; trial < 200; trial += 1) {
      const ids = Array.from({ length: 5 }, (_, idx) => `palette-check-${trial}-${idx}`);
      const { doc } = assignFactoryLooks(EMPTY_FACTORY_LOOKS, ids);
      for (const id of ids) {
        const look = resolveFactoryLook(doc, id);
        expect(look.picture.kind).toBe('sky');
        if (look.picture.kind !== 'sky') continue;
        expect(look.picture.slot % 4).not.toBe(1);
        expect(look.picture.slot % 4).toBe(expectedPalette.get(look.colorId) ?? -1);
      }
    }

    // All four slots of any single palette have distinct crops and zoom scales
    for (const palette of [0, 2, 3]) {
      const slots = [palette, palette + 4, palette + 8, palette + 12];
      const crops = slots.map((s) =>
        factorySkyPreviewFocus(`data/simian-space/looks/sky-preview-bright-${s}.svg`),
      );
      const cropKeys = new Set(
        crops.map((c) => `${c.focusX.toFixed(3)},${c.focusY.toFixed(3)},${c.zoom.toFixed(2)}`),
      );
      const zoomKeys = new Set(crops.map((c) => c.zoom.toFixed(2)));
      expect(cropKeys.size).toBe(4);
      expect(zoomKeys.size).toBe(4);
    }

    // Four factories forced to share one palette receive four distinct slots in that palette
    let sharedDoc = assignFactoryLooks(EMPTY_FACTORY_LOOKS, ['v-1', 'v-2', 'v-3', 'v-4']).doc;
    sharedDoc = chooseFactoryColor(sharedDoc, 'v-1', 'orchid');
    sharedDoc = chooseFactoryColor(sharedDoc, 'v-2', 'iris');
    sharedDoc = chooseFactoryColor(sharedDoc, 'v-3', 'cerise');
    sharedDoc = chooseFactoryColor(sharedDoc, 'v-4', 'amethyst');
    const violetSlots = ['v-1', 'v-2', 'v-3', 'v-4'].map((id) => {
      const look = resolveFactoryLook(sharedDoc, id);
      return look.picture.kind === 'sky' ? look.picture.slot : -1;
    });
    for (const slot of violetSlots) {
      expect(slot % 4).toBe(3);
    }
    expect(new Set(violetSlots).size).toBe(4);

    // While picture is still on Default (hasCustomPicture === false), changing color updates the default sky
    const base = assignFactoryLooks(EMPTY_FACTORY_LOOKS, ['follow-1']).doc;
    const orig = resolveFactoryLook(base, 'follow-1');
    expect(orig.hasCustomPicture).toBe(false);

    const asGreen = chooseFactoryColor(base, 'follow-1', 'chartreuse');
    const greenLook = resolveFactoryLook(asGreen, 'follow-1');
    expect(greenLook.hasCustomColor).toBe(true);
    expect(greenLook.hasCustomPicture).toBe(false);
    expect(greenLook.picture.kind).toBe('sky');
    if (greenLook.picture.kind === 'sky') {
      expect(greenLook.picture.slot % 4).toBe(2);
      expect(greenLook.assignedSky).toBe(greenLook.picture.slot);
    }

    const asBlue = chooseFactoryColor(asGreen, 'follow-1', 'cobalt');
    const blueLook = resolveFactoryLook(asBlue, 'follow-1');
    expect(blueLook.hasCustomPicture).toBe(false);
    if (blueLook.picture.kind === 'sky') {
      expect(blueLook.picture.slot % 4).toBe(0);
    }

    // Serialization round-trip preserves the color-followed default sky
    const roundTripped = readFactoryLooks(serializeFactoryLooks(asGreen));
    expect(resolveFactoryLook(roundTripped, 'follow-1')).toEqual(greenLook);

    // Once an explicit picture (including orange palette 1) is chosen, changing color keeps that chosen picture
    const withOrangeChoice = chooseFactoryPicture(asGreen, 'follow-1', { kind: 'sky', slot: 5 });
    const afterColorWithCustomPic = chooseFactoryColor(withOrangeChoice, 'follow-1', 'glacier');
    const lockedPicLook = resolveFactoryLook(afterColorWithCustomPic, 'follow-1');
    expect(lockedPicLook.hasCustomPicture).toBe(true);
    expect(lockedPicLook.picture).toEqual({ kind: 'sky', slot: 5 });

    // Resetting to Default restores both original assignedColor and original assignedSky
    const resetDoc = resetFactoryLookToDefaults(afterColorWithCustomPic, 'follow-1');
    const resetLook = resolveFactoryLook(resetDoc, 'follow-1');
    expect(resetLook.colorId).toBe(orig.assignedColor);
    expect(resetLook.picture).toEqual({ kind: 'sky', slot: orig.assignedSky });
    expect(resetLook.hasCustomColor).toBe(false);
    expect(resetLook.hasCustomPicture).toBe(false);
  });

  test('factory card at 210 px keeps full title size for longest 14-char Demo names and steps font size down for 19-char names before truncating', () => {
    const demo = buildDemoSnapshot(1_760_000_000_000);
    const factories = demo.factories.map((factory, index) => {
      if (index === 0) return { ...factory, name: 'Zephyr Foundry' };
      if (index === 1) return { ...factory, name: 'Solstice Array' };
      if (index === 2) return { ...factory, name: 'Copper Canyon Forge' };
      if (index === 3) return { ...factory, name: 'Copper Canyon Forge Production Line' };
      return factory;
    });
    expect('Zephyr Foundry'.length).toBe(14);
    expect('Solstice Array'.length).toBe(14);
    expect('Copper Canyon Forge'.length).toBe(19);

    // width = 1106 with 5 factories yields column = floor((1106 - 24 - 32) / 5) = 210 px
    const overview = renderFactoryOverview(
      uiTokens(),
      factories,
      demo.capturedAtMs,
      1106,
      800,
      null,
      () => {},
      undefined,
      () => {},
      undefined,
      null,
    ) as unknown as RecordedNode;

    const readCardTitleSize = (factoryId: string, expectedName: string): RecordedNode => {
      const card = findById(overview, `factory-open-${factoryId}`) as RecordedNode;
      expect(card).not.toBeNull();
      const widthCall = card.calls.find((c) => c.method === 'w');
      expect(widthCall?.args[0]).toBe(210);
      const match = findNodes(card, (n) => n.texts.includes(expectedName))[0];
      expect(match).toBeDefined();
      return match as RecordedNode;
    };

    const getSizeArg = (node: RecordedNode): number => {
      const call = node.calls.find((c) => c.method === 'text_size');
      return Number(call?.args[0] ?? 0);
    };

    const zephyrNode = readCardTitleSize(factories[0]?.id ?? '', 'Zephyr Foundry');
    const solsticeNode = readCardTitleSize(factories[1]?.id ?? '', 'Solstice Array');
    const forgeNode = readCardTitleSize(factories[2]?.id ?? '', 'Copper Canyon Forge');
    const veryLongNode = readCardTitleSize(
      factories[3]?.id ?? '',
      'Copper Canyon Forge Production Line',
    );

    expect(getSizeArg(zephyrNode)).toBe(TEXT_SIZE.titleMd);
    expect(getSizeArg(solsticeNode)).toBe(TEXT_SIZE.titleMd);
    expect(getSizeArg(forgeNode)).toBeLessThan(TEXT_SIZE.titleMd);
    expect(getSizeArg(forgeNode)).toBeGreaterThan(TEXT_SIZE.body);
    expect(forgeNode.calls.some((c) => c.method === 'truncate')).toBe(true);
    expect(getSizeArg(veryLongNode)).toBe(TEXT_SIZE.body);
    expect(veryLongNode.calls.some((c) => c.method === 'truncate')).toBe(true);
  });
});
