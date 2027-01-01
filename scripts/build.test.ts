import { afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { apply, build, compare } from './build.ts';

let root: string;

function put(rel: string, text: string): void {
  const path = join(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function mod(name: string, main: string): void {
  put(`src/mods/${name}/main.ts`, main);
  put(`src/mods/${name}/mod.json`, '{"place":"none"}');
}

const out = (name: string, file = 'main.js') => `mods/${name}/mods/${name}/${file}`;
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

async function run() {
  const built = await build(root);
  const drift = compare(root, built);
  apply(root, built, drift);
  return drift;
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'herdr-build-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

// The bundler is a process of its own. Past the limit Bun stops it, and every later test with it.
setDefaultTimeout(30_000);

describe('build', () => {
  test('compiles shared code into every mod that uses it, and only what it uses', async () => {
    put(
      'src/lib/label/index.ts',
      "import { div } from 'gpui-kit';\nexport const label = (s: string) => div().child('label:').child(s);\nexport const spare = 'unused';\n",
    );
    for (const name of ['alpha', 'beta']) {
      mod(
        name,
        `import { label } from '../../lib/label/index.ts';\nexport default label('${name}');\n`,
      );
    }
    await run();
    for (const name of ['alpha', 'beta']) {
      const js = read(out(name));
      expect(js).toContain('label:');
      expect(js).not.toContain('unused');
      // Every import left is a module Herdr provides, so the folder works on its own.
      expect([...js.matchAll(/from "([^"]+)"/g)].map((m) => m[1])).toEqual(['gpui-kit']);
    }
  });

  test('says where the source is, and keeps notices and accents as written', async () => {
    mod('alpha', "/*! Modified from Herdr. */\nexport default 'a · b';\n");
    await run();
    const js = read(out('alpha'));
    expect(js).toStartWith('// Built from TypeScript: edit src/mods/alpha/main.ts, not this file.');
    expect(js).toContain('/*! Modified from Herdr. */');
    expect(js).toContain('a · b');
  });

  test('copies assets, nested ones included, and leaves TypeScript behind', async () => {
    mod('alpha', "import { x } from './x.ts';\nexport default x;\n");
    put('src/mods/alpha/x.ts', 'export const x = 1;\n');
    put('src/mods/alpha/icons/dot.svg', '<svg/>');
    await run();
    expect(read(out('alpha', 'icons/dot.svg'))).toBe('<svg/>');
    expect(existsSync(join(root, out('alpha', 'mod.json')))).toBe(true);
    expect(existsSync(join(root, out('alpha', 'x.ts')))).toBe(false);
    expect(existsSync(join(root, out('alpha', 'x.js')))).toBe(false);
  });

  test('flattens assets/icons/ and assets/art/ into the built mod root and rejects collisions', async () => {
    mod('alpha', 'export default 1;\n');
    put('src/mods/alpha/assets/icons/pin.svg', '<svg id="pin"/>');
    put('src/mods/alpha/assets/art/sky.jpg', 'jpg-bytes');
    await run();
    expect(read(out('alpha', 'pin.svg'))).toBe('<svg id="pin"/>');
    expect(read(out('alpha', 'sky.jpg'))).toBe('jpg-bytes');
    expect(existsSync(join(root, out('alpha', 'assets/icons/pin.svg')))).toBe(false);
    expect(existsSync(join(root, out('alpha', 'assets/art/sky.jpg')))).toBe(false);

    put('src/mods/alpha/assets/art/pin.svg', '<svg id="dup"/>');
    await expect(build(root)).rejects.toThrow('collides with');
  });

  test('builds what a mod loads by import() into a file of its own, whole in itself', async () => {
    put('src/lib/shared.ts', "export const shared = 'in both';\n");
    mod(
      'alpha',
      "import { shared } from '../../lib/shared.ts';\nexport default [shared, () => import('./late.ts')];\n",
    );
    put(
      'src/mods/alpha/late.ts',
      "import { shared } from '../../lib/shared.ts';\nexport const late = [shared, 'only here'];\n",
    );
    await run();
    expect(read(out('alpha'))).toContain('import("./late.js")');
    expect(read(out('alpha'))).toContain('in both');
    expect(read(out('alpha'))).not.toContain('only here');
    expect(read(out('alpha', 'late.js'))).toContain('in both');
    expect(read(out('alpha', 'late.js'))).toContain('only here');
    expect(read(out('alpha', 'late.js'))).toStartWith(
      '// Built from TypeScript: edit src/mods/alpha/late.ts, not this file.',
    );
    expect(read(out('alpha', 'late.js'))).not.toMatch(/^import /m);

    mod('alpha', "export default () => import('../beta/late.ts');\n");
    put('src/mods/beta/late.ts', '');
    await expect(build(root)).rejects.toThrow('a part must be a file beside main.ts');
    mod('alpha', "export default () => import('./gone.ts');\n");
    await expect(build(root)).rejects.toThrow('a part must be a file beside main.ts');
  });

  test('marks the files of one build alike, and the same source always the same', async () => {
    const marked = (text: string) =>
      `declare const SIMIAN_BUILD_MARK: string;\nexport const mark = SIMIAN_BUILD_MARK;\nexport const text = '${text}';\n`;
    const source = (main: string, late: string) => {
      mod('alpha', `${marked(main)}export const load = () => import('./late.ts');\n`);
      put('src/mods/alpha/late.ts', marked(late));
    };
    const markOf = async () => {
      await run();
      const [main, late] = ['main.js', 'late.js'].map(
        (file) => read(out('alpha', file)).match(/mark = "([0-9a-f]{16})"/)?.[1],
      );
      expect(main).toBeDefined();
      expect(late).toBe(main);
      return main;
    };
    source('one', 'two');
    const first = await markOf();
    expect(await markOf()).toBe(first);
    source('one', 'changed');
    const second = await markOf();
    expect(second).not.toBe(first);
    source('changed', 'two');
    expect(await markOf()).not.toBe(first);
    source('one', 'two');
    expect(await markOf()).toBe(first);
  });

  test('refuses what Herdr could not load', async () => {
    mod('alpha', "import x from 'left-pad';\nexport default x;\n");
    await expect(build(root)).rejects.toThrow('left-pad');
    mod('alpha', 'export default 1;\n');
    put('src/mods/alpha/old.js', '');
    await expect(build(root)).rejects.toThrow('old.js: write it in TypeScript');
    rmSync(join(root, 'src/mods/alpha/old.js'));
    rmSync(join(root, 'src/mods/alpha/mod.json'));
    await expect(build(root)).rejects.toThrow('needs a mod.json');
  });

  test('without any sources there is nothing to build', async () => {
    expect((await build(root)).size).toBe(0);
  });
});

describe('compare', () => {
  test('a second build changes nothing', async () => {
    mod('alpha', 'export default 1;\n');
    await run();
    expect(await run()).toEqual({ missing: [], stale: [], leftover: [] });
  });

  test('finds an edited build, a changed source, and a file whose source is gone', async () => {
    mod('alpha', 'export default 1;\n');
    mod('beta', 'export default 1;\n');
    put('src/mods/beta/dot.svg', '<svg/>');
    await run();
    put(out('alpha'), 'edited by hand');
    put('src/mods/beta/main.ts', 'export default 2;\n');
    rmSync(join(root, 'src/mods/beta/dot.svg'));
    expect(compare(root, await build(root))).toEqual({
      missing: [],
      stale: [out('alpha'), out('beta')],
      leftover: [out('beta', 'dot.svg')],
    });
    await run();
    expect(existsSync(join(root, out('beta', 'dot.svg')))).toBe(false);
    expect(read(out('alpha'))).not.toContain('edited by hand');
  });

  test('touches only the inner folder: not the recipe, and not what Herdr writes', async () => {
    mod('alpha', 'export default 1;\n');
    put('mods/alpha/RECIPE.md', '# Alpha');
    put(out('alpha', 'jsconfig.json'), '{}');
    expect((await run()).leftover).toEqual([]);
    expect(read('mods/alpha/RECIPE.md')).toBe('# Alpha');
  });
});
