#!/usr/bin/env bun
/**
 * Generates and verifies the layered procedural SVG sky assets for
 * `galactic-backdrop` using the byte-exact generator in
 * `src/lib/simian-herdr-ui/components/galactic-backdrop/skies.ts`.
 *
 * Usage:
 *   bun scripts/generate-skies.ts --check     # verify canonical & seed-839 SHA-256 hashes only
 *   bun scripts/generate-skies.ts             # verify hashes and write layered GPUI SVG assets
 */

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  makeSky,
  SKY_HEIGHT,
  SKY_REFERENCE_HASHES,
  SKY_SEED_839_HASHES,
  SKY_WIDTH,
  type SkyName,
  type SkyOptions,
} from '../src/lib/simian-herdr-ui/components/galactic-backdrop/skies.ts';

const ART_DIR = resolve(import.meta.dir, '../src/mods/simian-space/assets/art');
const GAS_W = Math.round(SKY_WIDTH / 2);
const GAS_H = Math.round(SKY_HEIGHT / 2);

interface LayerExportSpec {
  readonly file: string;
  readonly scene: SkyName;
  readonly options: SkyOptions;
}

const LAYER_EXPORTS: readonly LayerExportSpec[] = [
  {
    file: 'sky-cygnus-gas.svg',
    scene: 'cygnus',
    options: {
      layer: 'interstellar-medium',
      prefix: 'cygnus-gas',
      renderWidth: GAS_W,
      renderHeight: GAS_H,
    },
  },
  {
    file: 'sky-cygnus-distant.svg',
    scene: 'cygnus',
    options: { layer: 'distant-stars', prefix: 'cygnus-distant', standaloneLayer: true },
  },
  {
    file: 'sky-cygnus-foreground.svg',
    scene: 'cygnus',
    options: { layer: 'foreground-stars', prefix: 'cygnus-foreground', standaloneLayer: true },
  },
  {
    file: 'sky-cinder-gas.svg',
    scene: 'cinder',
    options: {
      layer: 'interstellar-medium',
      prefix: 'cinder-gas',
      renderWidth: GAS_W,
      renderHeight: GAS_H,
    },
  },
  {
    file: 'sky-cinder-shell.svg',
    scene: 'cinder',
    options: {
      layer: 'shock-fronts',
      prefix: 'cinder-shell',
      renderWidth: GAS_W,
      renderHeight: GAS_H,
      standaloneLayer: true,
    },
  },
  {
    file: 'sky-cinder-distant.svg',
    scene: 'cinder',
    options: { layer: 'distant-stars', prefix: 'cinder-distant', standaloneLayer: true },
  },
  {
    file: 'sky-cinder-foreground.svg',
    scene: 'cinder',
    options: {
      layer: 'foreground-stars',
      prefix: 'cinder-foreground',
      anchorFilter: 'free',
      standaloneLayer: true,
    },
  },
  {
    file: 'sky-cinder-gas-anchors.svg',
    scene: 'cinder',
    options: {
      layer: 'foreground-stars',
      prefix: 'cinder-gas-anchors',
      anchorFilter: 'gas',
      standaloneLayer: true,
    },
  },
  {
    file: 'sky-cinder-shell-anchors.svg',
    scene: 'cinder',
    options: {
      layer: 'foreground-stars',
      prefix: 'cinder-shell-anchors',
      anchorFilter: 'shell',
      standaloneLayer: true,
    },
  },
];

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function verifyReference(
  label: string,
  name: SkyName,
  seed: number | undefined,
  expected: { readonly bytes: number; readonly sha256: string },
): void {
  const xml = makeSky(name, seed === undefined ? {} : { seed });
  const bytes = Buffer.byteLength(xml, 'utf8');
  const hash = sha256(xml);
  if (bytes !== expected.bytes || hash !== expected.sha256) {
    throw new Error(
      `${label} mismatch: got ${bytes} bytes (${hash}), expected ${expected.bytes} bytes (${expected.sha256})`,
    );
  }
  console.log(`ok     ${label.padEnd(18)} ${String(bytes).padStart(7)} B  ${hash}`);
}

verifyReference('cygnus (default)', 'cygnus', undefined, SKY_REFERENCE_HASHES.cygnus);
verifyReference('cinder (default)', 'cinder', undefined, SKY_REFERENCE_HASHES.cinder);
verifyReference('cygnus (seed 839)', 'cygnus', 839, SKY_SEED_839_HASHES.cygnus);
verifyReference('cinder (seed 839)', 'cinder', 839, SKY_SEED_839_HASHES.cinder);

if (!process.argv.includes('--check')) {
  mkdirSync(ART_DIR, { recursive: true });
  for (const spec of LAYER_EXPORTS) {
    const xml = makeSky(spec.scene, spec.options);
    const outPath = resolve(ART_DIR, spec.file);
    writeFileSync(outPath, xml, 'utf8');
    console.log(
      `wrote  ${spec.file.padEnd(28)} ${String(Buffer.byteLength(xml, 'utf8')).padStart(7)} B`,
    );
  }
}
