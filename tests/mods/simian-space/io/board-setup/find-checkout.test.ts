import { describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanGitEnv } from '../../../../../scripts/private.ts';
import { installKitStandin } from '../../kit-standin.ts';

await installKitStandin();

const { findMatchingCheckouts, verifyRemoteCheckoutPath } = await import(
  '../../../../../src/mods/simian-space/io/board-setup/find-checkout.ts'
);

describe('io/board-setup/find-checkout (temporary repositories only)', () => {
  test('mod git calls ignore inherited GIT_DIR and leave an outer repository config untouched', async () => {
    const root = mkdtempSync(join(tmpdir(), 'prov1-gitdir-'));
    try {
      const cleanEnv = cleanGitEnv();
      const outerRepo = join(root, 'outer');
      const innerRoot = join(root, 'spaces');
      const innerRepo = join(innerRoot, 'nested', 'inner');
      mkdirSync(outerRepo, { recursive: true });
      mkdirSync(innerRepo, { recursive: true });

      execFileSync('git', ['init', '-q'], { cwd: outerRepo, env: cleanEnv });
      execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/acme/outer-other.git'], {
        cwd: outerRepo,
        env: cleanEnv,
      });
      execFileSync('git', ['init', '-q'], { cwd: innerRepo, env: cleanEnv });
      execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/acme/inner-demo.git'], {
        cwd: innerRepo,
        env: cleanEnv,
      });

      const outerConfigPath = join(outerRepo, '.git', 'config');
      const outerConfigBefore = readFileSync(outerConfigPath, 'utf8');

      // Simulate running inside a git hook where GIT_DIR/GIT_WORK_TREE point at the outer repo.
      const pollutedEnv = {
        ...cleanEnv,
        GIT_DIR: join(outerRepo, '.git'),
        GIT_WORK_TREE: outerRepo,
        GIT_INDEX_FILE: join(outerRepo, '.git', 'index'),
        GIT_PREFIX: 'nested/',
      };
      const pollutedExec = (cmd: string, args: readonly string[] = []) => {
        try {
          const out = execFileSync(cmd, [...args], {
            encoding: 'utf8',
            env: pollutedEnv,
            stdio: ['ignore', 'pipe', 'pipe'],
          });
          return Promise.resolve({ code: 0, stdout: out, stderr: '' });
        } catch (err) {
          const e = err as { status?: number; stdout?: string; stderr?: string };
          return Promise.resolve({
            code: e.status ?? 1,
            stdout: String(e.stdout ?? ''),
            stderr: String(e.stderr ?? ''),
          });
        }
      };

      const matched = await findMatchingCheckouts(
        'acme/inner-demo',
        null,
        [innerRoot],
        pollutedExec,
      );
      expect(matched.chosen).toBe(innerRepo);

      const verified = await verifyRemoteCheckoutPath(
        innerRepo,
        'acme/inner-demo',
        null,
        pollutedExec,
      );
      expect(verified).toEqual({ ok: true, folder: innerRepo });

      expect(readFileSync(outerConfigPath, 'utf8')).toBe(outerConfigBefore);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('checkout search uses at most two exec calls across many main repos and linked worktrees', async () => {
    const root = mkdtempSync(join(tmpdir(), 'prov1-budget-'));
    try {
      const cleanEnv = cleanGitEnv();
      const makeRepo = (dir: string, remote: string, withCommit = false) => {
        mkdirSync(dir, { recursive: true });
        execFileSync('git', ['init', '-q'], { cwd: dir, env: cleanEnv });
        execFileSync('git', ['remote', 'add', 'origin', remote], { cwd: dir, env: cleanEnv });
        if (withCommit) {
          execFileSync('git', ['config', 'user.email', 'test@example.com'], {
            cwd: dir,
            env: cleanEnv,
          });
          execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, env: cleanEnv });
          writeFileSync(join(dir, 'README.md'), '# test\n');
          execFileSync('git', ['add', 'README.md'], { cwd: dir, env: cleanEnv });
          execFileSync('git', ['commit', '-q', '-m', 'init'], { cwd: dir, env: cleanEnv });
        }
      };

      const projectsDir = join(root, 'projects');
      const mainTarget = join(projectsDir, 'team', 'target-main');
      makeRepo(mainTarget, 'https://github.com/acme/target-main.git');
      for (let i = 0; i < 10; i += 1) {
        makeRepo(join(projectsDir, `other-${i}`), `https://github.com/acme/other-${i}.git`);
      }

      // A repo whose main tree lives OUTSIDE projectsDir, with 4 linked worktrees inside projectsDir.
      const externalBase = join(root, 'external-worktree-base');
      makeRepo(externalBase, 'https://github.com/acme/worktree-only.git', true);
      const worktree0 = join(projectsDir, 'wts', 'wt-0');
      mkdirSync(join(projectsDir, 'wts'), { recursive: true });
      for (let i = 0; i < 4; i += 1) {
        execFileSync(
          'git',
          ['worktree', 'add', '-q', '-b', `br-${i}`, join(projectsDir, 'wts', `wt-${i}`)],
          { cwd: externalBase, env: cleanEnv },
        );
      }

      let execCount = 0;
      const countingExec = (cmd: string, args: readonly string[] = []) => {
        execCount += 1;
        try {
          const out = execFileSync(cmd, [...args], {
            encoding: 'utf8',
            env: cleanEnv,
            stdio: ['ignore', 'pipe', 'pipe'],
          });
          return Promise.resolve({ code: 0, stdout: out, stderr: '' });
        } catch (err) {
          const e = err as { status?: number; stdout?: string; stderr?: string };
          return Promise.resolve({
            code: e.status ?? 1,
            stdout: String(e.stdout ?? ''),
            stderr: String(e.stderr ?? ''),
          });
        }
      };

      // Main checkout match finishes in 1 exec call (never scans linked worktrees).
      const mainFound = await findMatchingCheckouts(
        'acme/target-main',
        null,
        [projectsDir],
        countingExec,
      );
      expect(mainFound.chosen).toBe(mainTarget);
      expect(mainFound.timedOut).toBe(false);
      expect(execCount).toBe(1);

      // Worktree-only match runs main scan + worktree scan: at most 2 exec calls total.
      execCount = 0;
      const wtFound = await findMatchingCheckouts(
        'acme/worktree-only',
        null,
        [projectsDir],
        countingExec,
      );
      expect(wtFound.timedOut).toBe(false);
      expect(wtFound.choices.map((c) => c.folder)).toContain(worktree0);
      expect(wtFound.choices.every((c) => !c.isMainWorktree)).toBe(true);
      expect(execCount).toBeLessThanOrEqual(2);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
