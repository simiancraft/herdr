/**
 * Verification suite for the Simian Space primitive gallery catalogue, variant scene renderer,
 * and structure enforcement detectors.
 */

import { describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  measureRender,
  resetHerdrMock,
} from '../kit-standin.ts';
import { PRIMITIVE_GALLERY, PRIMITIVE_GALLERY_BY_FILE } from './catalogue.ts';
import {
  findExportedFunctions,
  findUncataloguedPrimitives,
  type PrimitiveCatalogueAudit,
} from './enforce.ts';
import {
  type GalleryTier,
  type GalleryTokens,
  galleryEntrySlug,
  type PrimitiveGalleryVariant,
  renderGalleryEntryScene,
} from './types.ts';

await installKitStandin();
resetHerdrMock();

const { uiTokens } = await importMod<{ uiTokens: () => GalleryTokens }>('ui/tokens.ts');
const tokens = uiTokens();

const VALID_TIERS: ReadonlySet<GalleryTier> = new Set(['ui', 'bodies', 'marks']);

function withTempModRoot(setup: (modRoot: string) => void): PrimitiveCatalogueAudit {
  const root = mkdtempSync(join(tmpdir(), 'simian-gallery-enforce-'));
  try {
    setup(root);
    return findUncataloguedPrimitives(root, new Set());
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe('Primitive gallery catalogue integrity', () => {
  test('every entry has a unique file, unique name, valid tier, and unique variant labels', () => {
    expect(PRIMITIVE_GALLERY.length).toBeGreaterThan(0);
    expect(PRIMITIVE_GALLERY_BY_FILE.size).toBe(PRIMITIVE_GALLERY.length);

    const seenFiles = new Set<string>();
    const seenNames = new Set<string>();

    for (const entry of PRIMITIVE_GALLERY) {
      expect(VALID_TIERS.has(entry.tier)).toBe(true);
      expect(entry.file.startsWith(`${entry.tier}/`)).toBe(true);
      expect(entry.file.endsWith('.ts')).toBe(true);
      expect(seenFiles.has(entry.file)).toBe(false);
      expect(seenNames.has(entry.name)).toBe(false);
      seenFiles.add(entry.file);
      seenNames.add(entry.name);

      expect(PRIMITIVE_GALLERY_BY_FILE.get(entry.file)).toBe(entry);

      const minVariants = entry.singleForm === true ? 1 : 2;
      expect(entry.variants.length).toBeGreaterThanOrEqual(minVariants);

      const seenLabels = new Set<string>();
      for (const variant of entry.variants) {
        expect(variant.label.trim().length).toBeGreaterThan(0);
        expect(seenLabels.has(variant.label)).toBe(false);
        seenLabels.add(variant.label);
      }
    }
  });
});

function assertVariantRenders(variant: PrimitiveGalleryVariant): void {
  const measured = measureRender(() => variant.render(tokens));
  expect(measured.elements).toBeGreaterThanOrEqual(1);
  expect(measured.hostCalls).toBeGreaterThanOrEqual(1);
  expect(measured.result.kind.length).toBeGreaterThan(0);
}

describe('Primitive gallery variant rendering', () => {
  for (const entry of PRIMITIVE_GALLERY) {
    test(`${entry.name} (${entry.file}) renders every variant cleanly`, () => {
      for (const variant of entry.variants) {
        assertVariantRenders(variant);
      }
    });

    test(`${entry.name} (${entry.file}) composes all variants into one inspectable gallery scene`, () => {
      const measured = measureRender(() => renderGalleryEntryScene(tokens, entry));
      expect(measured.elements).toBeGreaterThanOrEqual(entry.variants.length * 2 + 2);
      expect(measured.hostCalls).toBeGreaterThanOrEqual(entry.variants.length);

      const slug = galleryEntrySlug(entry.name);
      expect(findById(measured.result, `gallery-entry-${slug}`)).not.toBeNull();
      for (let i = 0; i < entry.variants.length; i += 1) {
        expect(findById(measured.result, `gallery-variant-${slug}-${i}`)).not.toBeNull();
      }

      const texts = collectText(measured.result);
      expect(texts).toContain(entry.name);
      expect(texts).toContain(`${entry.tier} · ${entry.file}`);
      for (const variant of entry.variants) {
        expect(texts).toContain(variant.label);
      }
    });
  }
});

describe('Primitive gallery structure enforcement', () => {
  test('findExportedFunctions counts distinct exported runtime functions and ignores comments, strings, types, and private helpers', () => {
    expect(
      findExportedFunctions(`
        export type Tone = 'default' | 'accent';
        export interface ButtonProps { label: string; }
        export const TONE_MAP = { default: (t: Record<string, string>) => t.text };
        function privateHelper() { return 1; }
        export function actionButton(props: ButtonProps) { return props.label; }
      `),
    ).toEqual(['actionButton']);

    expect(
      findExportedFunctions(`
        export function firstPrimitive() { return 1; }
        export function secondPrimitive() { return 2; }
      `),
    ).toEqual(['firstPrimitive', 'secondPrimitive']);

    expect(
      findExportedFunctions(`
        export function overloaded(x: string): string;
        export function overloaded(x: number): number;
        export function overloaded(x: string | number): string | number { return x; }
      `),
    ).toEqual(['overloaded']);

    expect(
      findExportedFunctions(`
        // export function commentedLine() {}
        /* export function commentedBlock() {} */
        const sampleSingle = 'export function insideSingleString() {}';
        const sampleDouble = "export function insideDoubleString() {}";
        const sampleTemplate = \`export function insideTemplate() {}\`;
        export async function asyncPrimitive() { return sampleSingle + sampleDouble + sampleTemplate; }
        export default function () { return 0; }
      `),
    ).toEqual(['asyncPrimitive', 'default']);
  });

  test('findUncataloguedPrimitives reports missing files, stale entries, and multi-function primitive files while excluding ui/tokens.ts', () => {
    const root = mkdtempSync(join(tmpdir(), 'simian-gallery-audit-'));
    try {
      mkdirSync(join(root, 'ui'), { recursive: true });
      mkdirSync(join(root, 'bodies'), { recursive: true });
      mkdirSync(join(root, 'marks'), { recursive: true });
      mkdirSync(join(root, 'views/shell'), { recursive: true });

      writeFileSync(
        join(root, 'ui/tokens.ts'),
        'export function uiTokens() { return {}; }\nexport function helperToken() { return {}; }\n',
      );
      writeFileSync(join(root, 'ui/button.ts'), 'export function button() { return null; }\n');
      writeFileSync(join(root, 'ui/card.ts'), 'export function card() { return null; }\n');
      writeFileSync(
        join(root, 'ui/bag.ts'),
        'export function alpha() { return null; }\nexport function beta() { return null; }\n',
      );
      writeFileSync(join(root, 'bodies/planet.ts'), 'export function planet() { return null; }\n');
      writeFileSync(
        join(root, 'marks/status-badge.ts'),
        'export function statusBadge() { return null; }\n',
      );
      writeFileSync(
        join(root, 'views/shell/index.ts'),
        'export function a() { return null; }\nexport function b() { return null; }\n',
      );

      const cleanAudit = findUncataloguedPrimitives(
        root,
        new Set([
          'ui/button.ts',
          'ui/card.ts',
          'ui/bag.ts',
          'bodies/planet.ts',
          'marks/status-badge.ts',
        ]),
      );
      expect(cleanAudit.missingFromGallery).toEqual([]);
      expect(cleanAudit.staleInGallery).toEqual([]);
      expect(cleanAudit.multiFunctionPrimitives).toEqual(['ui/bag.ts']);

      const driftAudit = findUncataloguedPrimitives(
        root,
        new Set(['ui/button.ts', 'marks/ghost-mark.ts', 'ui/tokens.ts']),
      );
      expect(driftAudit.missingFromGallery).toEqual([
        'bodies/planet.ts',
        'marks/status-badge.ts',
        'ui/bag.ts',
        'ui/card.ts',
      ]);
      expect(driftAudit.staleInGallery).toEqual(['marks/ghost-mark.ts', 'ui/tokens.ts']);
      expect(driftAudit.multiFunctionPrimitives).toEqual(['ui/bag.ts']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('findUncataloguedPrimitives handles missing tier directories gracefully', () => {
    const audit = withTempModRoot((root) => {
      mkdirSync(join(root, 'ui'), { recursive: true });
      writeFileSync(
        join(root, 'ui/separator.ts'),
        'export function separator() { return null; }\n',
      );
    });
    expect(audit).toEqual({
      missingFromGallery: ['ui/separator.ts'],
      staleInGallery: [],
      multiFunctionPrimitives: [],
    });
  });
});
