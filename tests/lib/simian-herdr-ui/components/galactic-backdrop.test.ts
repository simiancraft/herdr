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
  resolveGalacticGlintAsset,
  resolveGalacticLayerAsset,
  resolveGalacticShootingStarAsset,
} = await import(
  '../../../../src/lib/simian-herdr-ui/components/galactic-backdrop/galactic-backdrop.ts'
);
const {
  computeSkyCoverBox,
  DEFAULT_GLINT_COUNT,
  MAX_COLORED_GLINTS,
  MAX_GLINT_COUNT,
  nextShootingStarDelayMs,
  planShootingStar,
  projectGlintBox,
  resolveGalacticPlanes,
  resolveLayerTransitionPolicy,
  resolveShootingStarPalette,
  selectBrightStarsForGlints,
  selectSkyGlints,
} = await import('../../../../src/lib/simian-herdr-ui/components/galactic-backdrop/motion.ts');
const { PRECOMPUTED_SKY_GLINT_STARS } = await import(
  '../../../../src/lib/simian-herdr-ui/components/galactic-backdrop/glint-table.ts'
);
const {
  describeSkyPreset,
  extractSkyBrightStars,
  getStarCatalogCallCount,
  makeColoredGlintSpriteSvg,
  makeGlintSpriteSvg,
  makeShootingStarSpriteSvg,
  makeSkies,
  prepareSky,
  makeSky,
  SHOOTING_STAR_PALETTES,
  SHOOTING_STAR_TRAJECTORIES,
  SKY_REFERENCE_HASHES,
  SKY_SEED_839_HASHES,
  SKY_SPECTRUM_COUNT,
} = await import('../../../../src/lib/simian-herdr-ui/components/galactic-backdrop/skies.ts');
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

  test('preserves complete static starfield and extracts exact real bright stars', () => {
    const cygnus = makeSky('cygnus');
    const cinder = makeSky('cinder');

    const cygnusDistant =
      cygnus.match(/<g id="cygnus-distant-stars"[^>]*>([\s\S]*?)<\/g>/)?.[1] ?? '';
    expect(cygnusDistant.match(/<path /g)?.length).toBe(30);
    expect(cygnusDistant.match(/M\d/g)?.length).toBe(19794);

    const cinderShell = cinder.match(/<g id="cinder-shock-fronts"[\s\S]*?<\/g>/)?.[0] ?? '';
    expect(cinderShell.match(/<path /g)?.length).toBe(419);

    const cinderStarsAll = makeSky('cinder', { layer: 'stars-all' });
    expect((cinderStarsAll.match(/M\d/g) ?? []).length).toBe(1477);
    expect(cinderStarsAll).toContain('translate(508 492)');

    const cinderBright = extractSkyBrightStars('cinder');
    const cygnusBright = extractSkyBrightStars('cygnus');
    expect(cinderBright.length).toBe(160);
    expect(cygnusBright.length).toBe(145);

    const glintSprite = makeGlintSpriteSvg();
    expect(glintSprite).toContain('viewBox="0 0 32 32"');
    expect(glintSprite).not.toContain('feTurbulence');
  });

  test('static sky SVGs, glint sprites, and color-matched shooting-star sprites exist on disk', () => {
    for (const scene of ['cygnus', 'cinder'] as const) {
      const planes = resolveGalacticPlanes(scene);
      expect(planes.length).toBe(describeSkyPreset(scene).layerCount);
      expect(planes.length).toBe(3);
      for (const plane of planes) {
        const assetPath = resolveGalacticLayerAsset(scene, plane, null);
        const fileName = assetPath.replace(/^mods\/simian-space\//, '');
        const fullPath = resolve(ASSETS_ART_DIR, fileName);
        expect(existsSync(fullPath), `missing generated layer asset ${fileName}`).toBe(true);
        expect(statSync(fullPath).size).toBeGreaterThan(0);
      }
    }
    const glintFile = resolveGalacticGlintAsset().replace(/^mods\/simian-space\//, '');
    const glintFull = resolve(ASSETS_ART_DIR, glintFile);
    expect(existsSync(glintFull), `missing glint sprite ${glintFile}`).toBe(true);
    expect(statSync(glintFull).size).toBeGreaterThan(0);

    for (let s = 0; s < SKY_SPECTRUM_COUNT; s += 1) {
      const coloredFile = resolveGalacticGlintAsset(undefined, s).replace(
        /^mods\/simian-space\//,
        '',
      );
      const coloredFull = resolve(ASSETS_ART_DIR, coloredFile);
      expect(existsSync(coloredFull), `missing colored glint sprite ${coloredFile}`).toBe(true);
      expect(statSync(coloredFull).size).toBeGreaterThan(0);
      const xml = makeColoredGlintSpriteSvg(s);
      expect(xml).toContain('viewBox="0 0 32 32"');
      expect(xml).not.toContain('feTurbulence');
    }

    for (const palette of SHOOTING_STAR_PALETTES) {
      for (const traj of SHOOTING_STAR_TRAJECTORIES) {
        const meteorFile = resolveGalacticShootingStarAsset(palette, traj.suffix).replace(
          /^mods\/simian-space\//,
          '',
        );
        const meteorFull = resolve(ASSETS_ART_DIR, meteorFile);
        expect(existsSync(meteorFull), `missing shooting-star sprite ${meteorFile}`).toBe(true);
        expect(statSync(meteorFull).size).toBeGreaterThan(0);
        const xml = makeShootingStarSpriteSvg(palette, traj.index);
        expect(xml).toContain(`viewBox="0 0 ${traj.width} ${traj.height}"`);
        expect(xml).not.toContain('<filter');
      }
    }
  });
});

describe('components/galactic-backdrop cover geometry and independent star glints', () => {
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
      expect(cover.width - vw).toBeGreaterThanOrEqual(64);
      expect(cover.height - vh).toBeGreaterThanOrEqual(64);
    }
  });

  test('one catalog supplies both planes and glint coordinates', () => {
    const before = getStarCatalogCallCount();
    const sky = prepareSky('cinder');
    expect(sky.svg({ layer: 'backdrop-base' })).toContain('interstellar-medium');
    expect(sky.svg({ layer: 'stars-all' })).toContain('foreground-stars');
    expect(sky.brightStars.length).toBeGreaterThanOrEqual(60);
    expect(getStarCatalogCallCount() - before).toBe(1);
  });
  test('precomputed glint table matches the live generator for every canonical sky preset', () => {
    for (const scene of ['cinder', 'cygnus'] as const) {
      const generated = selectBrightStarsForGlints(extractSkyBrightStars(scene), MAX_GLINT_COUNT);
      expect(PRECOMPUTED_SKY_GLINT_STARS[scene]).toEqual(generated);
      expect(PRECOMPUTED_SKY_GLINT_STARS[scene].length).toBe(MAX_GLINT_COUNT);
    }
  });

  test('rendering canonical skies never invokes the procedural star catalog generator', () => {
    const callsBefore = getStarCatalogCallCount();
    for (const scene of ['cinder', 'cygnus'] as const) {
      const view = mountKit((ctx) =>
        renderGalacticBackdrop(ctx, {
          id: `gb-no-gen-${scene}`,
          scene,
          motion: 'twinkle',
          viewportWidth: 1280,
          viewportHeight: 800,
        }),
      );
      try {
        expect(findDuplicateIds(view.root())).toEqual([]);
      } finally {
        view.dispose();
      }
    }
    for (const scene of GALACTIC_BACKDROP_CATALOGUE_ENTRY.scenes) {
      const sceneView = mountKit((ctx) => scene.render(ctx));
      sceneView.dispose();
    }
    expect(getStarCatalogCallCount()).toBe(callsBefore);
  });

  test('every glint sits on a real bright star with unique non-dividing periods, staggered start, and varied strength', () => {
    for (const scene of ['cinder', 'cygnus'] as const) {
      const catalog = extractSkyBrightStars(scene);
      const glints = selectSkyGlints(scene, null, DEFAULT_GLINT_COUNT);
      expect(glints.length).toBe(60);
      expect(new Set(glints.map((g) => g.fromOpacity)).size).toBe(60);
      expect(new Set(glints.map((g) => Math.abs(g.fromOpacity - g.toOpacity))).size).toBe(60);
      expect(Math.max(...glints.map((g) => g.sizePx))).toBe(20);

      const periods = glints.map((g) => g.periodMs);
      expect(new Set(periods).size).toBe(glints.length);

      for (let i = 0; i < periods.length; i += 1) {
        for (let j = i + 1; j < periods.length; j += 1) {
          const a = periods[i] ?? 1;
          const b = periods[j] ?? 1;
          expect(Math.max(a, b) % Math.min(a, b)).not.toBe(0);
        }
      }

      // Every glint maps back to an actual bright star from the generator catalog,
      // and any colored hero glint uses that exact star's generator spectrum.
      let coloredCount = 0;
      for (const glint of glints) {
        const star = catalog.find(
          (s) => Math.abs(s.normX - glint.normX) < 1e-9 && Math.abs(s.normY - glint.normY) < 1e-9,
        );
        if (star === undefined) {
          throw new Error(`glint ${glint.id} did not match any bright star in ${scene}`);
        }
        if (glint.tintSpectrum !== null) {
          coloredCount += 1;
          expect(glint.tintSpectrum).toBe(star.spectrum);
        }
        expect(glint.fromOpacity).toBeGreaterThanOrEqual(0);
        expect(glint.fromOpacity).toBeLessThanOrEqual(1);
        expect(glint.toOpacity).toBeGreaterThanOrEqual(0);
        expect(glint.toOpacity).toBeLessThanOrEqual(1);
        expect(Math.max(glint.fromOpacity, glint.toOpacity)).toBeGreaterThanOrEqual(0.5);
      }
      expect(coloredCount).toBe(MAX_COLORED_GLINTS);
      expect(coloredCount).toBeLessThan(glints.length / 2);

      // Few glints start bright (~30%) while most start dim (~70%), with varied peak strengths.
      const startsBright = glints.filter((g) => g.fromOpacity > g.toOpacity).length;
      const startsDim = glints.filter((g) => g.fromOpacity < g.toOpacity).length;
      expect(startsBright).toBeGreaterThan(0);
      expect(startsDim).toBeGreaterThan(startsBright);

      const peaks = new Set(glints.map((g) => Math.max(g.fromOpacity, g.toOpacity)));
      expect(peaks.size).toBeGreaterThanOrEqual(4);

      // Projection keeps every glint centered on its star across window sizes.
      const coverWide = computeSkyCoverBox(1600, 900);
      const coverTall = computeSkyCoverBox(650, 900);
      for (const glint of glints) {
        const boxWide = projectGlintBox(glint, coverWide);
        const boxTall = projectGlintBox(glint, coverTall);
        const expectedCenterXWide = coverWide.centerLeft + glint.normX * coverWide.width;
        const expectedCenterYTall = coverTall.centerTop + glint.normY * coverTall.height;
        expect(Math.abs(boxWide.left + boxWide.size / 2 - expectedCenterXWide)).toBeLessThanOrEqual(
          1,
        );
        expect(Math.abs(boxTall.top + boxTall.size / 2 - expectedCenterYTall)).toBeLessThanOrEqual(
          1,
        );
      }
    }
  });
});

describe('components/galactic-backdrop primitive, transitions, and telemetry', () => {
  test('renders 3 static full-bleed layers plus independent glint loops and stops under reducedMotion or paused', () => {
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
      // 3 static full-bleed planes (base + distant-stars + foreground-stars) + 1 glints container layer
      expect(layers.length).toBe(4);
      expect(
        findAllNodes(twinkleView.root()).filter(
          (n) => attrOfNode(n, 'data-slot') === 'galactic-backdrop-shootingStars',
        ).length,
      ).toBe(1);

      // Full-bleed sky plane images carry zero animations.
      for (const planeId of ['base', 'distant-stars', 'foreground-stars']) {
        const imgNode = findNodeById(twinkleView.root(), `gb-twinkle-v1-${planeId}-img`);
        expect(imgNode).not.toBeNull();
        expect(imgNode?.calls.some((c) => c.method === 'loop')).toBe(false);
      }

      const opacityLoops: Array<{ from: number; to: number; period: number; easing: string }> = [];
      let posLoops = 0;
      for (const node of findAllNodes(twinkleView.root())) {
        for (const call of node.calls) {
          if (call.method === 'loop' && call.args[0] === 'opacity') {
            opacityLoops.push(
              call.args[1] as { from: number; to: number; period: number; easing: string },
            );
          }
          if (call.method === 'loop' && (call.args[0] === 'left' || call.args[0] === 'top')) {
            posLoops += 1;
          }
        }
      }
      expect(posLoops).toBe(0);
      const cover = computeSkyCoverBox(960, 540);
      const visible = selectSkyGlints('cinder', null).filter((g) => {
        const { left, top, size } = projectGlintBox(g, cover);
        return left < 960 && top < 540 && left + size > 0 && top + size > 0;
      });
      expect(opacityLoops.map((l) => l.period)).toEqual(visible.map((g) => g.periodMs));
      expect(new Set(opacityLoops.map((l) => l.period)).size).toBe(visible.length);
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
        const layers = findAllNodes(staticView.root()).filter(
          (n) => attrOfNode(n, 'data-slot') === 'galactic-backdrop-layer',
        );
        expect(layers.length).toBe(3);
        const loops = findAllNodes(staticView.root()).flatMap((n) =>
          n.calls.filter((c) => c.method === 'loop'),
        );
        expect(loops.length).toBe(0);
      } finally {
        staticView.dispose();
      }
    }
  });

  test('staggers fog then star layers on transitions, recedes outgoing stages in reverse order, and snaps under reducedMotion', () => {
    const controller = createGalacticBackdropController();
    const reasons: string[] = [];
    let allowChange = true;

    const view = mountKit((ctx) =>
      renderGalacticBackdrop(ctx, {
        id: 'gb-xfade',
        defaultScene: 'cinder',
        transitionMs: 1080,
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

      // Armed frame: incoming layers mount at opacity 0 before the staggered transition begins.
      const incomingArmed = findNodeById(view.root(), 'gb-xfade-stage-v2');
      const outgoingArmed = findNodeById(view.root(), 'gb-xfade-stage-v1');
      if (incomingArmed === null || outgoingArmed === null) {
        throw new Error('expected incoming v2 and outgoing v1 stages');
      }
      expect(attrOfNode(incomingArmed, 'data-scene')).toBe('cygnus');
      expect(attrOfNode(incomingArmed, 'data-armed')).toBe('false');
      expect(attrOfNode(outgoingArmed, 'data-scene')).toBe('cinder');
      expect(attrOfNode(outgoingArmed, 'data-outgoing')).toBe('true');

      // Flip armed -> active (as GPUI on_size_change does) and verify depth-ordered stagger delays.
      controller.call((api) => api.armTransition());
      view.rerender();

      const delayOf = (id: string): number | undefined => {
        const node = findNodeById(view.root(), id);
        const call = node?.calls.find((c) => c.method === 'transition' && c.args[0] === 'opacity');
        const policy = call?.args[1] as { delay?: number } | undefined;
        return policy?.delay;
      };
      const inBase = delayOf('gb-xfade-stage-v2-base');
      const inDistant = delayOf('gb-xfade-stage-v2-distant-stars');
      const inForeground = delayOf('gb-xfade-stage-v2-foreground-stars');
      const inGlints = delayOf('gb-xfade-stage-v2-glints');
      expect(inBase).toBe(0);
      expect(inDistant).toBeGreaterThan(inBase ?? 0);
      expect(inForeground).toBeGreaterThan(inDistant ?? 0);
      expect(inGlints).toBeGreaterThan(inForeground ?? 0);

      const outGlints = delayOf('gb-xfade-stage-v1-glints');
      const outForeground = delayOf('gb-xfade-stage-v1-foreground-stars');
      const outDistant = delayOf('gb-xfade-stage-v1-distant-stars');
      const outBase = delayOf('gb-xfade-stage-v1-base');
      expect(outGlints).toBe(0);
      expect(outForeground).toBeGreaterThan(outGlints ?? 0);
      expect(outDistant).toBeGreaterThan(outForeground ?? 0);
      expect(outBase).toBeGreaterThan(outDistant ?? 0);

      // Outgoing glints fade out statically (no continuous .loop() calls on receding stars).
      const outgoingGlintsNode = findNodeById(view.root(), 'gb-xfade-stage-v1-glints');
      expect(
        outgoingGlintsNode !== null &&
          findAllNodes(outgoingGlintsNode).some((n) => n.calls.some((c) => c.method === 'loop')),
      ).toBe(false);
      expect(findDuplicateIds(view.root())).toEqual([]);

      // Pure timing table scales cleanly and stays within total duration.
      for (const plane of ['base', 'distant-stars', 'foreground-stars', 'glints'] as const) {
        for (const dir of ['in', 'out'] as const) {
          const p = resolveLayerTransitionPolicy(plane, dir, 900);
          expect(p.delay + p.duration).toBeLessThanOrEqual(900);
        }
      }

      const telemetry = controller.call((api) => api.getTelemetry());
      expect(telemetry?.transitioning).toBe(true);
      expect(telemetry?.outgoingScene).toBe('cinder');
      expect(telemetry?.layerCount).toBe(3);
      expect(telemetry?.glintCount).toBe(DEFAULT_GLINT_COUNT);
      expect(collectNodeText(view.root()).join(' ')).toContain('xfade cinder->cygnus');

      // Rapid interruption keeps up to 2 outgoing stages without duplicate IDs.
      expect(controller.call((api) => api.setScene('cinder'))).toBe(true);
      view.rerender();
      expect(
        findAllNodes(view.root()).filter(
          (n) => attrOfNode(n, 'data-slot') === 'galactic-backdrop-outgoing',
        ).length,
      ).toBe(2);
      expect(findDuplicateIds(view.root())).toEqual([]);

      controller.call((api) => api.completeTransition());
      view.rerender();
      expect(findNodeById(view.root(), 'gb-xfade-stage-v1')).toBeNull();
      expect(findNodeById(view.root(), 'gb-xfade-stage-v2')).toBeNull();
      expect(findNodeById(view.root(), 'gb-xfade-stage-v3')).not.toBeNull();
      expect(controller.call((api) => api.getTelemetry())?.transitioning).toBe(false);

      controller.call((api) => api.pause());
      view.rerender();
      expect(controller.call((api) => api.getTelemetry())?.motion).toBe('paused');
      expect(controller.call((api) => api.getTelemetry())?.glintCount).toBe(0);
      const generated = controller.call((api) => api.generateSvg());
      expect(generated).toContain('<title id="cinder-title">Cinder Veil</title>');
      expect(reasons).toEqual(['scene-change', 'scene-change', 'scene-change']);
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

  test('renders dedicated color-matched shooting-star layer aligned to trajectory and suppresses it under pause or reducedMotion', () => {
    expect(resolveShootingStarPalette('cinder', null)).toBe('cinder');
    expect(resolveShootingStarPalette('cygnus', undefined)).toBe('cygnus');
    expect(resolveShootingStarPalette('cinder', 2)).toBe('place-2');
    expect(nextShootingStarDelayMs(0, true)).toBeGreaterThanOrEqual(10_000);
    expect(nextShootingStarDelayMs(1, false)).toBeGreaterThanOrEqual(22_000);

    const samplePlan = planShootingStar(3, 1280, 720, 'place-2', 1);
    const traj = SHOOTING_STAR_TRAJECTORIES[1];
    if (!traj) throw new Error('missing trajectory 1');
    const dx = samplePlan.endLeft - samplePlan.startLeft;
    const dy = samplePlan.endTop - samplePlan.startTop;
    const len = Math.hypot(dx, dy);
    expect(Math.abs(dx / len - traj.dxUnit)).toBeLessThan(0.02);
    expect(Math.abs(dy / len - traj.dyUnit)).toBeLessThan(0.02);

    const controller = createGalacticBackdropController();
    const view = mountKit((ctx) =>
      renderGalacticBackdrop(ctx, {
        id: 'gb-meteor',
        defaultScene: 'cygnus',
        showInstrumentation: true,
        controller,
        viewportWidth: 1280,
        viewportHeight: 720,
      }),
    );
    try {
      const plan = controller.call((api) => api.triggerShootingStar());
      expect(plan).not.toBeNull();
      expect(plan?.palette).toBe('cygnus');
      view.rerender();

      const armedCarrier = findNodeById(view.root(), `gb-meteor-meteor-${plan?.sequence}`);
      expect(armedCarrier).not.toBeNull();
      // Transition must already be registered on the armed frame so GPUI interpolates on launch.
      expect(
        armedCarrier?.calls.some((c) => c.method === 'transition' && c.args[0] === 'left'),
      ).toBe(true);
      expect(
        armedCarrier?.calls.some((c) => c.method === 'left' && c.args[0] === plan?.startLeft),
      ).toBe(true);

      controller.call((api) => api.launchShootingStar(plan?.sequence ?? 0));
      view.rerender();
      const flyingCarrier = findNodeById(view.root(), `gb-meteor-meteor-${plan?.sequence}`);
      const flyingSprite = findNodeById(view.root(), `gb-meteor-meteor-${plan?.sequence}-sprite`);
      expect(
        flyingCarrier?.calls.some((c) => c.method === 'left' && c.args[0] === plan?.endLeft),
      ).toBe(true);
      expect(
        flyingCarrier?.calls.some((c) => c.method === 'transition' && c.args[0] === 'left'),
      ).toBe(true);
      expect(
        flyingCarrier?.calls.some((c) => c.method === 'transition' && c.args[0] === 'top'),
      ).toBe(true);
      expect(
        flyingCarrier?.calls.some((c) => c.method === 'transition' && c.args[0] === 'opacity'),
      ).toBe(true);
      expect(
        flyingSprite?.calls.some((c) => c.method === 'transition' && c.args[0] === 'opacity'),
      ).toBe(true);
      expect(collectNodeText(view.root()).join(' ')).toContain('meteor cygnus');

      controller.call((api) => api.clearShootingStar(plan?.sequence));
      view.rerender();
      expect(findNodeById(view.root(), `gb-meteor-meteor-${plan?.sequence}`)).toBeNull();

      controller.call((api) => api.pause());
      expect(controller.call((api) => api.triggerShootingStar())).toBeNull();
    } finally {
      view.dispose();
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

      const meteorBtn = findNodeById(liveView.root(), 'sink-gb-shooting-star');
      if (meteorBtn === null) throw new Error('missing shooting-star button');
      liveView.click(meteorBtn);
      const backdropWithMeteor = findNodeById(liveView.root(), 'sink-galactic-backdrop-live');
      if (backdropWithMeteor === null) throw new Error('missing live backdrop after meteor click');
      expect(attrOfNode(backdropWithMeteor, 'data-meteor-active')).toBe('true');
      expect(findDuplicateIds(liveView.root())).toEqual([]);
    } finally {
      liveView.dispose();
    }
  });
});
