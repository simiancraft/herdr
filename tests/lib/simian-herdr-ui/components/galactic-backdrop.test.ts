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
const {
  computeSkyCoverBox,
  computeSkyLayerPose,
  computeSkyLoopBounds,
  resolveGalacticPlanes,
  SKY_PARALLAX_PERIOD_SECONDS,
  SKY_PARALLAX_SCALE,
} = await import('../../../../src/lib/simian-herdr-ui/components/galactic-backdrop/motion.ts');
const {
  describeSkyPreset,
  makeSkies,
  makeSky,
  SKY_HEIGHT,
  SKY_REFERENCE_HASHES,
  SKY_SEED_839_HASHES,
  SKY_WIDTH,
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

  test('matches documented structural star, filament, and anchored-light counts', () => {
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

    // Split standalone foreground anchors for Cinder: 6 move with gas, 2 move with shell.
    const gasAnchors = makeSky('cinder', {
      layer: 'foreground-stars',
      standaloneLayer: true,
      anchorFilter: 'gas',
    });
    const shellAnchors = makeSky('cinder', {
      layer: 'foreground-stars',
      standaloneLayer: true,
      anchorFilter: 'shell',
    });
    expect(gasAnchors).toContain('translate(508 492)');
    expect(shellAnchors).toContain('translate(1067 169)');
    expect(shellAnchors).toContain('translate(1180 264)');
    expect(gasAnchors).not.toContain('translate(1067 169)');
  });

  test('layered SVG assets for every Cygnus and Cinder plane exist on disk', () => {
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

describe('components/galactic-backdrop parallax math', () => {
  test('48-second figure-eight pose closes seamlessly and respects per-plane travel budgets', () => {
    const planes = resolveGalacticPlanes('cinder');
    expect(planes.map((p) => [p.id, p.maxX, p.maxY])).toEqual([
      ['gas', 3, 1.5],
      ['shell', 6, 3],
      ['distant', 10, 5],
      ['foreground', 22, 11],
      ['gas-anchors', 3, 1.5],
      ['shell-anchors', 6, 3],
    ]);

    const fg = planes[3];
    if (fg === undefined) throw new Error('missing foreground plane');

    const start = computeSkyLayerPose(fg, 0, 0, 0);
    const end = computeSkyLayerPose(fg, SKY_PARALLAX_PERIOD_SECONDS, 0, 0);
    const quarter = computeSkyLayerPose(fg, SKY_PARALLAX_PERIOD_SECONDS / 4, 0, 0);
    const eighth = computeSkyLayerPose(fg, SKY_PARALLAX_PERIOD_SECONDS / 8, 0, 0);

    expect(start).toEqual(end);
    expect(start.scale).toBe(SKY_PARALLAX_SCALE);
    expect(start.tx).toBeCloseTo(-((SKY_WIDTH * 0.04) / 2), 3);
    expect(start.ty).toBeCloseTo(-((SKY_HEIGHT * 0.04) / 2), 3);
    // At quarter period sin(pi/2) = 1 while sin(pi) = 0; foreground shifts by 0.35 * 22 = 7.7.
    expect(quarter.tx).toBeCloseTo(start.tx - 7.7, 3);
    expect(quarter.ty).toBeCloseTo(start.ty, 3);
    // At eighth period sin(2 * pi/4) = 1; vertical shifts by 0.35 * 11 = 3.85.
    expect(eighth.ty).toBeCloseTo(start.ty - 3.85, 3);
  });

  test('overscan cover box guarantees full coverage with 1:2 X:Y loop periods', () => {
    const cover = computeSkyCoverBox(1280, 720);
    expect(cover.width).toBeGreaterThan(1280);
    expect(cover.height).toBeGreaterThan(720);
    expect(cover.centerLeft).toBeLessThan(0);
    expect(cover.centerTop).toBeLessThan(0);

    const fg = resolveGalacticPlanes('cygnus')[2];
    if (fg === undefined) throw new Error('missing foreground plane');
    const bounds = computeSkyLoopBounds(cover, fg, 0, 0);
    expect(bounds.periodXMs).toBe(48000);
    expect(bounds.periodYMs).toBe(24000);
    expect(bounds.leftTo).toBeGreaterThan(bounds.leftFrom);
    expect(bounds.topTo).toBeGreaterThan(bounds.topFrom);
    // Even at extreme travel, left edge stays <= 0 so no gap opens.
    expect(bounds.leftTo).toBeLessThanOrEqual(0);
    expect(bounds.topTo).toBeLessThanOrEqual(0);
  });
});

describe('components/galactic-backdrop primitive, transitions, and telemetry', () => {
  test('emits native GPUI parallax loops in auto mode and removes loops under reducedMotion or paused', () => {
    const autoView = mountKit((ctx) =>
      renderGalacticBackdrop(ctx, {
        id: 'gb-auto',
        scene: 'cygnus',
        motion: 'auto',
        viewportWidth: 960,
        viewportHeight: 540,
      }),
    );
    try {
      expect(autoView.root().idName).toBe('gb-auto');
      expect(attrOfNode(autoView.root(), 'data-slot')).toBe('galactic-backdrop');
      const layers = findAllNodes(autoView.root()).filter(
        (n) => attrOfNode(n, 'data-slot') === 'galactic-backdrop-layer',
      );
      expect(layers.length).toBe(3);

      let leftLoops = 0;
      let topLoops = 0;
      for (const node of findAllNodes(autoView.root())) {
        for (const call of node.calls) {
          if (call.method === 'loop' && call.args[0] === 'left') leftLoops += 1;
          if (call.method === 'loop' && call.args[0] === 'top') topLoops += 1;
        }
      }
      expect(leftLoops).toBe(3);
      expect(topLoops).toBe(3);
      expect(findDuplicateIds(autoView.root())).toEqual([]);
    } finally {
      autoView.dispose();
    }

    const staticView = mountKit((ctx) =>
      renderGalacticBackdrop(ctx, {
        id: 'gb-reduced',
        scene: 'cinder',
        motion: 'auto',
        reducedMotion: true,
        viewportWidth: 960,
        viewportHeight: 540,
      }),
    );
    try {
      const layers = findAllNodes(staticView.root()).filter(
        (n) => attrOfNode(n, 'data-slot') === 'galactic-backdrop-layer',
      );
      expect(layers.length).toBe(6);
      const loops = findAllNodes(staticView.root()).flatMap((n) =>
        n.calls.filter((c) => c.method === 'loop'),
      );
      expect(loops.length).toBe(0);
    } finally {
      staticView.dispose();
    }
  });

  test('crossfades version-to-version using a stable outgoing stage ID, completes cleanly, and snaps under reducedMotion', () => {
    const controller = createGalacticBackdropController();
    const reasons: string[] = [];
    let allowChange = true;

    const view = mountKit((ctx) =>
      renderGalacticBackdrop(ctx, {
        id: 'gb-xfade',
        defaultScene: 'cygnus',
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
      // Initial state: Cygnus v1, no outgoing stage.
      expect(findNodeById(view.root(), 'gb-xfade-stage-v1')).not.toBeNull();
      expect(
        findAllNodes(view.root()).filter(
          (n) => attrOfNode(n, 'data-slot') === 'galactic-backdrop-outgoing',
        ).length,
      ).toBe(0);
      expect(controller.call((api) => api.getTelemetry())?.transitioning).toBe(false);

      // Cancelable onSceneChange prevents transition when canceled.
      allowChange = false;
      expect(controller.call((api) => api.setScene('cinder'))).toBe(false);
      expect(controller.call((api) => api.getTelemetry())?.scene).toBe('cygnus');
      expect(controller.call((api) => api.getTelemetry())?.version).toBe(1);

      // Accepted transition: v2 Cinder mounts underneath, v1 Cygnus stays on top with SAME ID fading out.
      allowChange = true;
      expect(controller.call((api) => api.setScene('cinder'))).toBe(true);
      view.rerender();

      const incoming = findNodeById(view.root(), 'gb-xfade-stage-v2');
      const outgoing = findNodeById(view.root(), 'gb-xfade-stage-v1');
      if (incoming === null || outgoing === null) {
        throw new Error('expected incoming v2 and outgoing v1 stages');
      }
      expect(attrOfNode(incoming, 'data-scene')).toBe('cinder');
      expect(attrOfNode(outgoing, 'data-scene')).toBe('cygnus');
      expect(attrOfNode(outgoing, 'data-outgoing')).toBe('true');
      expect(outgoing.calls.some((c) => c.method === 'transition' && c.args[0] === 'opacity')).toBe(
        true,
      );
      expect(findDuplicateIds(view.root())).toEqual([]);

      const telemetry = controller.call((api) => api.getTelemetry());
      expect(telemetry?.transitioning).toBe(true);
      expect(telemetry?.outgoingScene).toBe('cygnus');
      expect(telemetry?.layerCount).toBe(6);
      expect(collectNodeText(view.root()).join(' ')).toContain('xfade cygnus->cinder');

      // Completing transition unmounts outgoing stage cleanly.
      controller.call((api) => api.completeTransition());
      view.rerender();
      expect(findNodeById(view.root(), 'gb-xfade-stage-v1')).toBeNull();
      expect(findNodeById(view.root(), 'gb-xfade-stage-v2')).not.toBeNull();
      expect(controller.call((api) => api.getTelemetry())?.transitioning).toBe(false);

      // Imperative camera, pose, and SVG generation APIs work through the controller.
      controller.call((api) => {
        api.setCamera(0.5, -0.25);
        api.pose(12);
      });
      view.rerender();
      const posedTelemetry = controller.call((api) => api.getTelemetry());
      expect(posedTelemetry?.cameraX).toBe(0.5);
      expect(posedTelemetry?.cameraY).toBe(-0.25);
      expect(posedTelemetry?.motion).toBe('manual');
      expect(posedTelemetry?.poseSeconds).toBe(12);
      const generated = controller.call((api) => api.generateSvg());
      expect(generated).toContain('<title id="cinder-title">Cinder Veil</title>');
      expect(reasons).toEqual(['scene-change', 'scene-change']);
    } finally {
      view.dispose();
    }

    // Under reducedMotion, scene switch snaps immediately without mounting an outgoing stage.
    const reducedCtrl = createGalacticBackdropController();
    const reducedView = mountKit((ctx) =>
      renderGalacticBackdrop(ctx, {
        id: 'gb-reduced-snap',
        defaultScene: 'cygnus',
        reducedMotion: true,
        controller: reducedCtrl,
      }),
    );
    try {
      reducedCtrl.call((api) => api.setScene('cinder'));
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

    // Interactive scene button switches live backdrop from Cygnus Drift to Cinder Veil.
    const interactiveScene = GALACTIC_BACKDROP_CATALOGUE_ENTRY.scenes[0];
    if (interactiveScene === undefined) throw new Error('missing interactive scene');
    const liveView = mountKit((ctx) => interactiveScene.render(ctx));
    try {
      const backdropBefore = findNodeById(liveView.root(), 'sink-galactic-backdrop-live');
      if (backdropBefore === null) throw new Error('missing live backdrop before click');
      expect(attrOfNode(backdropBefore, 'data-scene')).toBe('cygnus');

      const cinderBtn = findNodeById(liveView.root(), 'sink-gb-preset-cinder');
      if (cinderBtn === null) throw new Error('missing Cinder Veil button');
      liveView.click(cinderBtn);

      const backdropAfter = findNodeById(liveView.root(), 'sink-galactic-backdrop-live');
      if (backdropAfter === null) throw new Error('missing live backdrop after click');
      expect(attrOfNode(backdropAfter, 'data-scene')).toBe('cinder');
      expect(attrOfNode(backdropAfter, 'data-transitioning')).toBe('true');
      expect(findDuplicateIds(liveView.root())).toEqual([]);
    } finally {
      liveView.dispose();
    }
  });
});
