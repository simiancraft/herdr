/**
 * Structure enforcement helpers for the Simian Space primitive gallery.
 *
 * Verifies two architectural invariants across Tier 1 (`ui/`) and Tier 2 (`bodies/`, `marks/`):
 * 1. Every primitive file on disk (excluding `ui/tokens.ts`) has a gallery entry, and no gallery
 *    entry points to a missing or non-primitive file.
 * 2. Every primitive file obeys the one-primitive-per-file revealing-module rule by exporting at
 *    most one runtime function declaration.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const PRIMITIVE_TIER_DIRS = ['ui', 'bodies', 'marks'] as const;
const EXCLUDED_PRIMITIVE_FILES = new Set(['ui/tokens.ts']);

export interface PrimitiveCatalogueAudit {
  readonly missingFromGallery: string[];
  readonly staleInGallery: string[];
  readonly multiFunctionPrimitives: string[];
}

function listPrimitiveTsFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...listPrimitiveTsFiles(full));
    } else if (entry.endsWith('.ts') && !entry.endsWith('.d.ts')) {
      results.push(full);
    }
  }
  return results.sort();
}

function stripCommentsAndStrings(source: string): string {
  return source.replace(
    /\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g,
    (match) => {
      if (match.startsWith('/*') || match.startsWith('//')) {
        return match.replace(/[^\n]/g, ' ');
      }
      const quote = match[0] ?? "'";
      return `${quote}${quote}`;
    },
  );
}

/**
 * Returns the distinct names of runtime `export function` declarations in a TypeScript source
 * string, ignoring comments, string literals, non-exported helpers, and duplicate overload
 * signatures for the same function name.
 */
export function findExportedFunctions(source: string): string[] {
  const stripped = stripCommentsAndStrings(source);
  const names = new Set<string>();
  const namedRegex =
    /(?:^|\n)[ \t]*export\s+(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*[<(]/g;
  for (const match of stripped.matchAll(namedRegex)) {
    const name = match[1];
    if (name !== undefined) names.add(name);
  }
  const anonymousDefaultRegex = /(?:^|\n)[ \t]*export\s+default\s+(?:async\s+)?function\s*[<(]/g;
  if (anonymousDefaultRegex.test(stripped)) {
    names.add('default');
  }
  return [...names];
}

/**
 * Audits Tier 1 (`ui/`, excluding `ui/tokens.ts`) and Tier 2 (`bodies/`, `marks/`) primitive files
 * under `modRoot` against `cataloguedFiles` and the one-primitive-per-file rule.
 */
export function findUncataloguedPrimitives(
  modRoot: string,
  cataloguedFiles: ReadonlySet<string>,
): PrimitiveCatalogueAudit {
  const discoveredFiles = new Set<string>();
  const multiFunctionPrimitives: string[] = [];

  for (const tierDir of PRIMITIVE_TIER_DIRS) {
    const absTierDir = join(modRoot, tierDir);
    for (const absFile of listPrimitiveTsFiles(absTierDir)) {
      const rel = relative(modRoot, absFile).replace(/\\/g, '/');
      if (EXCLUDED_PRIMITIVE_FILES.has(rel)) continue;
      discoveredFiles.add(rel);
      const source = readFileSync(absFile, 'utf8');
      if (findExportedFunctions(source).length > 1) {
        multiFunctionPrimitives.push(rel);
      }
    }
  }

  const missingFromGallery = [...discoveredFiles]
    .filter((file) => !cataloguedFiles.has(file))
    .sort();
  const staleInGallery = [...cataloguedFiles].filter((file) => !discoveredFiles.has(file)).sort();

  return {
    missingFromGallery,
    staleInGallery,
    multiFunctionPrimitives: multiFunctionPrimitives.sort(),
  };
}
