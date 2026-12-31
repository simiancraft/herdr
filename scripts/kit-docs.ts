#!/usr/bin/env bun
/**
 * Generate and verify the component catalogue section of `docs/simian-herdr-ui.md`
 * directly from `src/lib/simian-herdr-ui/catalogue.ts` so the list cannot go stale.
 *
 *   bun scripts/kit-docs.ts          # regenerate the catalogue section in place
 *   bun scripts/kit-docs.ts --check  # write nothing; fail if docs/simian-herdr-ui.md is stale
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';

export const DOC_RELATIVE_PATH = 'docs/simian-herdr-ui.md';
export const START_MARKER = '<!-- KIT-CATALOGUE:START -->';
export const END_MARKER = '<!-- KIT-CATALOGUE:END -->';

export interface CatalogueEntrySummary {
  readonly id: string;
  readonly title: string;
  readonly category: string;
  readonly summary: string;
  readonly parts: readonly string[];
  readonly sceneCount: number;
}

export interface CatalogueSnapshot {
  readonly categories: readonly string[];
  readonly categoryLabels: Readonly<Record<string, string>>;
  readonly entries: readonly CatalogueEntrySummary[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function parseEntry(raw: unknown): CatalogueEntrySummary {
  if (!isRecord(raw)) {
    throw new Error('Catalogue entry must be an object');
  }
  const { id, title, category, summary, parts, scenes } = raw;
  if (
    typeof id !== 'string' ||
    typeof title !== 'string' ||
    typeof category !== 'string' ||
    typeof summary !== 'string' ||
    !isStringArray(parts) ||
    !Array.isArray(scenes)
  ) {
    throw new Error(`Malformed catalogue entry: ${String(id)}`);
  }
  return {
    id,
    title,
    category,
    summary,
    parts: [...parts],
    sceneCount: scenes.length,
  };
}

function parseCategoryLabels(raw: unknown): Record<string, string> {
  if (!isRecord(raw)) {
    throw new Error('KIT_CATEGORY_LABELS must be an object');
  }
  const labels: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== 'string') {
      throw new Error(`KIT_CATEGORY_LABELS.${key} must be a string`);
    }
    labels[key] = value;
  }
  return labels;
}

/**
 * Bundles `catalogue.ts` and `scene-types.ts` in memory with proxy stubs for
 * Herdr's runtime-provided modules and returns the live registered catalogue.
 */
export async function loadCatalogue(root: string): Promise<CatalogueSnapshot> {
  const cataloguePath = join(root, 'src/lib/simian-herdr-ui/catalogue.ts');
  const sceneTypesPath = join(root, 'src/lib/simian-herdr-ui/components/scene-types.ts');
  const entrySource = [
    `export { KIT_CATALOGUE } from ${JSON.stringify(cataloguePath)};`,
    `export { KIT_COMPONENT_CATEGORIES, KIT_CATEGORY_LABELS } from ${JSON.stringify(sceneTypesPath)};`,
  ].join('\n');

  const bundled = await build({
    stdin: {
      contents: entrySource,
      resolveDir: root,
      loader: 'ts',
      sourcefile: 'kit-docs-entry.ts',
    },
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'neutral',
    mainFields: ['module', 'main'],
    plugins: [
      {
        name: 'herdr-runtime-stubs',
        setup(pluginBuild) {
          pluginBuild.onResolve({ filter: /^(gpui-kit|gpui-base|gpui-fps|herdr)$/ }, (args) => ({
            path: args.path,
            namespace: 'herdr-stub',
          }));
          pluginBuild.onLoad({ filter: /.*/, namespace: 'herdr-stub' }, () => ({
            contents:
              'const noop = () => ({}); module.exports = new Proxy({}, { get: (_, k) => k === "__esModule" ? false : k === "window" ? () => undefined : noop });',
            loader: 'js',
          }));
        },
      },
    ],
  });

  const output = bundled.outputFiles[0];
  if (!output) {
    throw new Error('esbuild produced no output for kit catalogue');
  }

  const exportsObj: Record<string, unknown> = {};
  const moduleObj: { exports: Record<string, unknown> } = { exports: exportsObj };
  runInNewContext(output.text, {
    exports: exportsObj,
    module: moduleObj,
    require: () => ({}),
    console,
    Math,
    Date,
    Map,
    Set,
    WeakMap,
    Object,
    Array,
    Number,
    String,
    Boolean,
    JSON,
    RegExp,
    Error,
    TypeError,
    RangeError,
  });

  const exported = moduleObj.exports;
  const rawCategories = exported.KIT_COMPONENT_CATEGORIES;
  if (!isStringArray(rawCategories)) {
    throw new Error('KIT_COMPONENT_CATEGORIES is missing or invalid');
  }
  const categoryLabels = parseCategoryLabels(exported.KIT_CATEGORY_LABELS);
  const rawCatalogue = exported.KIT_CATALOGUE;
  if (!Array.isArray(rawCatalogue)) {
    throw new Error('KIT_CATALOGUE is missing or invalid');
  }

  return {
    categories: [...rawCategories],
    categoryLabels,
    entries: rawCatalogue.map(parseEntry),
  };
}

function escapeCell(text: string): string {
  return text.replaceAll('|', '\\|').replaceAll('\n', ' ').trim();
}

/** Renders the Markdown block placed between `START_MARKER` and `END_MARKER`. */
export function renderCatalogueMarkdown(snapshot: CatalogueSnapshot): string {
  const totalComponents = snapshot.entries.length;
  const totalScenes = snapshot.entries.reduce((sum, entry) => sum + entry.sceneCount, 0);
  const byCategory = new Map<string, CatalogueEntrySummary[]>();

  for (const category of snapshot.categories) {
    byCategory.set(category, []);
  }
  for (const entry of snapshot.entries) {
    const bucket = byCategory.get(entry.category);
    if (bucket) {
      bucket.push(entry);
    } else {
      byCategory.set(entry.category, [entry]);
    }
  }

  const lines: string[] = [
    `<!-- Generated from src/lib/simian-herdr-ui/catalogue.ts by scripts/kit-docs.ts. Do not edit by hand. -->`,
    '',
    `**${totalComponents} components** across **${snapshot.categories.length} groups** (**${totalScenes} scenes**), rendered live in Simian Space's **Components** tab.`,
  ];

  for (const category of snapshot.categories) {
    const groupEntries = [...(byCategory.get(category) ?? [])].sort((a, b) =>
      a.title.localeCompare(b.title),
    );
    const label = snapshot.categoryLabels[category] ?? category;
    lines.push(
      '',
      `### ${label} (${groupEntries.length})`,
      '',
      '| Component | Parts | Scenes | Summary |',
      '| --- | --- | ---: | --- |',
    );
    for (const entry of groupEntries) {
      const link = `[${escapeCell(entry.title)}](../src/lib/simian-herdr-ui/components/${entry.id}/)`;
      const parts = entry.parts.map((part) => `\`${escapeCell(part)}\``).join(', ');
      lines.push(`| ${link} | ${parts} | ${entry.sceneCount} | ${escapeCell(entry.summary)} |`);
    }
  }

  return lines.join('\n');
}

/** Replaces the region between `START_MARKER` and `END_MARKER` inside `docText`. */
export function replaceCatalogueBlock(docText: string, generatedBlock: string): string {
  const startIdx = docText.indexOf(START_MARKER);
  const endIdx = docText.indexOf(END_MARKER);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error(`Expected ${START_MARKER} before ${END_MARKER} in ${DOC_RELATIVE_PATH}`);
  }
  const before = docText.slice(0, startIdx + START_MARKER.length);
  const after = docText.slice(endIdx);
  return `${before}\n\n${generatedBlock}\n\n${after}`;
}

export async function syncCatalogueDoc(
  root: string,
  options: { readonly check: boolean },
): Promise<{ readonly changed: boolean; readonly components: number; readonly scenes: number }> {
  const docPath = join(root, DOC_RELATIVE_PATH);
  if (!existsSync(docPath)) {
    throw new Error(`Missing ${DOC_RELATIVE_PATH}`);
  }
  const snapshot = await loadCatalogue(root);
  const current = readFileSync(docPath, 'utf8');
  const next = replaceCatalogueBlock(current, renderCatalogueMarkdown(snapshot));
  const changed = next !== current;
  if (changed && !options.check) {
    writeFileSync(docPath, next, 'utf8');
  }
  return {
    changed,
    components: snapshot.entries.length,
    scenes: snapshot.entries.reduce((sum, entry) => sum + entry.sceneCount, 0),
  };
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, '..');
  const check = process.argv.includes('--check');
  const result = await syncCatalogueDoc(root, { check });
  if (!result.changed) {
    console.log(`kit docs are current (${result.components} components, ${result.scenes} scenes)`);
  } else if (check) {
    console.error(
      `${DOC_RELATIVE_PATH} is out of date with src/lib/simian-herdr-ui/catalogue.ts. Run \`bun scripts/kit-docs.ts\` and commit the result.`,
    );
    process.exit(1);
  } else {
    console.log(
      `updated ${DOC_RELATIVE_PATH} (${result.components} components, ${result.scenes} scenes)`,
    );
  }
}
