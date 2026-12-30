import { describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { cleanTerms, collectFiles, scan, scanTarget } from './private.ts';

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

describe('scanTarget and --file in linked worktrees', () => {
  test('skips local filesystem path for external --file targets while still scanning message text and repo paths', () => {
    const worktreeMsgPath = path(
      '',
      'home',
      'ann',
      'zanzibar',
      'repo',
      '.git',
      'worktrees',
      'wt',
      'MERGE_MSG',
    );

    // Clean merge message at an external linked-worktree path produces no findings
    expect(
      scanTarget(
        { path: worktreeMsgPath, text: "Merge branch 'main' into feat/example\n", scanPath: false },
        ['zanzibar'],
      ),
    ).toEqual([]);

    // Private content inside the merge message is still caught with exact line numbers
    expect(
      scanTarget(
        {
          path: worktreeMsgPath,
          text: `Merge branch 'main'\n\nfrom ${path('', 'home', 'ann', 'code')} on zanzibar\n`,
          scanPath: false,
        },
        ['zanzibar'],
      ),
    ).toEqual([
      { line: 3, what: "a person's home folder", text: path('', 'home', 'ann') },
      { line: 3, what: 'a name from this setup', text: 'zanzibar' },
    ]);

    // Repository files still scan their committed path as well as their content
    expect(
      scanTarget({ path: 'docs/zanzibar-notes.md', text: 'clean content\n', scanPath: true }, [
        'zanzibar',
      ]),
    ).toEqual([{ line: 1, what: 'a name from this setup', text: 'zanzibar' }]);
  });

  test('CLI --file accepts a clean linked-worktree MERGE_MSG under a home path and rejects a private message', () => {
    const dir = mkdtempSync(join(tmpdir(), 'private-wt-'));
    try {
      const msgDir = join(dir, 'home', 'ann', 'repo', '.git', 'worktrees', 'wt');
      mkdirSync(msgDir, { recursive: true });
      const msgFile = join(msgDir, 'MERGE_MSG');
      const script = resolve(import.meta.dir, 'private.ts');

      writeFileSync(msgFile, "Merge branch 'main' into feat/example\n");
      const cleanRun = Bun.spawnSync(['bun', script, '--file', msgFile], {
        env: { ...process.env, CI: '1' },
      });
      expect(cleanRun.exitCode).toBe(0);

      writeFileSync(msgFile, `Merge note with ${path('', 'home', 'ann', 'secret')}\n`);
      const dirtyRun = Bun.spawnSync(['bun', script, '--file', msgFile], {
        env: { ...process.env, CI: '1' },
      });
      expect(dirtyRun.exitCode).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
