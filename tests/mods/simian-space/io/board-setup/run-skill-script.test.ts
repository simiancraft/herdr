import { describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanGitEnv } from '../../../../../scripts/private.ts';
import { installKitStandin } from '../../kit-standin.ts';

await installKitStandin();

const { runBoardCreate } = await import(
  '../../../../../src/mods/simian-space/io/board-setup/create-board.ts'
);
const { runBoardDryRun } = await import(
  '../../../../../src/mods/simian-space/io/board-setup/dry-run.ts'
);
const { runLanesSetup } = await import(
  '../../../../../src/mods/simian-space/io/board-setup/set-up-lanes.ts'
);

describe('io/board-setup/run-skill-script (a stand-in for Bun only)', () => {
  test('review2 #2: bun scripts run through sh with ~/.bun/bin, ~/.local/bin, Homebrew, and /usr/local/bin on PATH', async () => {
    const root = mkdtempSync(join(tmpdir(), 'prov1-bunpath-'));
    try {
      const fakeHome = join(root, 'home');
      const bunDir = join(fakeHome, '.bun', 'bin');
      const repoDir = join(root, 'repo');
      const skillDir = join(root, 'skill');
      mkdirSync(bunDir, { recursive: true });
      mkdirSync(repoDir, { recursive: true });
      mkdirSync(skillDir, { recursive: true });
      writeFileSync(join(repoDir, 'burn-down-github-issues.config.ts'), '');
      writeFileSync(join(skillDir, 'board.ts'), '');
      writeFileSync(join(skillDir, 'lanes.ts'), '');
      const bunStub = join(bunDir, 'bun');
      writeFileSync(
        bunStub,
        [
          '#!/bin/sh',
          'case "$*" in',
          '  *lanes.ts*) echo "lanes ok" ;;',
          '  *) echo "board aurora_burndown_demo  owner acme  repo acme/aurora  scopes project, repo" ;;',
          'esac',
        ].join('\n'),
      );
      chmodSync(bunStub, 0o755);

      const seenCmds: Array<{ cmd: string; script: string }> = [];
      const minimalEnv = {
        ...cleanGitEnv(),
        HOME: fakeHome,
        PATH: '/usr/bin:/bin',
      };
      const realExec = (cmd: string, args: readonly string[] = []) => {
        seenCmds.push({ cmd, script: args[1] ?? '' });
        try {
          const out = execFileSync(cmd, [...args], {
            encoding: 'utf8',
            env: minimalEnv,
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

      const dry = await runBoardDryRun({
        machine: null,
        folder: repoDir,
        skillDir,
        repository: 'acme/aurora',
        hasConfigOnDefaultBranch: true,
        run: realExec,
      });
      expect(dry.ok).toBe(true);
      const created = await runBoardCreate({
        machine: null,
        folder: repoDir,
        skillDir,
        repository: 'acme/aurora',
        hasConfigOnDefaultBranch: true,
        run: realExec,
      });
      expect(created.ok).toBe(true);
      const lanes = await runLanesSetup({
        machine: null,
        folder: repoDir,
        skillDir,
        run: realExec,
      });
      expect(lanes.ok).toBe(true);

      const bunScripts = seenCmds.filter((c) => c.script.includes('exec bun'));
      expect(bunScripts.length).toBe(3);
      for (const entry of bunScripts) {
        expect(entry.cmd).toBe('sh');
        expect(entry.script).toContain(
          '$HOME/.bun/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin',
        );
      }

      rmSync(bunStub);
      const missing = await runBoardDryRun({
        machine: null,
        folder: repoDir,
        skillDir,
        repository: 'acme/aurora',
        hasConfigOnDefaultBranch: true,
        run: realExec,
      });
      expect(missing.ok).toBe(false);
      if (!missing.ok) expect(missing.stopKind).toBe('no-bun');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
