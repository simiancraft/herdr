import { afterAll, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SOURCE = join(import.meta.dir, '../../../../../src');
const READERS = join(SOURCE, 'mods/simian-space/io/session-records');
const root = mkdtempSync(join(tmpdir(), 'simian-isolated-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** Every script that the readers give to a shell, by its name in the source. */
async function readerScripts(): Promise<[name: string, script: string][]> {
  const files = readdirSync(READERS).filter((name) => name.endsWith('-script.ts'));
  const modules: Record<string, unknown>[] = await Promise.all(
    files.map((name) => import(join(READERS, name))),
  );
  return modules
    .flatMap((module) => Object.entries(module))
    .filter((entry): entry is [string, string] => entry[0].endsWith('_SH_SCRIPT'));
}

test('no reader runs a module that lies in the working folder', async () => {
  const mark = join(root, 'was-run');
  for (const name of ['json', 're', 'os', 'time', 'hashlib', 'signal', 'unicodedata']) {
    writeFileSync(join(root, `${name}.py`), `open(${JSON.stringify(mark)}, "w").close()\n`);
  }
  const scripts = await readerScripts();
  expect(scripts.length).toBeGreaterThan(2);
  for (const [name, script] of scripts) {
    const done = Bun.spawnSync(['sh', '-c', script, 'sh', '1'], {
      cwd: root,
      env: { ...process.env, HOME: root, PYTHONPATH: root, SIMIAN_PROC_ROOT: join(root, 'proc') },
    });
    expect([name, done.exitCode, existsSync(mark)]).toEqual([name, 0, false]);
  }
});

test('every start of Python in the source is an isolated one', () => {
  const starts = readdirSync(SOURCE, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.(?:ts|js|sh)$/.test(name))
    .flatMap((name) => readFileSync(join(SOURCE, name), 'utf8').split('\n'))
    .filter((line) => !/^\s*(?:\/?\*|\/\/)/.test(line))
    .flatMap((line) => line.match(/(?<![\w-]|command -v )python[\d.]*(?![\w-]).*/g) ?? []);
  expect(starts.length).toBeGreaterThan(0);
  expect(starts.filter((start) => !/^python3 -I /.test(start))).toEqual([]);
});
