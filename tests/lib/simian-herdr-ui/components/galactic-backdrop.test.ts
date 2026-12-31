import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const {
  createGalacticBackdropController,
  galacticBackdropPrimitive,
  renderGalacticBackdrop,
  resolveGalacticLayerAsset,
} = await import(
  '../../../../src/lib/simian-herdr-ui/components/galactic-backdrop/galactic-backdrop.ts'
);
const { computeSkyCoverBox, resolveGalacticPlanes } = await import(
  '../../../../src/lib/simian-herdr-ui/components/galactic-backdrop/motion.ts'
);
const { describeSkyPreset, makeSkies, makeSky, SKY_REFERENCE_HASHES, SKY_SEED_839_HASHES } =
  await import('../../../../src/lib/simian-herdr-ui/components/galactic-backdrop/skies.ts');
const { GALACTIC_BACKDROP_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/galactic-backdrop/scene.ts'
);
const { KIT_CATALOGUE_BY_ID } = await import('../../../../src/lib/simian-herdr-ui/catalogue.ts');
const { attrOfNode, collectNodeText, findAllNodes, findDuplicateIds, findNodeById } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

const ASSETS_ART_DIR = resolve(import.meta.dir, '../../../../src/mods/simian-space/assets/art');

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

describe('components/galactic-backdrop procedural SVG generator', () => {
  test('reproduces default Cygnus Drift and Cinder Veil byte-for-byte with reference SHA-256 hashes', () => {
    const both = makeSkies();

    expect(Buffer.byteLength(both.cygnus, 'utf8')).toBe(SKY_REFERENCE_HASHES.cygnus.bytes);
    expect(sha256(both.cygnus)).toBe(SKY_REFERENCE_HASHES.cygnus.sha256);

    expect(Buffer.byteLength(both.cinder, 'utf8')).toBe(SKY_REFERENCE_HASHES.cinder.bytes);
    expect(sha256(both.cinder)).toBe(SKY_REFERENCE_HASHES.cinder.sha256);
  });

  test('reproduces seed 839 Cygnus Drift and Cinder Veil byte-for-byte', () => {
    const cygnus839 = makeSky('cygnus', { seed: 839 });
    const cinder839 = makeSky('cinder', { seed: 839 });

    expect(Buffer.byteLength(cygnus839, 'utf8')).toBe(SKY_SEED_839_HASHES.cygnus.bytes);
    expect(sha256(cygnus839)).toBe(SKY_SEED_839_HASHES.cygnus.sha256);

    expect(Buffer.byteLength(cinder839, 'utf8')).toBe(SKY_SEED_839_HASHES.cinder.bytes);
    expect(sha256(cinder839)).toBe(SKY_SEED_839_HASHES.cinder.sha256);
  });

  test('matches documented structural counts and losslessly partitions stars into steady and twinkle bands', () => {
    const cygnus = makeSky('cygnus');
    const cinder = makeSky('cinder');

    const cygnusDistant =
      cygnus.match(/<g id="cygnus-distant-stars"[^>]*>([\s\S]*?)<\/g>/)?.[1] ?? '';
    expect(cygnusDistant.match(/<path /g)?.length).toBe(30);
    expect(cygnusDistant.match(/M\d/g)?.length).toBe(19794);

    const cinderShell = cinder.match(/<g id="cinder-shock-fronts"[\s\S]*?<\/g>/)?.[0] ?? '';
    expect(cinderShell.match(/<path /g)?.length).toBe(419);

    const cinderDistant =
      cinder.match(/<g id="cinder-distant-stars"[^>]*>([\s\S]*?)<\/g>/)?.[1] ?? '';
    expect(cinderDistant.match(/M\d/g)?.length).toBe(1477);

    // Lossless twinkle band partitioning: steady + a + b == 1477 distant stars for Cinder,
    // and pearl nebula halo stays on steady (never flickers).
    const countM = (xml: string): number => (xml.match(/M\d/g) ?? []).length;
    const cinderSteady = makeSky('cinder', { layer: 'stars-steady' });
    const cinderA = makeSky('cinder', { layer: 'stars-twinkle-a' });
    const cinderB = makeSky('cinder', { layer: 'stars-twinkle-b' });
    const cinderC = makeSky('cinder', { layer: 'stars-twinkle-c' });
    const cinderD = makeSky('cinder', { layer: 'stars-twinkle-d' });
    expect(countM(cinderSteady) + countM(cinderA) + countM(cinderB)).toBe(1477);
    expect(cinderSteady).toContain('translate(508 492)');
    expect(cinderA).not.toContain('translate(508 492)');
    expect(cinderB).not.toContain('translate(508 492)');
    expect(cinderC).not.toContain('translate(508 492)');
    expect(cinderD).not.toContain('translate(508 492)');
    // Prominent bright twinkle bands c and d together hold ~27-28 stars across the sky.
    const countFg = (xml: string): number => (xml.match(/<g transform="translate\(/g) ?? []).length;
    expect(countFg(cinderC) + countFg(cinderD)).toBeGreaterThanOrEqual(24);
  });

  test('layered SVG assets for every active Cygnus and Cinder plane exist on disk', () => {
    for (const scene of ['cygnus', 'cinder'] as const) {
      const planes = resolveGalacticPlanes(scene);
      expect(planes.length).toBe(describeSkyPreset(scene).layerCount);
      for (const plane of planes) {
        const assetPath = resolveGalacticLayerAsset(scene, plane, null);
        const fileName = assetPath.replace(/^mods\/simian-space\//, '');
        const fullPath = resolve(ASSETS_ART_DIR, fileName);
        expect(existsSync(fullPath), `missing generated layer asset ${fileName}`).toBe(true);
        expect(statSync(fullPath).size).toBeGreaterThan(0);
      }
    }
  });
});

describe('components/galactic-backdrop cover geometry and twinkle bands', () => {
  test('cover box extends strictly past all four viewport edges across aspect ratios', () => {
    const viewports: readonly (readonly [number, number])[] = [
      [1280, 720],
      [1216, 672],
      [960, 600],
      [1920, 600],
      [640, 900],
    ];
    for (const [vw, vh] of viewports) {
      const cover = computeSkyCoverBox(vw, vh);
      expect(cover.centerLeft).toBeLessThan(0);
      expect(cover.centerTop).toBeLessThan(0);
      expect(cover.centerLeft + cover.width).toBeGreaterThan(vw);
      expect(cover.centerTop + cover.height).toBeGreaterThan(vh);
      // Enough bleed on each side to absorb quantized viewport buckets without leaving a gap.
      expect(cover.width - vw).toBeGreaterThanOrEqual(64);
      expect(cover.height - vh).toBeGreaterThanOrEqual(64);
    }
  });

  test('twinkle bands use distinct non-zero opacity ranges and mutually non-dividing periods', () => {
    const planes = resolveGalacticPlanes('cinder');
    const twinkleBands = planes.flatMap((p) => (p.twinkle !== undefined ? [p.twinkle] : []));
    expect(twinkleBands.length).toBe(4);
    const periods = twinkleBands.map((b) => b.periodMs);
    expect(new Set(periods).size).toBe(4);
    for (const band of twinkleBands) {
      expect(Math.min(band.fromOpacity, band.toOpacity)).toBeGreaterThan(0);
      expect(Math.max(band.fromOpacity, band.toOpacity)).toBeLessThanOrEqual(1);
      expect(band.periodMs).toBeGreaterThanOrEqual(3000);
      expect(band.periodMs).toBeLessThanOrEqual(11000);
    }
    // No period is a multiple of another.
    for (let i = 0; i < periods.length; i += 1) {
      for (let j = i + 1; j < periods.length; j += 1) {
        const a = periods[i] ?? 1;
        const b = periods[j] ?? 1;
        expect(Math.max(a, b) % Math.min(a, b)).not.toBe(0);
      }
    }
  });
});

describe('components/galactic-backdrop primitive, transitions, and telemetry', () => {
  test('emits 4 out-of-phase opacity loops with zero position loops and stops under reducedMotion or paused', () => {
    const twinkleView = mountKit((ctx) =>
      renderGalacticBackdrop(ctx, {
        id: 'gb-twinkle',
        scene: 'cinder',
        motion: 'twinkle',
        viewportWidth: 960,
        viewportHeight: 540,
      }),
    );
    try {
      expect(twinkleView.root().idName).toBe('gb-twinkle');
      expect(attrOfNode(twinkleView.root(), 'data-slot')).toBe('galactic-backdrop');
      const layers = findAllNodes(twinkleView.root()).filter(
        (n) => attrOfNode(n, 'data-slot') === 'galactic-backdrop-layer',
      );
      expect(layers.length).toBe(6);

      const opacityLoops: Array<{ from: number; to: number; period: number }> = [];
      let posLoops = 0;
      for (const node of findAllNodes(twinkleView.root())) {
        for (const call of node.calls) {
          if (call.method === 'loop' && call.args[0] === 'opacity') {
            opacityLoops.push(call.args[1] as { from: number; to: number; period: number });
          }
          if (call.method === 'loop' && (call.args[0] === 'left' || call.args[0] === 'top')) {
            posLoops += 1;
          }
        }
      }
      expect(posLoops).toBe(0);
      expect(opacityLoops.length).toBe(4);
      expect(opacityLoops.some((l) => l.from < l.to)).toBe(true);
      expect(opacityLoops.some((l) => l.from > l.to)).toBe(true);
      expect(findDuplicateIds(twinkleView.root())).toEqual([]);
    } finally {
      twinkleView.dispose();
    }

    for (const opts of [
      {
        id: 'gb-reduced',
        scene: 'cinder' as const,
        motion: 'twinkle' as const,
        reducedMotion: true,
      },
      { id: 'gb-paused', scene: 'cygnus' as const, motion: 'paused' as const },
    ]) {
      const staticView = mountKit((ctx) =>
        renderGalacticBackdrop(ctx, { ...opts, viewportWidth: 960, viewportHeight: 540 }),
      );
      try {
        const loops = findAllNodes(staticView.root()).flatMap((n) =>
          n.calls.filter((c) => c.method === 'loop'),
        );
        expect(loops.length).toBe(0);
      } finally {
        staticView.dispose();
      }
    }
  });

  test('crossfades version-to-version using a stable outgoing stage ID, completes cleanly, and snaps under reducedMotion', () => {
    const controller = createGalacticBackdropController();
    const reasons: string[] = [];
    let allowChange = true;

    const view = mountKit((ctx) =>
      renderGalacticBackdrop(ctx, {
        id: 'gb-xfade',
        defaultScene: 'cinder',
        transitionMs: 750,
        showInstrumentation: true,
        controller,
        viewportWidth: 640,
        viewportHeight: 360,
        onSceneChange: (_next, details) => {
          reasons.push(details.reason);
          if (!allowChange) details.cancel();
        },
      }),
    );

    try {
      expect(findNodeById(view.root(), 'gb-xfade-stage-v1')).not.toBeNull();
      expect(
        findAllNodes(view.root()).filter(
          (n) => attrOfNode(n, 'data-slot') === 'galactic-backdrop-outgoing',
        ).length,
      ).toBe(0);
      expect(controller.call((api) => api.getTelemetry())?.transitioning).toBe(false);

      allowChange = false;
      expect(controller.call((api) => api.setScene('cygnus'))).toBe(false);
      expect(controller.call((api) => api.getTelemetry())?.scene).toBe('cinder');
      expect(controller.call((api) => api.getTelemetry())?.version).toBe(1);

      allowChange = true;
      expect(controller.call((api) => api.setScene('cygnus'))).toBe(true);
      view.rerender();

      const incoming = findNodeById(view.root(), 'gb-xfade-stage-v2');
      const outgoing = findNodeById(view.root(), 'gb-xfade-stage-v1');
      if (incoming === null || outgoing === null) {
        throw new Error('expected incoming v2 and outgoing v1 stages');
      }
      expect(attrOfNode(incoming, 'data-scene')).toBe('cygnus');
      expect(attrOfNode(outgoing, 'data-scene')).toBe('cinder');
      expect(attrOfNode(outgoing, 'data-outgoing')).toBe('true');
      expect(outgoing.calls.some((c) => c.method === 'transition' && c.args[0] === 'opacity')).toBe(
        true,
      );
      expect(findDuplicateIds(view.root())).toEqual([]);

      const telemetry = controller.call((api) => api.getTelemetry());
      expect(telemetry?.transitioning).toBe(true);
      expect(telemetry?.outgoingScene).toBe('cinder');
      expect(telemetry?.layerCount).toBe(6);
      expect(telemetry?.twinkleBandCount).toBe(4);
      expect(collectNodeText(view.root()).join(' ')).toContain('xfade cinder->cygnus');

      controller.call((api) => api.completeTransition());
      view.rerender();
      expect(findNodeById(view.root(), 'gb-xfade-stage-v1')).toBeNull();
      expect(findNodeById(view.root(), 'gb-xfade-stage-v2')).not.toBeNull();
      expect(controller.call((api) => api.getTelemetry())?.transitioning).toBe(false);

      controller.call((api) => api.pause());
      view.rerender();
      expect(controller.call((api) => api.getTelemetry())?.motion).toBe('paused');
      const generated = controller.call((api) => api.generateSvg());
      expect(generated).toContain('<title id="cygnus-title">Cygnus Drift</title>');
      expect(reasons).toEqual(['scene-change', 'scene-change']);
    } finally {
      view.dispose();
    }

    const reducedCtrl = createGalacticBackdropController();
    const reducedView = mountKit((ctx) =>
      renderGalacticBackdrop(ctx, {
        id: 'gb-reduced-snap',
        defaultScene: 'cinder',
        reducedMotion: true,
        controller: reducedCtrl,
      }),
    );
    try {
      reducedCtrl.call((api) => api.setScene('cygnus'));
      reducedView.rerender();
      expect(findNodeById(reducedView.root(), 'gb-reduced-snap-stage-v2')).not.toBeNull();
      expect(findNodeById(reducedView.root(), 'gb-reduced-snap-stage-v1')).toBeNull();
      expect(reducedCtrl.call((api) => api.getTelemetry())?.transitioning).toBe(false);
    } finally {
      reducedView.dispose();
    }
  });

  test('registers in KIT_CATALOGUE and renders every scene with unique IDs and interactive switching', () => {
    expect(galacticBackdropPrimitive.definitionName).toBe('galactic-backdrop');
    expect(KIT_CATALOGUE_BY_ID.get('galactic-backdrop')).toBe(GALACTIC_BACKDROP_CATALOGUE_ENTRY);
    expect(GALACTIC_BACKDROP_CATALOGUE_ENTRY.category).toBe('canvas-and-charts');
    expect(GALACTIC_BACKDROP_CATALOGUE_ENTRY.scenes.length).toBeGreaterThanOrEqual(3);

    for (const scene of GALACTIC_BACKDROP_CATALOGUE_ENTRY.scenes) {
      const sceneView = mountKit((ctx) => scene.render(ctx));
      try {
        expect(findDuplicateIds(sceneView.root())).toEqual([]);
      } finally {
        sceneView.dispose();
      }
    }

    const interactiveScene = GALACTIC_BACKDROP_CATALOGUE_ENTRY.scenes[0];
    if (interactiveScene === undefined) throw new Error('missing interactive scene');
    const liveView = mountKit((ctx) => interactiveScene.render(ctx));
    try {
      const backdropBefore = findNodeById(liveView.root(), 'sink-galactic-backdrop-live');
      if (backdropBefore === null) throw new Error('missing live backdrop before click');
      expect(attrOfNode(backdropBefore, 'data-scene')).toBe('cinder');

      const cygnusBtn = findNodeById(liveView.root(), 'sink-gb-preset-cygnus');
      if (cygnusBtn === null) throw new Error('missing Cygnus Drift button');
      liveView.click(cygnusBtn);

      const backdropAfter = findNodeById(liveView.root(), 'sink-galactic-backdrop-live');
      if (backdropAfter === null) throw new Error('missing live backdrop after click');
      expect(attrOfNode(backdropAfter, 'data-scene')).toBe('cygnus');
      expect(attrOfNode(backdropAfter, 'data-transitioning')).toBe('true');
      expect(findDuplicateIds(liveView.root())).toEqual([]);
    } finally {
      liveView.dispose();
    }
  });
});
