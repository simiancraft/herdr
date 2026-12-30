import { describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanTerms, collectFiles, scan } from './private.ts';

const found = (text: string, terms: string[] = []) => scan(text, terms).map((f) => f.text);
// Put together here, so that this file does not hold what the check refuses.
const path = (...parts: string[]) => parts.join('/');
const address = (...parts: number[]) => parts.join('.');

describe('scan', () => {
  test("finds a person's home folder on any system", () => {
    expect(found(`cd ${path('', 'home', 'ann', 'code')}`)).toEqual([path('', 'home', 'ann')]);
    expect(found(path('/mnt/c', 'Users', 'Ann', 'x'))).toEqual([path('', 'Users', 'Ann')]);
    expect(found(['C:', 'Users', 'Ann'].join('\\'))).toHaveLength(1);
  });

  test('lets the example folders and home shorthands through', () => {
    expect(found('/home/me/x /mnt/c/Users/me/y ~/.config/herdr-app $HOME/z')).toEqual([]);
  });

  test('finds private addresses, not versions or public ones', () => {
    expect(found(`ssh ${address(192, 168, 1, 20)}`)).toHaveLength(1);
    expect(found(`ssh ${address(10, 0, 0, 5)}`)).toHaveLength(1);
    expect(found('0.1.21 and 127.0.0.1 and 8.8.8.8')).toEqual([]);
  });

  test('finds a local name in any case, inside a longer word, and says where', () => {
    expect(scan('one\nTwo Zanzibar-PC', ['zanzibar'])).toEqual([
      { line: 2, what: 'a name from this setup', text: 'zanzibar' },
    ]);
  });
});

describe('cleanTerms', () => {
  test('drops blanks, comments, short words, examples, and repeats', () => {
    expect(cleanTerms(['Zanzibar', 'zanzibar ', '', '# clients', 'pc', 'laptop', null])).toEqual([
      'zanzibar',
    ]);
  });
});

describe('collectFiles', () => {
  test('collects tracked and untracked non-ignored files, excludes gitignored, skips binary content', () => {
    const dir = mkdtempSync(join(tmpdir(), 'private-test-'));
    try {
      const git = (...args: string[]) => {
        const result = Bun.spawnSync(['git', ...args], {
          cwd: dir,
          stdout: 'ignore',
          stderr: 'ignore',
        });
        expect(result.exitCode).toBe(0);
      };

      git('init');
      writeFileSync(join(dir, '.gitignore'), 'ignored.txt\n');
      writeFileSync(join(dir, 'tracked.txt'), 'tracked content\n');
      git('add', '.gitignore', 'tracked.txt');

      const privateLine = `cd ${path('', 'home', 'ann', 'code')}\n`;
      writeFileSync(join(dir, 'untracked.txt'), privateLine);
      writeFileSync(join(dir, 'ignored.txt'), privateLine);
      writeFileSync(join(dir, 'binary.bin'), Buffer.from([0, 1, 2]));

      const files = collectFiles(dir);
      const byPath = new Map(files.map((file) => [file.path, file.text]));

      expect(byPath.get('tracked.txt')).toBe('tracked content\n');
      expect(byPath.get('untracked.txt')).toBe(privateLine);
      expect(found(byPath.get('untracked.txt') ?? '')).toEqual([path('', 'home', 'ann')]);
      expect(byPath.has('ignored.txt')).toBe(false);
      expect(byPath.has('binary.bin')).toBe(true);
      expect(byPath.get('binary.bin')).toBe('');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
