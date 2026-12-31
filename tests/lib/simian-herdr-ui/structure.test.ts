/**
 * Architectural and structural invariants for `src/lib/simian-herdr-ui/`:
 * - Every `components/<name>/` folder is registered in `KIT_CATALOGUE` with scenes.
 * - Zero imports from `src/mods/`.
 * - Pure layers (`behaviors/`, `define-primitive.ts`, `roles.ts`, `store.ts`) have
 *   zero host imports (`gpui-kit`, `gpui-base`, `gpui-fps`, `gpui-shell`, `herdr`).
 * - Zero `setTimeout` or `setInterval` timers anywhere in the kit.
 * - Zero hex color literals outside `skins/tokens.ts`.
 * - Zero bare style number literals outside `skins/`.
 * - Zero barrel `index.ts` files, zero `console.*` calls, zero em dashes, and
 *   trunk-to-leaf declaration order across all kit modules.
 */

import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { setupKitTestEnv } from './standin.ts';

await setupKitTestEnv();

const { KIT_CATALOGUE, KIT_CATALOGUE_BY_ID } = await import(
  '../../../src/lib/simian-herdr-ui/catalogue.ts'
);

const REPO_ROOT = join(import.meta.dir, '../../..');
const KIT_ROOT = join(REPO_ROOT, 'src/lib/simian-herdr-ui');
const KIT_TESTS_ROOT = join(REPO_ROOT, 'tests/lib/simian-herdr-ui');

const ALLOWED_EXTERNAL_HOST_MODULES = new Set(['gpui-kit', 'gpui-base', 'herdr']);
const FORBIDDEN_HOST_IN_PURE = new Set([
  'gpui',
  'gpui-kit',
  'gpui-base',
  'gpui-fps',
  'gpui-shell',
  'herdr',
]);

function listTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      results.push(...listTsFiles(full));
    } else if (entry.endsWith('.ts')) {
      results.push(full);
    }
  }
  return results.sort();
}

function listComponentDirectories(): string[] {
  const compRoot = join(KIT_ROOT, 'components');
  return readdirSync(compRoot)
    .filter((entry) => statSync(join(compRoot, entry)).isDirectory())
    .sort();
}

function extractImports(source: string): string[] {
  const specs: string[] = [];
  const staticRegex =
    /(?:^|\n)\s*(?:import|export)\s+(?:type\s+)?[^;]*?\s+from\s+['"]([^'"]+)['"]/g;
  for (const match of source.matchAll(staticRegex)) {
    if (match[1] !== undefined) specs.push(match[1]);
  }
  const sideEffectRegex = /(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g;
  for (const match of source.matchAll(sideEffectRegex)) {
    if (match[1] !== undefined) specs.push(match[1]);
  }
  const dynamicRegex =
    /\bimport\s*\((?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*\n)*['"`]([^'"`${}]+)['"`](?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*\n)*(?:,|\))/g;
  for (const match of source.matchAll(dynamicRegex)) {
    if (match[1] !== undefined) specs.push(match[1]);
  }
  return specs;
}

describe('simian-herdr-ui architecture and catalogue invariants', () => {
  const kitFiles = listTsFiles(KIT_ROOT);
  const testFiles = listTsFiles(KIT_TESTS_ROOT);

  test('every components/<name>/ folder has an entry and scenes in KIT_CATALOGUE, with no stale entries', () => {
    const foldersOnDisk = listComponentDirectories();
    const missingFromCatalogue = foldersOnDisk.filter((dir) => !KIT_CATALOGUE_BY_ID.has(dir));
    const folderSet = new Set<string>(foldersOnDisk);
    const staleInCatalogue = KIT_CATALOGUE.map((e) => e.id).filter((id) => !folderSet.has(id));
    const emptyScenes = KIT_CATALOGUE.filter((e) => e.scenes.length === 0).map((e) => e.id);

    expect(missingFromCatalogue).toEqual([]);
    expect(staleInCatalogue).toEqual([]);
    expect(emptyScenes).toEqual([]);
  });

  test('no file in src/lib/simian-herdr-ui/ imports from src/mods/ or any unauthorized package', () => {
    const offenders: string[] = [];
    for (const file of kitFiles) {
      const rel = relative(KIT_ROOT, file).replace(/\\/g, '/');
      for (const spec of extractImports(readFileSync(file, 'utf8'))) {
        if (spec.startsWith('.')) {
          const targetRel = relative(KIT_ROOT, resolve(dirname(file), spec)).replace(/\\/g, '/');
          if (targetRel.startsWith('..')) {
            offenders.push(`${rel} -> ${targetRel}`);
          }
        } else if (!ALLOWED_EXTERNAL_HOST_MODULES.has(spec)) {
          offenders.push(`${rel} -> ${spec}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('behaviors/, primitive-types.ts, define-primitive.ts, roles.ts, and store.ts are pure TypeScript with zero host or UI-layer imports', () => {
    const isPureFile = (rel: string): boolean =>
      rel.startsWith('behaviors/') ||
      rel === 'primitive-types.ts' ||
      rel === 'define-primitive.ts' ||
      rel === 'roles.ts' ||
      rel === 'store.ts';

    const offenders: string[] = [];
    for (const file of kitFiles) {
      const rel = relative(KIT_ROOT, file).replace(/\\/g, '/');
      if (!isPureFile(rel)) continue;
      for (const spec of extractImports(readFileSync(file, 'utf8'))) {
        if (FORBIDDEN_HOST_IN_PURE.has(spec) || !spec.startsWith('.')) {
          offenders.push(`${rel} -> ${spec}`);
          continue;
        }
        const targetRel = relative(KIT_ROOT, resolve(dirname(file), spec)).replace(/\\/g, '/');
        if (!isPureFile(targetRel)) {
          offenders.push(`${rel} -> ${targetRel}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('no file in src/lib/simian-herdr-ui/ uses setTimeout or setInterval', () => {
    const timerPattern = /\b(?:setTimeout|setInterval|clearTimeout|clearInterval)\s*\(/;
    const offenders: string[] = [];
    for (const file of kitFiles) {
      const rel = relative(KIT_ROOT, file).replace(/\\/g, '/');
      if (timerPattern.test(readFileSync(file, 'utf8'))) {
        offenders.push(rel);
      }
    }
    expect(offenders).toEqual([]);
  });

  test('no hex color literals outside skins/tokens.ts and no bare numeric style calls outside skins/', () => {
    const hexLiteral = /['"]#[0-9a-fA-F]{3,8}['"]/g;
    const bareStyleCall =
      /\.(?:text_size|font_weight|line_height|gap|px|py|p|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|border|border_t|border_b|border_l|border_r|border_x|border_y|rounded|rounded_tl|rounded_tr|rounded_br|rounded_bl|opacity|w|h|min_w|min_h|max_w|max_h|size)\(\s*-?\d/;

    const hexOffenders: string[] = [];
    const bareStyleOffenders: string[] = [];

    for (const file of kitFiles) {
      const rel = relative(KIT_ROOT, file).replace(/\\/g, '/');
      const lines = readFileSync(file, 'utf8').split('\n');
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i] ?? '';
        if (rel !== 'skins/tokens.ts' && hexLiteral.test(line)) {
          hexOffenders.push(`${rel}:${i + 1}`);
        }
        hexLiteral.lastIndex = 0;

        if (!rel.startsWith('skins/') && bareStyleCall.test(line)) {
          bareStyleOffenders.push(`${rel}:${i + 1}`);
        }
      }
    }

    expect(hexOffenders).toEqual([]);
    expect(bareStyleOffenders).toEqual([]);
  });

  test('no barrel index.ts files, no console calls, no em dashes, and trunk-to-leaf declaration order', () => {
    const barrels: string[] = [];
    const consoles: string[] = [];
    const emDashes: string[] = [];
    const orderViolations: string[] = [];

    for (const file of kitFiles) {
      const rel = relative(KIT_ROOT, file).replace(/\\/g, '/');
      if (rel === 'index.ts' || rel.endsWith('/index.ts')) {
        barrels.push(rel);
      }
      const src = readFileSync(file, 'utf8');
      if (/\bconsole\.(?:log|warn|error|info|debug)\s*\(/.test(src)) {
        consoles.push(rel);
      }
      const lines = src.split('\n');
      let lastExportedLine = -1;
      const privateFnLines: Array<{ line: number; name: string }> = [];

      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i] ?? '';
        if (line.includes('\u2014')) {
          emDashes.push(`${rel}:${i + 1}`);
        }
        const privMatch = /^(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/.exec(line);
        if (privMatch?.[1] !== undefined) {
          privateFnLines.push({ line: i + 1, name: privMatch[1] });
        } else if (/^export\s+(?:async\s+)?(?:function|class|const)\b/.test(line)) {
          lastExportedLine = i + 1;
        }
      }

      if (lastExportedLine !== -1) {
        for (const fn of privateFnLines) {
          if (fn.line < lastExportedLine) {
            orderViolations.push(`${rel}:L${fn.line} (${fn.name} before L${lastExportedLine})`);
          }
        }
      }
    }

    for (const tFile of testFiles) {
      const rel = relative(KIT_TESTS_ROOT, tFile).replace(/\\/g, '/');
      const lines = readFileSync(tFile, 'utf8').split('\n');
      for (let i = 0; i < lines.length; i += 1) {
        if ((lines[i] ?? '').includes('\u2014')) {
          emDashes.push(`tests/${rel}:${i + 1}`);
        }
      }
    }

    expect(barrels).toEqual([]);
    expect(consoles).toEqual([]);
    expect(emDashes).toEqual([]);
    expect(orderViolations).toEqual([]);
  });

  test('no bare .on_click( calls outside adapter/click-gesture.ts and documented stop-propagation surfaces', () => {
    const allowlist: Readonly<
      Record<string, { readonly maxCount: number; readonly reason: string }>
    > = {
      'adapter/click-gesture.ts': {
        maxCount: 1,
        reason: 'Shared click-gesture helper owns the sole interactive .on_click binding.',
      },
      'components/dialog/dialog.ts': {
        maxCount: 1,
        reason: 'Dialog panel only stops click propagation to the dismissive backdrop.',
      },
    };
    const offenders: string[] = [];
    const seen = new Set<string>();

    for (const file of kitFiles) {
      const rel = relative(KIT_ROOT, file).replace(/\\/g, '/');
      const lines = readFileSync(file, 'utf8').split('\n');
      let count = 0;
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i] ?? '';
        if (/^\s*\/\//.test(line)) continue;
        if (!/\.on_click\s*\(/.test(line)) continue;
        count += 1;
        seen.add(rel);
        const allowed = allowlist[rel];
        if (allowed === undefined || count > allowed.maxCount) {
          offenders.push(`${rel}:${i + 1}`);
        }
      }
    }

    const stale = Object.entries(allowlist)
      .filter(([rel, entry]) => entry.reason.trim().length === 0 || !seen.has(rel))
      .map(([rel]) => rel);

    expect(offenders).toEqual([]);
    expect(stale).toEqual([]);
  });
});
