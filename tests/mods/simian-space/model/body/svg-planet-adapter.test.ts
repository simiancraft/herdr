import { describe, expect, test } from 'bun:test';
import {
  buildSvgLoadTestDefinitions,
  DEFAULT_SVG_PLANET_DEF,
  generateHostPlanetSvg,
  SVG_PLANET_SIZES,
} from '../../../../../src/mods/simian-space/model/body/svg-planet-adapter.ts';

describe('svg-planet-adapter (single contact point with model/planet/render.ts)', () => {
  test('generates host-corrected SVG strings for 256, 96, and 32 px with viewBox 896 and half stated size', () => {
    for (const size of SVG_PLANET_SIZES) {
      const out = generateHostPlanetSvg(DEFAULT_SVG_PLANET_DEF, size);
      const half = size / 2;
      expect(out.svg).toContain(`width="${half}"`);
      expect(out.svg).toContain(`height="${half}"`);
      expect(out.svg).toContain('viewBox="0 0 896 896"');
      expect(out.bytes).toBeGreaterThan(2000);
      expect(out.generateMs).toBeGreaterThanOrEqual(0);
    }
  });

  test('buildSvgLoadTestDefinitions creates a definition list of the requested length', () => {
    expect(buildSvgLoadTestDefinitions(1)).toHaveLength(1);
    expect(buildSvgLoadTestDefinitions(20)).toHaveLength(20);
    expect(buildSvgLoadTestDefinitions(200)).toHaveLength(200);
    expect(buildSvgLoadTestDefinitions(0)).toHaveLength(0);
  });
});
