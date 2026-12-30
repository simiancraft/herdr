import { describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { cleanGitEnv, cleanTerms, collectFiles, scan, scanTarget } from './private.ts';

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
  const runGit = (cwd: string, env: Record<string, string | undefined>, ...args: string[]) => {
    const result = Bun.spawnSync(['git', ...args], {
      cwd,
      env: cleanGitEnv(env),
      stdout: 'pipe',
      stderr: 'pipe',
    });
    expect(result.exitCode).toBe(0);
    return result.stdout.toString();
  };

  test('collects tracked and untracked non-ignored files, excludes gitignored, skips binary content', () => {
    const dir = mkdtempSync(join(tmpdir(), 'private-test-'));
    try {
      const env = cleanGitEnv(process.env);
      runGit(dir, env, 'init');
      writeFileSync(join(dir, '.gitignore'), 'ignored.txt\n');
      writeFileSync(join(dir, 'tracked.txt'), 'tracked content\n');
      runGit(dir, env, 'add', '.gitignore', 'tracked.txt');

      const privateLine = `cd ${path('', 'home', 'ann', 'code')}\n`;
      writeFileSync(join(dir, 'untracked.txt'), privateLine);
      writeFileSync(join(dir, 'ignored.txt'), privateLine);
      writeFileSync(join(dir, 'binary.bin'), Buffer.from([0, 1, 2]));

      const files = collectFiles(dir, { env });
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

  test('scans the working copy of a modified tracked file alongside its indexed copy', () => {
    const dir = mkdtempSync(join(tmpdir(), 'private-workcopy-'));
    try {
      const env = cleanGitEnv(process.env);
      runGit(dir, env, 'init');

      const secretLine = `cd ${path('', 'home', 'ann', 'secret')}\n`;
      writeFileSync(join(dir, 'unchanged.txt'), 'clean unchanged\n');
      writeFileSync(join(dir, 'modified.txt'), 'clean staged\n');
      writeFileSync(join(dir, 'staged-secret.txt'), secretLine);
      writeFileSync(join(dir, 'deleted.txt'), 'will be deleted on disk\n');
      runGit(dir, env, 'add', 'unchanged.txt', 'modified.txt', 'staged-secret.txt', 'deleted.txt');

      // Modify tracked file on disk WITHOUT staging: working-copy secret must be collected
      writeFileSync(join(dir, 'modified.txt'), `clean staged\n${secretLine}`);
      // Clean a staged secret on disk WITHOUT re-staging: staged secret must still be collected
      writeFileSync(join(dir, 'staged-secret.txt'), 'cleaned on disk only\n');
      // Delete a tracked file on disk without git rm: must not throw
      rmSync(join(dir, 'deleted.txt'));

      const files = collectFiles(dir, { env });

      // Unchanged tracked file appears once (no duplicate)
      expect(files.filter((f) => f.path === 'unchanged.txt')).toEqual([
        { path: 'unchanged.txt', text: 'clean unchanged\n' },
      ]);

      // Modified tracked file yields both indexed and differing working-copy texts, catching the disk secret
      const modEntries = files.filter((f) => f.path === 'modified.txt');
      expect(modEntries).toEqual([
        { path: 'modified.txt', text: 'clean staged\n' },
        { path: 'modified.txt', text: `clean staged\n${secretLine}` },
      ]);
      expect(modEntries.flatMap((entry) => found(entry.text))).toEqual([path('', 'home', 'ann')]);

      // Staged secret cleaned only on disk is still caught via the indexed copy
      const stagedEntries = files.filter((f) => f.path === 'staged-secret.txt');
      expect(stagedEntries.flatMap((entry) => found(entry.text))).toEqual([
        path('', 'home', 'ann'),
      ]);

      // Deleted on disk still returns its indexed entry without throwing
      expect(files.filter((f) => f.path === 'deleted.txt')).toEqual([
        { path: 'deleted.txt', text: 'will be deleted on disk\n' },
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('cleanGitEnv clears GIT_DIR, GIT_INDEX_FILE, GIT_WORK_TREE, and GIT_PREFIX so spawned git init does not touch an outer repository', () => {
    const base = mkdtempSync(join(tmpdir(), 'private-gitenv-'));
    try {
      const outerDir = join(base, 'outer');
      const innerDir = join(base, 'inner');
      mkdirSync(outerDir, { recursive: true });
      mkdirSync(innerDir, { recursive: true });

      runGit(outerDir, process.env, 'init');
      writeFileSync(join(outerDir, 'outer.txt'), 'outer content\n');
      runGit(outerDir, process.env, 'add', 'outer.txt');
      const outerConfigBefore = readFileSync(join(outerDir, '.git', 'config'), 'utf8');
      expect(outerConfigBefore).toContain('bare = false');

      // Simulate the environment a git commit hook sets when running inside a repository/worktree
      const hookEnv: Record<string, string | undefined> = {
        ...process.env,
        GIT_DIR: join(outerDir, '.git'),
        GIT_INDEX_FILE: join(outerDir, '.git', 'index'),
        GIT_WORK_TREE: outerDir,
        GIT_PREFIX: 'nested/',
        KEEP_ME: 'preserved',
      };
      const cleaned = cleanGitEnv(hookEnv);
      expect(cleaned.GIT_DIR).toBeUndefined();
      expect(cleaned.GIT_INDEX_FILE).toBeUndefined();
      expect(cleaned.GIT_WORK_TREE).toBeUndefined();
      expect(cleaned.GIT_PREFIX).toBeUndefined();
      expect(cleaned.KEEP_ME).toBe('preserved');

      // Spawning git init + git add inside innerDir under hookEnv (cleaned) must not touch outerDir
      runGit(innerDir, hookEnv, 'init');
      writeFileSync(join(innerDir, 'inner.txt'), 'inner content\n');
      runGit(innerDir, hookEnv, 'add', 'inner.txt');

      expect(existsSync(join(innerDir, '.git', 'config'))).toBe(true);
      const outerConfigAfter = readFileSync(join(outerDir, '.git', 'config'), 'utf8');
      expect(outerConfigAfter).toContain('bare = false');
      expect(outerConfigAfter).not.toContain('bare = true');

      // Outer repository index must still contain only outer.txt (not inner.txt)
      const outerTracked = runGit(outerDir, process.env, 'ls-files').trim().split('\n');
      expect(outerTracked).toEqual(['outer.txt']);

      // collectFiles with cleaned env reads innerDir, not outerDir
      const innerFiles = collectFiles(innerDir, { env: cleaned });
      expect(innerFiles).toEqual([{ path: 'inner.txt', text: 'inner content\n' }]);
    } finally {
      rmSync(base, { recursive: true, force: true });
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
        env: { ...cleanGitEnv(process.env), CI: '1' },
      });
      expect(cleanRun.exitCode).toBe(0);

      writeFileSync(msgFile, `Merge note with ${path('', 'home', 'ann', 'secret')}\n`);
      const dirtyRun = Bun.spawnSync(['bun', script, '--file', msgFile], {
        env: { ...cleanGitEnv(process.env), CI: '1' },
      });
      expect(dirtyRun.exitCode).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
