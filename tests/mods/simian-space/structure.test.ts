import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const REPO_ROOT = join(import.meta.dir, '../../..');
const MOD_ROOT = join(REPO_ROOT, 'src/mods/simian-space');
const PROSE_SCAN_EXTS = new Set(['.ts', '.tsx', '.js', '.mjs', '.md', '.json']);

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

  test('only io/ and ui/theme.ts import herdr', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      const specs = importSpecifiers(readFileSync(file, 'utf8'));
      if (!specs.includes('herdr')) continue;
      const allowed = rel.startsWith('io/') || rel === 'ui/theme.ts';
      if (!allowed) offenders.push(rel);
    }
    expect(offenders).toEqual([]);
  });

  test('model/ imports neither herdr nor gpui modules', () => {
    const forbidden = new Set(['herdr', 'gpui', 'gpui-kit', 'gpui-base', 'gpui-fps', 'gpui-shell']);
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      if (!rel.startsWith('model/')) continue;
      const specs = importSpecifiers(readFileSync(file, 'utf8'));
      for (const spec of specs) {
        if (forbidden.has(spec)) {
          offenders.push(`${rel} -> ${spec}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('ui/ does not import io/, and model/ imports neither io/ nor ui/ nor main.ts', () => {
    const uiOffenders: string[] = [];
    const modelOffenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      const specs = importSpecifiers(readFileSync(file, 'utf8'));
      for (const spec of specs) {
        if (!spec.startsWith('.')) continue;
        const resolvedRel = relative(MOD_ROOT, resolve(dirname(file), spec));
        if (rel.startsWith('ui/') && resolvedRel.startsWith('io/')) {
          uiOffenders.push(`${rel} -> ${resolvedRel}`);
        }
        if (
          rel.startsWith('model/') &&
          (resolvedRel.startsWith('io/') ||
            resolvedRel.startsWith('ui/') ||
            resolvedRel === 'main.ts')
        ) {
          modelOffenders.push(`${rel} -> ${resolvedRel}`);
        }
      }
    }
    expect(uiOffenders).toEqual([]);
    expect(modelOffenders).toEqual([]);
  });

  test('importSpecifiers catches static, side-effect, and dynamic import() forms including comments, multiline trailing commas, and options args (Review 8 gap 13 & Review 9 forms 1-3)', () => {
    // Forms 1-3 (inline/line comments, multiline + trailing comma, second options argument) are
    // plain static specifiers caught here. Forms 4-5 (computed string concatenation like
    // `import('../io/' + 'props.ts')` and variable specifiers like `import(p)`) are beyond a
    // static text scan.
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
          '../io/factory-loader.ts'
        );
      `),
    ).toEqual([
      '../io/props.ts',
      '../io/cache.ts',
      '../io/github.ts',
      '../io/props.ts',
      '../io/herdr.ts',
      '../io/commands.ts',
      '../io/factory-loader.ts',
    ]);
  });

  test('no inline hex color literals outside ui/theme.ts', () => {
    const hexLiteral = /['"]#[0-9a-fA-F]{3,8}['"]/g;
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      if (rel === 'ui/theme.ts' || rel.startsWith('model/') || rel.startsWith('io/')) continue;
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

  test('no barrel index.ts in ui/parts/, ui/shell/, model/factory/, model/focus/, model/format/, model/live/, model/nav/, or model/select/ and no console calls in src/mods/simian-space/', () => {
    const rels = files.map((f) => relative(MOD_ROOT, f));
    expect(rels).not.toContain('ui/parts/index.ts');
    expect(rels).not.toContain('ui/shell/index.ts');
    expect(rels).not.toContain('model/factory/index.ts');
    expect(rels).not.toContain('model/focus/index.ts');
    expect(rels).not.toContain('model/format/index.ts');
    expect(rels).not.toContain('model/live/index.ts');
    expect(rels).not.toContain('model/nav/index.ts');
    expect(rels).not.toContain('model/select/index.ts');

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

  test('no file under ui/ reads snapshot.mode or a demo flag (Amendment 2 Rule 3)', () => {
    const modeCheck = /\b(?:snapshot\.mode\b|isDemo\b|demoMode\b)/;
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      if (!rel.startsWith('ui/')) continue;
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

  test('no file under src/mods/simian-space/ shortens a path in script (no formatPathEnd or pathCharBudget; P10)', () => {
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

  test('machine and system id literals live only in model/live/draft.ts (E1)', () => {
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

  test('one word for unavailable machines across src/mods/simian-space/ and tests/mods/simian-space/ (G1)', () => {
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

  test('model/live/ does not import model/format/ (G2)', () => {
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

  test('views compute neither family nor helper subtrees, and factory helpers reuse childIssueIdSet (H3)', () => {
    const uiOffenders: string[] = [];
    const setRebuildOffenders: string[] = [];
    for (const file of files) {
      const rel = relative(MOD_ROOT, file);
      const src = readFileSync(file, 'utf8');
      if (rel.startsWith('ui/')) {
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

  test('no Record<string, ...> constant in model/ is indexed by a variable (A1)', () => {
    // Finds any const typed as Record<string, ...> (or Readonly<Record<string, ...>>, excluding
    // arrays of records) that is either declared at module scope or indexed by a non-literal key.
    const findStringRecordLookupOffenders = (src: string): string[] => {
      const hits: string[] = [];
      const constRegex =
        /\bconst\s+([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(?:Readonly\s*<\s*)?Record\s*<\s*string\s*,[^=]+?=\s*\{/g;
      for (const match of src.matchAll(constRegex)) {
        const name = match[1];
        if (name === undefined) continue;
        // Skip Record<string, ...>[] array annotations (matched before '=')
        const header = match[0];
        if (/\[\s*\]\s*=/.test(header)) continue;
        const idxRegex = new RegExp(`\\b${name}\\s*\\[([^\\]]+)\\]`, 'g');
        for (const idxMatch of src.matchAll(idxRegex)) {
          const expr = (idxMatch[1] ?? '').trim();
          if (expr.startsWith("'") || expr.startsWith('"') || /^\d+$/.test(expr)) continue;
          hits.push(`${name}[${expr}]`);
        }
        // Module-level Record<string, ...> lookup constants are forbidden in model/ even before indexing
        const lineStart = src.lastIndexOf('\n', match.index ?? 0) + 1;
        const indent = src.slice(lineStart, match.index ?? 0);
        if (/^(?:export\s+)?$/.test(indent)) {
          hits.push(`const ${name}: Record<string, ...>`);
        }
      }
      return hits;
    };

    // Pin the detector itself: catches variable-indexed Record<string, ...>, allows Map & closed-union Record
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

  test('main.ts holds no key-name string literals (K1b)', () => {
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
        // Allow GPUI MouseButton `'left'` inside `.on_mouse_down('left', ...)` only.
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

    // Pin the detector itself: catches key literals while permitting `.on_mouse_down('left', ...)`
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
});
