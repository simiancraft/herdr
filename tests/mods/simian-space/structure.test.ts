import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { PRIMITIVE_GALLERY_BY_FILE } from './gallery/catalogue.ts';
import { findUncataloguedPrimitives } from './gallery/enforce.ts';

const REPO_ROOT = join(import.meta.dir, '../../..');
const MOD_ROOT = join(REPO_ROOT, 'src/mods/simian-space');
const PROSE_SCAN_EXTS = new Set(['.ts', '.tsx', '.js', '.mjs', '.md', '.json']);
const UI_EXTERNAL_ALLOWED = new Set(['gpui-kit', 'gpui-base']);
const CLICK_GESTURE_HELPER_REL = '../../lib/simian-herdr-ui/adapter/click-gesture.ts';
const PATH_TRACE_REL = '../../lib/simian-herdr-ui/adapter/path-trace.ts';
const BARE_ON_CLICK_ALLOWLIST: Readonly<
  Record<string, { readonly maxCount: number; readonly reason: string }>
> = {
  'ui/accordion.ts': {
    maxCount: 1,
    reason: 'Action-zone wrapper only stops click propagation to the accordion header.',
  },
  'ui/alert.ts': {
    maxCount: 1,
    reason: 'Actions wrapper only stops click propagation to the clickable alert surface.',
  },
  'ui/card.ts': {
    maxCount: 1,
    reason: 'Action-zone wrapper only stops click propagation to the clickable card surface.',
  },
  'ui/list-item.ts': {
    maxCount: 2,
    reason: 'Isolated trailing and action wrappers only stop click propagation to the row.',
  },
  'views/shell/layout.ts': {
    maxCount: 1,
    reason:
      'Narrow inspector overlay container only stops click propagation to the canvas behind it.',
  },
};

function listTextFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...listTextFiles(full));
    } else {
      const dot = entry.lastIndexOf('.');
      const ext = dot >= 0 ? entry.slice(dot) : '';
      if (PROSE_SCAN_EXTS.has(ext)) {
        results.push(full);
      }
    }
  }
  return results.sort();
}

function listTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...listTsFiles(full));
    } else if (entry.endsWith('.ts')) {
      results.push(full);
    }
  }
  return results.sort();
}

function importSpecifiers(source: string): string[] {
  const specs: string[] = [];
  const staticRegex = /(?:import|export)\s+(?:type\s+)?[\s\S]*?\s+from\s+['"]([^'"]+)['"]/g;
  for (const match of source.matchAll(staticRegex)) {
    const spec = match[1];
    if (spec !== undefined) specs.push(spec);
  }
  const sideEffectRegex = /\bimport\s+['"]([^'"]+)['"]/g;
  for (const match of source.matchAll(sideEffectRegex)) {
    const spec = match[1];
    if (spec !== undefined) specs.push(spec);
  }
  const dynamicRegex =
    /\bimport\s*\((?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*\n)*['"`]([^'"`${}]+)['"`](?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*\n)*(?:,|\))/g;
  for (const match of source.matchAll(dynamicRegex)) {
    const spec = match[1];
    if (spec !== undefined) specs.push(spec);
  }
  return specs;
}

describe('Simian Space architecture boundaries', () => {
  const files = listTsFiles(MOD_ROOT);

  test('line_height takes an explicit string length because GPUI interprets numbers as multipliers', () => {
    const invalid = /\.line_height\s*\((?!\s*['"`])/;
    expect(invalid.test('el.line_height(16)')).toBe(true);
    expect(invalid.test('el.line_height(\n  lineHeight)')).toBe(true);
    expect(invalid.test('el.line_height(`16px`)')).toBe(false);
    expect(
      files
        .filter((file) => invalid.test(readFileSync(file, 'utf8')))
        .map((file) => relative(MOD_ROOT, file)),
    ).toEqual([]);
  });

  test('only io/ and ui/tokens.ts import herdr', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      const specs = importSpecifiers(readFileSync(file, 'utf8'));
      if (!specs.includes('herdr')) continue;
      const allowed = rel.startsWith('io/') || rel === 'ui/tokens.ts';
      if (!allowed) offenders.push(rel);
    }
    expect(offenders).toEqual([]);
  });

  test('model/ imports neither herdr nor gpui modules, and imports no relative path outside model/', () => {
    const forbidden = new Set(['herdr', 'gpui', 'gpui-kit', 'gpui-base', 'gpui-fps', 'gpui-shell']);
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      if (!rel.startsWith('model/')) continue;
      const specs = importSpecifiers(readFileSync(file, 'utf8'));
      for (const spec of specs) {
        if (forbidden.has(spec)) {
          offenders.push(`${rel} -> ${spec}`);
        } else if (spec.startsWith('.')) {
          const resolvedRel = relative(MOD_ROOT, resolve(dirname(file), spec));
          if (!resolvedRel.startsWith('model/')) {
            offenders.push(`${rel} -> ${resolvedRel}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('ui/ primitives import only gpui-kit, gpui-base, herdr (ui/tokens.ts only), click-gesture helper, and files inside ui/', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      if (!rel.startsWith('ui/')) continue;
      const specs = importSpecifiers(readFileSync(file, 'utf8'));
      for (const spec of specs) {
        if (spec.startsWith('.')) {
          const resolvedRel = relative(MOD_ROOT, resolve(dirname(file), spec)).replace(/\\/g, '/');
          if (!resolvedRel.startsWith('ui/') && resolvedRel !== CLICK_GESTURE_HELPER_REL) {
            offenders.push(`${rel} -> ${resolvedRel}`);
          }
        } else if (spec === 'herdr') {
          if (rel !== 'ui/tokens.ts') offenders.push(`${rel} -> ${spec}`);
        } else if (!UI_EXTERNAL_ALLOWED.has(spec)) {
          offenders.push(`${rel} -> ${spec}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('marks/ import only gpui-kit, gpui-base, click-gesture helper, and files inside marks/, model/, or ui/', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      if (!rel.startsWith('marks/')) continue;
      const specs = importSpecifiers(readFileSync(file, 'utf8'));
      for (const spec of specs) {
        if (spec.startsWith('.')) {
          const resolvedRel = relative(MOD_ROOT, resolve(dirname(file), spec)).replace(/\\/g, '/');
          const allowed =
            resolvedRel.startsWith('marks/') ||
            resolvedRel.startsWith('model/') ||
            resolvedRel.startsWith('ui/') ||
            resolvedRel === CLICK_GESTURE_HELPER_REL;
          if (!allowed) offenders.push(`${rel} -> ${resolvedRel}`);
        } else if (!UI_EXTERNAL_ALLOWED.has(spec)) {
          offenders.push(`${rel} -> ${spec}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('bodies/ import only gpui-kit, gpui-base, click-gesture helper, path trace, and files inside bodies/, ui/, or model/', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      if (!rel.startsWith('bodies/')) continue;
      const specs = importSpecifiers(readFileSync(file, 'utf8'));
      for (const spec of specs) {
        if (spec.startsWith('.')) {
          const resolvedRel = relative(MOD_ROOT, resolve(dirname(file), spec)).replace(/\\/g, '/');
          const allowed =
            resolvedRel.startsWith('bodies/') ||
            resolvedRel.startsWith('ui/') ||
            resolvedRel.startsWith('model/') ||
            resolvedRel === CLICK_GESTURE_HELPER_REL ||
            resolvedRel === PATH_TRACE_REL;
          if (!allowed) offenders.push(`${rel} -> ${resolvedRel}`);
        } else if (!UI_EXTERNAL_ALLOWED.has(spec)) {
          offenders.push(`${rel} -> ${spec}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('views/ import only gpui-kit, gpui-base, and files inside views/, bodies/, marks/, ui/, model/, or src/lib/simian-herdr-ui/', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      if (!rel.startsWith('views/')) continue;
      const specs = importSpecifiers(readFileSync(file, 'utf8'));
      for (const spec of specs) {
        if (spec.startsWith('.')) {
          const resolvedRel = relative(MOD_ROOT, resolve(dirname(file), spec)).replace(/\\/g, '/');
          const allowed =
            resolvedRel.startsWith('views/') ||
            resolvedRel.startsWith('bodies/') ||
            resolvedRel.startsWith('marks/') ||
            resolvedRel.startsWith('ui/') ||
            resolvedRel.startsWith('model/') ||
            resolvedRel.startsWith('../../lib/simian-herdr-ui/');
          if (!allowed) offenders.push(`${rel} -> ${resolvedRel}`);
        } else if (!UI_EXTERNAL_ALLOWED.has(spec)) {
          offenders.push(`${rel} -> ${spec}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('views/<screenA>/ never imports views/<screenB>/ (strict screen isolation)', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file).replace(/\\/g, '/');
      if (!rel.startsWith('views/')) continue;
      const screenA = rel.split('/')[1];
      const specs = importSpecifiers(readFileSync(file, 'utf8'));
      for (const spec of specs) {
        if (!spec.startsWith('.')) continue;
        const resolvedRel = relative(MOD_ROOT, resolve(dirname(file), spec)).replace(/\\/g, '/');
        if (!resolvedRel.startsWith('views/')) continue;
        const screenB = resolvedRel.split('/')[1];
        if (screenA !== screenB) {
          offenders.push(`${rel} -> ${resolvedRel}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('views/**/layout.ts files are pure zone arrangers with zero model/ imports', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file).replace(/\\/g, '/');
      if (!(rel.startsWith('views/') && rel.endsWith('/layout.ts'))) continue;
      const specs = importSpecifiers(readFileSync(file, 'utf8'));
      for (const spec of specs) {
        if (!spec.startsWith('.')) continue;
        const resolvedRel = relative(MOD_ROOT, resolve(dirname(file), spec)).replace(/\\/g, '/');
        if (resolvedRel.startsWith('model/')) {
          offenders.push(`${rel} -> ${resolvedRel}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('runtime/ imports only gpui-kit, gpui-base, gpui-fps, and files inside runtime/, io/, model/, views/, ui/, or src/lib/simian-herdr-ui/', () => {
    const RUNTIME_EXTERNAL_ALLOWED = new Set(['gpui-kit', 'gpui-base', 'gpui-fps']);
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      if (!rel.startsWith('runtime/')) continue;
      const specs = importSpecifiers(readFileSync(file, 'utf8'));
      for (const spec of specs) {
        if (spec.startsWith('.')) {
          const resolvedRel = relative(MOD_ROOT, resolve(dirname(file), spec)).replace(/\\/g, '/');
          const allowed =
            resolvedRel.startsWith('runtime/') ||
            resolvedRel.startsWith('io/') ||
            resolvedRel.startsWith('model/') ||
            resolvedRel.startsWith('views/') ||
            resolvedRel.startsWith('ui/') ||
            resolvedRel.startsWith('../../lib/simian-herdr-ui/');
          if (!allowed) offenders.push(`${rel} -> ${resolvedRel}`);
        } else if (!RUNTIME_EXTERNAL_ALLOWED.has(spec)) {
          offenders.push(`${rel} -> ${spec}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('every file in ui/ (except ui/tokens.ts), bodies/, and marks/ exports strictly one runtime primitive with named exports only', () => {
    const stripComments = (src: string): string =>
      src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

    const analyzeExports = (
      src: string,
    ): { runtimeExports: string[]; hasDefault: boolean; hasStar: boolean } => {
      const clean = stripComments(src);
      const hasDefault = /\bexport\s+default\b/.test(clean);
      const hasStar = /\bexport\s+\*\s+from\b/.test(clean);
      const runtimeExports: string[] = [];

      const declRegex =
        /(?:^|\n)\s*export\s+(?:async\s+)?(?:function|class|const|let|var|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g;
      for (const match of clean.matchAll(declRegex)) {
        const name = match[1];
        if (name !== undefined) runtimeExports.push(name);
      }

      const listRegex = /(?:^|\n)\s*export\s+(?!type\b)\{([^}]+)\}/g;
      for (const match of clean.matchAll(listRegex)) {
        const items = (match[1] ?? '').split(',');
        for (const rawItem of items) {
          const trimmed = rawItem.trim();
          if (trimmed.length === 0 || /^type\s+/.test(trimmed)) continue;
          const parts = trimmed.split(/\s+as\s+/);
          const exported = (parts[1] ?? parts[0] ?? '').trim();
          if (exported.length > 0) runtimeExports.push(exported);
        }
      }

      return { runtimeExports, hasDefault, hasStar };
    };

    expect(
      analyzeExports(`
        export interface FooProps { x: number; }
        export type FooKind = 'a' | 'b';
        export function foo(p: FooProps) { return p.x; }
      `),
    ).toEqual({ runtimeExports: ['foo'], hasDefault: false, hasStar: false });

    expect(
      analyzeExports(`
        export function one() {}
        export const two = 2;
      `),
    ).toEqual({ runtimeExports: ['one', 'two'], hasDefault: false, hasStar: false });

    expect(
      analyzeExports(`
        export default function bad() {}
      `).hasDefault,
    ).toBe(true);

    expect(
      analyzeExports(`
        export * from './other.ts';
      `).hasStar,
    ).toBe(true);

    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      const isPrimitive =
        (rel.startsWith('ui/') && rel !== 'ui/tokens.ts') ||
        rel.startsWith('bodies/') ||
        rel.startsWith('marks/');
      if (!isPrimitive) continue;
      const info = analyzeExports(readFileSync(file, 'utf8'));
      if (info.hasDefault) offenders.push(`${rel}: default export`);
      if (info.hasStar) offenders.push(`${rel}: star re-export`);
      if (info.runtimeExports.length !== 1) {
        offenders.push(
          `${rel}: expected 1 runtime export, found [${info.runtimeExports.join(', ')}]`,
        );
      }
    }
    expect(offenders).toEqual([]);
  });

  test('importSpecifiers catches static, side-effect, and dynamic import() forms including comments, multiline trailing commas, and options args', () => {
    expect(
      importSpecifiers(`
        import { foo } from '../io/props.ts';
        import '../io/cache.ts';
        const lazy1 = () => import('../io/github.ts');
        const lazy2 = () => import(/* note */ '../io/props.ts');
        const lazy3 = () => import(
          '../io/herdr.ts',
        );
        const lazy4 = () => import('../io/commands.ts', { with: { type: 'x' } });
        const lazy5 = () => import(
          // line comment
          '../io/async-host.ts'
        );
      `),
    ).toEqual([
      '../io/props.ts',
      '../io/cache.ts',
      '../io/github.ts',
      '../io/props.ts',
      '../io/herdr.ts',
      '../io/commands.ts',
      '../io/async-host.ts',
    ]);
  });

  test('no inline hex color literals outside ui/tokens.ts', () => {
    const hexLiteral = /['"]#[0-9a-fA-F]{3,8}['"]/g;
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      if (rel === 'ui/tokens.ts' || rel.startsWith('model/') || rel.startsWith('io/')) continue;
      const lines = readFileSync(file, 'utf8').split('\n');
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i] ?? '';
        if (hexLiteral.test(line)) {
          offenders.push(`${rel}:${i + 1}`);
        }
        hexLiteral.lastIndex = 0;
      }
    }
    expect(offenders).toEqual([]);
  });

  test('no barrel index.ts in ui/, bodies/, marks/, model/, io/, runtime/, or views/*/parts/ and no console calls in src/mods/simian-space/', () => {
    const barrelOffenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      if (!rel.endsWith('/index.ts') && rel !== 'index.ts') continue;
      const isViewChassis = /^views\/(?:[^/]+|universe\/dock)\/index\.ts$/.test(rel);
      if (!isViewChassis) {
        barrelOffenders.push(rel);
      }
    }
    expect(barrelOffenders).toEqual([]);

    const consoleOffenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      const src = readFileSync(file, 'utf8');
      if (/\bconsole\.(log|warn|error|info|debug)\s*\(/.test(src)) {
        consoleOffenders.push(rel);
      }
    }
    expect(consoleOffenders).toEqual([]);
  });

  test('no file under ui/, bodies/, marks/, or views/ reads snapshot.mode or a demo flag', () => {
    const modeCheck = /\b(?:snapshot\.mode\b|isDemo\b|demoMode\b)/;
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      if (
        !(
          rel.startsWith('ui/') ||
          rel.startsWith('bodies/') ||
          rel.startsWith('marks/') ||
          rel.startsWith('views/')
        )
      ) {
        continue;
      }
      const lines = readFileSync(file, 'utf8').split('\n');
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i] ?? '';
        if (modeCheck.test(line)) {
          offenders.push(`${rel}:${i + 1}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('no file under src/mods/simian-space/ shortens a path in script (no formatPathEnd or pathCharBudget)', () => {
    const scriptPathShortener = /\b(?:formatPathEnd|pathCharBudget)\s*\(/;
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      const lines = readFileSync(file, 'utf8').split('\n');
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i] ?? '';
        if (scriptPathShortener.test(line)) {
          offenders.push(`${rel}:${i + 1}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('machine and system id literals live only in model/live/draft.ts', () => {
    const idLiteral =
      /['"`](?:local:|machine:local|machine:(?!\$\{selection\.machineId\})|sys:|unassigned:)/;
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      if (rel === 'model/live/draft.ts') continue;
      const lines = readFileSync(file, 'utf8').split('\n');
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i] ?? '';
        if (idLiteral.test(line)) {
          offenders.push(`${rel}:${i + 1}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('no em dashes (U+2014) in any text file under src/, tests/, or docs/', () => {
    const offenders: string[] = [];
    for (const root of ['src', 'tests', 'docs']) {
      for (const file of listTextFiles(join(REPO_ROOT, root))) {
        const lines = readFileSync(file, 'utf8').split('\n');
        for (let i = 0; i < lines.length; i += 1) {
          if ((lines[i] ?? '').includes('\u2014')) {
            offenders.push(`${relative(REPO_ROOT, file)}:${i + 1}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('one word for unavailable machines across src/mods/simian-space/ and tests/mods/simian-space/', () => {
    const legacyWord = new RegExp(['off', 'line'].join(''), 'i');
    const offenders: string[] = [];
    for (const root of ['src/mods/simian-space', 'tests/mods/simian-space']) {
      for (const file of listTextFiles(join(REPO_ROOT, root))) {
        const lines = readFileSync(file, 'utf8').split('\n');
        for (let i = 0; i < lines.length; i += 1) {
          if (legacyWord.test(lines[i] ?? '')) {
            offenders.push(`${relative(REPO_ROOT, file)}:${i + 1}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('model/live/ does not import model/format/', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      if (!rel.startsWith('model/live/')) continue;
      const specs = importSpecifiers(readFileSync(file, 'utf8'));
      for (const spec of specs) {
        if (!spec.startsWith('.')) continue;
        const resolvedRel = relative(MOD_ROOT, resolve(dirname(file), spec));
        if (resolvedRel.startsWith('model/format/')) {
          offenders.push(`${rel} -> ${resolvedRel}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('ui/, bodies/, marks/, and views/ compute neither family nor helper subtrees, and factory helpers reuse childIssueIdSet', () => {
    const uiOffenders: string[] = [];
    const setRebuildOffenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      const src = readFileSync(file, 'utf8');
      if (
        rel.startsWith('ui/') ||
        rel.startsWith('bodies/') ||
        rel.startsWith('marks/') ||
        rel.startsWith('views/')
      ) {
        if (/\bcomputeFamily\b|\bbuildHelperSummaries\b/.test(src)) {
          uiOffenders.push(rel);
        }
      }
      if (
        rel.startsWith('model/factory/') &&
        /new Set(?:<[^>]+>)?\(\s*family\.childIssueIds/.test(src)
      ) {
        setRebuildOffenders.push(rel);
      }
    }
    expect(uiOffenders).toEqual([]);
    expect(setRebuildOffenders).toEqual([]);
  });

  test('no Record<string, ...> constant in model/ is indexed by a variable', () => {
    const findStringRecordLookupOffenders = (src: string): string[] => {
      const hits: string[] = [];
      const constRegex =
        /\bconst\s+([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(?:Readonly\s*<\s*)?Record\s*<\s*string\s*,[^=]+?=\s*\{/g;
      for (const match of src.matchAll(constRegex)) {
        const name = match[1];
        if (name === undefined) continue;
        const header = match[0];
        if (/\[\s*\]\s*=/.test(header)) continue;
        const idxRegex = new RegExp(`\\b${name}\\s*\\[([^\\]]+)\\]`, 'g');
        for (const idxMatch of src.matchAll(idxRegex)) {
          const expr = (idxMatch[1] ?? '').trim();
          if (expr.startsWith("'") || expr.startsWith('"') || /^\d+$/.test(expr)) continue;
          hits.push(`${name}[${expr}]`);
        }
        const lineStart = src.lastIndexOf('\n', match.index ?? 0) + 1;
        const indent = src.slice(lineStart, match.index ?? 0);
        if (/^(?:export\s+)?$/.test(indent)) {
          hits.push(`const ${name}: Record<string, ...>`);
        }
      }
      return hits;
    };

    expect(
      findStringRecordLookupOffenders(`
        const TABLE: Readonly<Record<string, string>> = { a: 'b' };
        export function lookup(k: string) { return TABLE[k]; }
      `),
    ).toContain('TABLE[k]');
    expect(
      findStringRecordLookupOffenders(`
        const TABLE: ReadonlyMap<string, string> = new Map([['a', 'b']]);
        export function lookup(k: string) { return TABLE.get(k); }
      `),
    ).toEqual([]);
    expect(
      findStringRecordLookupOffenders(`
        const CLOSED: Record<AgentStatus, number> = { working: 1 } as Record<AgentStatus, number>;
        export function rank(s: AgentStatus) { return CLOSED[s]; }
      `),
    ).toEqual([]);

    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      if (!rel.startsWith('model/')) continue;
      const src = readFileSync(file, 'utf8');
      for (const hit of findStringRecordLookupOffenders(src)) {
        offenders.push(`${rel}: ${hit}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test('main.ts holds no key-name string literals', () => {
    const FORBIDDEN_KEY_NAMES = new Set([
      'tab',
      'shift-tab',
      'escape',
      'backspace',
      'enter',
      'space',
      ' ',
      'up',
      'arrowup',
      'down',
      'arrowdown',
      'left',
      'arrowleft',
      'right',
      'arrowright',
      'home',
      'end',
      'pageup',
      'pagedown',
      '1',
      '2',
      '3',
      '4',
      'm',
      '[',
      ']',
    ]);

    const findKeyNameLiterals = (source: string): string[] => {
      const hits: string[] = [];
      const lines = source.split('\n');
      const stringLiteral = /'([^'\\]*)'|"([^"\\]*)"/g;
      for (let i = 0; i < lines.length; i += 1) {
        const line = (lines[i] ?? '').replace(
          /\.on_mouse_down\(\s*['"]left['"]\s*,/g,
          '.on_mouse_down(<btn>,',
        );
        for (const match of line.matchAll(stringLiteral)) {
          const val = match[1] ?? match[2] ?? '';
          if (FORBIDDEN_KEY_NAMES.has(val.toLowerCase())) {
            hits.push(`line ${i + 1}: ${JSON.stringify(val)}`);
          }
        }
      }
      return hits;
    };

    expect(
      findKeyNameLiterals(`
        if (event.key === 'escape') return;
        if (event.key === 'left' || event.key === 'arrowup') return;
        if (event.key === '1' || event.key === ' ') return;
        cx.bind_keys([{ keystroke: 'shift-tab', action: 'x', context: 'c' }]);
        el.on_mouse_down('left', handler);
      `),
    ).toEqual([
      'line 2: "escape"',
      'line 3: "left"',
      'line 3: "arrowup"',
      'line 4: "1"',
      'line 4: " "',
      'line 5: "shift-tab"',
    ]);

    const mainSource = readFileSync(join(MOD_ROOT, 'main.ts'), 'utf8');
    expect(findKeyNameLiterals(mainSource)).toEqual([]);
  });

  test('every Tier 1 (ui/) and Tier 2 (bodies/, marks/) primitive file has a gallery entry and exports one primitive', () => {
    const audit = findUncataloguedPrimitives(MOD_ROOT, new Set(PRIMITIVE_GALLERY_BY_FILE.keys()));
    expect(audit.missingFromGallery).toEqual([]);
    expect(audit.staleInGallery).toEqual([]);
    expect(audit.multiFunctionPrimitives).toEqual([]);
  });

  test('every Tier 1 (ui/, except ui/tokens.ts) and Tier 2 (bodies/, marks/) primitive is used in production src/mods/simian-space/', () => {
    const productionTargets = new Set<string>();
    for (const file of files) {
      const rel = relative(MOD_ROOT, file).replace(/\\/g, '/');
      if (
        (rel.startsWith('ui/') && rel !== 'ui/tokens.ts') ||
        rel.startsWith('bodies/') ||
        rel.startsWith('marks/')
      ) {
        productionTargets.add(rel);
      }
    }

    const importedInSrc = new Set<string>();
    for (const file of files) {
      const callerRel = relative(MOD_ROOT, file).replace(/\\/g, '/');
      const specs = importSpecifiers(readFileSync(file, 'utf8'));
      for (const spec of specs) {
        if (!spec.startsWith('.')) continue;
        const targetRel = relative(MOD_ROOT, resolve(dirname(file), spec)).replace(/\\/g, '/');
        if (targetRel !== callerRel && productionTargets.has(targetRel)) {
          importedInSrc.add(targetRel);
        }
      }
    }

    const unused = [...productionTargets].filter((rel) => !importedInSrc.has(rel)).sort();
    expect(unused).toEqual([]);
  });

  test('views/ use named tokens only, with zero bare font-size, gap, padding, margin, border, radius, or opacity literals', () => {
    const bareStyleCall =
      /\.(?:text_size|gap|px|py|p|pt|pb|pl|pr|mt|border|border_t|border_b|border_l|border_r|rounded|opacity)\(\s*-?\d/;
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      if (!rel.startsWith('views/')) continue;
      const lines = readFileSync(file, 'utf8').split('\n');
      for (let i = 0; i < lines.length; i += 1) {
        if (bareStyleCall.test(lines[i] ?? '')) {
          offenders.push(`${rel}:${i + 1}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('ui/ primitives outside ui/tokens.ts contain zero domain board/agent tone literals', () => {
    const domainToneLiteral =
      /['"](?:decision|discrepancy|family|flag|refactor|inspection|paused|working|blocked)['"]/;
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      if (!rel.startsWith('ui/') || rel === 'ui/tokens.ts') continue;
      const lines = readFileSync(file, 'utf8').split('\n');
      for (let i = 0; i < lines.length; i += 1) {
        if (domainToneLiteral.test(lines[i] ?? '')) {
          offenders.push(`${rel}:${i + 1}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('no process-language order, review, round, or local-terminal labels in src/, tests/, docs/, or scripts/', () => {
    const processLabel =
      /\b(?:Order\s+[A-Z][0-9A-Za-z-]*|W-B[0-4]|Review\s+(?:[1-9]|10)\b|H1[0-5]\b|K1[bc]?\b|finding\s+A[0-9]|window-check\s+defects?|t6qd)\b/;
    const offenders: string[] = [];
    const selfPath = 'tests/mods/simian-space/structure.test.ts';
    for (const root of ['src', 'tests', 'docs', 'scripts']) {
      for (const file of listTextFiles(join(REPO_ROOT, root))) {
        const rel = relative(REPO_ROOT, file).replace(/\\/g, '/');
        if (rel === selfPath) continue;
        const lines = readFileSync(file, 'utf8').split('\n');
        for (let i = 0; i < lines.length; i += 1) {
          if (processLabel.test(lines[i] ?? '')) {
            offenders.push(`${rel}:${i + 1}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('every file in src/mods/simian-space/ declares exported functions and classes before module-private functions (trunk-to-leaf)', () => {
    const findOutOfOrderPrivateFunctions = (source: string): string[] => {
      const lines = source.split('\n');
      let inBlockComment = false;
      let lastExportedFnOrClassLine = -1;
      let firstExportedConstLine = -1;
      const privateFunctions: { line: number; name: string }[] = [];

      for (let i = 0; i < lines.length; i += 1) {
        let line = lines[i] ?? '';
        if (inBlockComment) {
          const end = line.indexOf('*/');
          if (end === -1) continue;
          inBlockComment = false;
          line = line.slice(end + 2);
        }
        while (true) {
          const start = line.indexOf('/*');
          if (start === -1) break;
          const end = line.indexOf('*/', start + 2);
          if (end === -1) {
            line = line.slice(0, start);
            inBlockComment = true;
            break;
          }
          line = `${line.slice(0, start)}${line.slice(end + 2)}`;
        }
        if (/^\s*\/\//.test(line)) continue;

        const privMatch = /^(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/.exec(line);
        if (privMatch?.[1] !== undefined) {
          privateFunctions.push({ line: i + 1, name: privMatch[1] });
          continue;
        }
        if (/^export\s+(?:default\s+)?(?:async\s+)?(?:function|class)\b/.test(line)) {
          lastExportedFnOrClassLine = i + 1;
          continue;
        }
        if (firstExportedConstLine === -1 && /^export\s+(?:const|let|var|enum)\b/.test(line)) {
          firstExportedConstLine = i + 1;
        }
      }

      const boundaryLine =
        lastExportedFnOrClassLine !== -1 ? lastExportedFnOrClassLine : firstExportedConstLine;
      if (boundaryLine === -1) return [];
      return privateFunctions
        .filter((fn) => fn.line < boundaryLine)
        .map((fn) => `L${fn.line}: function ${fn.name}`);
    };

    expect(
      findOutOfOrderPrivateFunctions(
        ['function helper() {}', 'export function publicApi() { return helper(); }'].join('\n'),
      ),
    ).toEqual(['L1: function helper']);

    expect(
      findOutOfOrderPrivateFunctions(
        [
          'export function first() {}',
          'function middle() {}',
          'export async function second() { return middle(); }',
        ].join('\n'),
      ),
    ).toEqual(['L2: function middle']);

    expect(
      findOutOfOrderPrivateFunctions(
        ['function helper() {}', 'export default class Widget {}'].join('\n'),
      ),
    ).toEqual(['L1: function helper']);

    expect(
      findOutOfOrderPrivateFunctions(
        ['function helper() {}', 'export const VALUE = helper();'].join('\n'),
      ),
    ).toEqual(['L1: function helper']);

    expect(
      findOutOfOrderPrivateFunctions(
        [
          'export const VALUE = 1;',
          'export function first() { return helper(); }',
          'export class Widget {}',
          'function helper() { return VALUE; }',
        ].join('\n'),
      ),
    ).toEqual([]);

    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file).replace(/\\/g, '/');
      for (const hit of findOutOfOrderPrivateFunctions(readFileSync(file, 'utf8'))) {
        offenders.push(`${rel}:${hit}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test('map and planet rings use the stable circle and arc helpers', () => {
    const direct = listTsFiles(MOD_ROOT)
      .filter((file) => /\.arc_to\s*\(/.test(readFileSync(file, 'utf8')))
      .map((file) => relative(MOD_ROOT, file));
    expect(direct).toEqual([]);
  });

  test('only the path trace starts a path of Herdr, which holds itself until a clean-up', () => {
    const offenders = listTsFiles(join(REPO_ROOT, 'src'))
      .filter((file) => file !== resolve(MOD_ROOT, PATH_TRACE_REL))
      .filter((file) =>
        /import\s+(?!type\b)[^;]*?\bPathBuilder\b[^;]*?from|PathBuilder\.(?:fill|stroke)\(/.test(
          readFileSync(file, 'utf8'),
        ),
      )
      .map((file) => relative(REPO_ROOT, file));
    expect(offenders).toEqual([]);
  });

  test('no class is made inside a function, where it would hold itself until a clean-up', () => {
    const offenders = listTsFiles(join(REPO_ROOT, 'src'))
      .filter((file) =>
        /^(?!\s*(?:\/\/|\*)).*(?:[=(:,]|=>|\breturn)\s*class\b(?:\s*\{|\s+[A-Z]|\s+extends\b)|^\s+class\s+[A-Z]/m.test(
          readFileSync(file, 'utf8'),
        ),
      )
      .map((file) => relative(REPO_ROOT, file));
    expect(offenders).toEqual([]);
  });

  test('no field but that of the whole window keeps a context, which would redraw one part alone', () => {
    const keepsContext =
      /(?:^|[\s#])[\w#]+\??: (?:(?:null|undefined) \| )?(?:Async)?Context(?: \| (?:null|undefined))*(?:;| =)|this\.\w+ (?:\?\?)?= (?:cx|\w+Cx);/;
    const offending = listTsFiles(MOD_ROOT)
      .filter((file) => keepsContext.test(readFileSync(file, 'utf8')))
      .map((file) => relative(MOD_ROOT, file));
    expect(offending).toEqual(['runtime/whole-window.ts']);
  });

  test('no bare .on_click( calls outside documented stop-propagation surfaces', () => {
    const offenders: string[] = [];
    const seenCounts = new Map<string, number>();

    for (const file of files) {
      const rel = relative(MOD_ROOT, file).replace(/\\/g, '/');
      const lines = readFileSync(file, 'utf8').split('\n');
      let fileCount = 0;
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i] ?? '';
        if (/^\s*\/\//.test(line)) continue;
        if (!/\.on_click\s*\(/.test(line)) continue;
        fileCount += 1;
        const allowed = BARE_ON_CLICK_ALLOWLIST[rel];
        if (allowed === undefined || fileCount > allowed.maxCount) {
          offenders.push(`${rel}:${i + 1}`);
        }
      }
      if (fileCount > 0) seenCounts.set(rel, fileCount);
    }

    const staleAllowlist = Object.entries(BARE_ON_CLICK_ALLOWLIST)
      .filter(([rel, entry]) => entry.reason.trim().length === 0 || !seenCounts.has(rel))
      .map(([rel]) => rel);

    expect(offenders).toEqual([]);
    expect(staleAllowlist).toEqual([]);
  });
});
