/**
 * Primitive draw tests and gallery coverage for `bodies/generated-body.ts`.
 * Exercises every visual axis: placeholder, sizes, rings, cloud cover (0, mid, 1, not reported),
 * model size (including not reported), moon role, animated cloud transitions, and glow pulse.
 */

import { describe, expect, test } from 'bun:test';
import {
  DEFAULT_GENERATED_BODY_SPEC,
  GENERATED_BODY_SIZES,
  type GeneratedBodyPixelPaths,
  type GeneratedBodySpec,
} from '../../../../src/mods/simian-space/model/body/spec.ts';
import {
  collectText,
  importMod,
  installKitStandin,
  type RecordedNode,
  resetHerdrMock,
} from '../kit-standin.ts';

function findAll(root: RecordedNode, predicate: (node: RecordedNode) => boolean): RecordedNode[] {
  const out: RecordedNode[] = [];
  const walk = (node: RecordedNode): void => {
    if (predicate(node)) out.push(node);
    for (const child of node.childNodes) walk(child);
  };
  walk(root);
  return out;
}

await installKitStandin();
resetHerdrMock();

const { uiTokens } = await importMod<{ uiTokens: () => Record<string, string> }>('ui/tokens.ts');
const { generatedBody } = await importMod<{
  generatedBody: (
    t: Record<string, string>,
    spec: GeneratedBodySpec,
    options: {
      pixels: GeneratedBodyPixelPaths | null;
      failureReason?: string | null;
      animateClouds?: boolean;
      pulseGlow?: boolean;
      id?: string;
    },
  ) => RecordedNode;
}>('bodies/generated-body.ts');

const t = uiTokens();

const FAKE_PIXELS: GeneratedBodyPixelPaths = {
  surface: 'data/simian-space/bodies/surf-verdant_s42_96_r1.png',
  cumulus: 'data/simian-space/bodies/cum-clouds_s42_96.png',
  overcast: 'data/simian-space/bodies/over-clouds_s42_96.png',
  ringBack: 'data/simian-space/bodies/rb-verdant_s42_96_r1.png',
  ringFront: 'data/simian-space/bodies/rf-verdant_s42_96_r1.png',
  ringWidth: 96,
  ringHeight: 96,
};

describe('bodies/generated-body primitive and gallery variants', () => {
  test('draws a placeholder disc when pixels are still loading', () => {
    const node = generatedBody(t, { ...DEFAULT_GENERATED_BODY_SPEC, size: 96 }, { pixels: null });
    expect(findAll(node, (n) => n.kind === 'image')).toEqual([]);
    expect(node.kind).toBe('div');
  });

  test('renders surface, cloud layers, and back/front rings in strict back-to-front order', () => {
    const node = generatedBody(
      t,
      { ...DEFAULT_GENERATED_BODY_SPEC, size: 96, rings: true, contextShare: 0.85 },
      { pixels: FAKE_PIXELS, animateClouds: true, pulseGlow: true, id: 'planet-c' },
    );
    expect(node.idName).toBe('planet-c');
    const images = findAll(node, (n) => n.kind === 'image');
    expect(images.map((n) => n.srcPath)).toEqual([
      FAKE_PIXELS.ringBack,
      FAKE_PIXELS.surface,
      FAKE_PIXELS.cumulus,
      FAKE_PIXELS.overcast,
      FAKE_PIXELS.ringFront,
    ]);
    expect(images[1]?.calls.some((c) => c.method === 'loop')).toBe(true);
    expect(images[2]?.calls.some((c) => c.method === 'transition')).toBe(true);
  });

  test('omits cloud images at contextShare 0 when animateClouds is off', () => {
    const node = generatedBody(
      t,
      { ...DEFAULT_GENERATED_BODY_SPEC, size: 96, rings: false, contextShare: 0 },
      { pixels: FAKE_PIXELS },
    );
    const images = findAll(node, (n) => n.kind === 'image');
    expect(images.map((n) => n.srcPath)).toEqual([FAKE_PIXELS.surface]);
  });

  test('paints dashed vector cues for not-reported context and not-reported modelSize', () => {
    const node = generatedBody(
      t,
      {
        ...DEFAULT_GENERATED_BODY_SPEC,
        size: 96,
        contextShare: null,
        modelSize: null,
      },
      { pixels: FAKE_PIXELS },
    );
    const painted = findAll(node, (n) => n.kind === 'paint_path');
    expect(painted.length).toBe(2);
    expect(painted.every((p) => (p.paintPathArg?.dashed.length ?? 0) === 2)).toBe(true);
  });

  test('supports all four canonical sizes and moon role from the same primitive', () => {
    for (const size of GENERATED_BODY_SIZES) {
      const planet = generatedBody(
        t,
        { ...DEFAULT_GENERATED_BODY_SPEC, size, role: 'planet' },
        { pixels: FAKE_PIXELS },
      );
      const moon = generatedBody(
        t,
        { ...DEFAULT_GENERATED_BODY_SPEC, size, role: 'moon' },
        { pixels: FAKE_PIXELS },
      );
      expect(findAll(planet, (n) => n.kind === 'image').length).toBeGreaterThanOrEqual(2);
      expect(findAll(moon, (n) => n.kind === 'image').length).toBeGreaterThanOrEqual(2);
    }
  });

  test('renders a designed failure state instead of a blank disc when generation fails', () => {
    const largeFail = generatedBody(
      t,
      { ...DEFAULT_GENERATED_BODY_SPEC, size: 96 },
      {
        pixels: null,
        failureReason: 'PNG verification failed: empty zlib stream',
        id: 'body-fail',
      },
    );
    expect(largeFail.idName).toBe('body-fail');
    expect(largeFail.tooltipText).toBe('PNG verification failed: empty zlib stream');
    expect(findAll(largeFail, (n) => n.kind === 'image')).toEqual([]);
    expect(findAll(largeFail, (n) => n.kind === 'paint_path').length).toBe(1);
    expect(collectText(largeFail)).toContain('×');
    expect(collectText(largeFail)).toContain('Render failed');

    const smallFail = generatedBody(
      t,
      { ...DEFAULT_GENERATED_BODY_SPEC, size: 16 },
      { pixels: null, failureReason: 'Disk write failed' },
    );
    expect(smallFail.tooltipText).toBe('Disk write failed');
    expect(findAll(smallFail, (n) => n.kind === 'image')).toEqual([]);
    expect(findAll(smallFail, (n) => n.kind === 'paint_path')).toEqual([]);
    expect(collectText(smallFail)).toContain('×');
    expect(collectText(smallFail)).not.toContain('Render failed');
  });
});
