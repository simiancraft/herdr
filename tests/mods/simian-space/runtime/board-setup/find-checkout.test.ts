import { describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanGitEnv } from '../../../../../scripts/private.ts';
import { makeMemoryCache } from '../../board-setup-standin.ts';
import { installKitStandin } from '../../kit-standin.ts';

await installKitStandin();

const { findMatchingCheckouts, verifyRemoteCheckoutPath } = await import(
  '../../../../../src/mods/simian-space/io/board-setup/find-checkout.ts'
);
const { findSkillDir, verifySkillDirPath } = await import(
  '../../../../../src/mods/simian-space/io/board-setup/find-skill.ts'
);
const { getSkillDirForMachine } = await import(
  '../../../../../src/mods/simian-space/io/repository-register.ts'
);
const { RepoProvisioning } = await import(
  '../../../../../src/mods/simian-space/runtime/repo-provisioning.ts'
);

describe('board setup finds the checkout and the skill folder (fakes only)', () => {
  test('review #5 and #6: remote path verification, deep checkout scan (3 levels), ancestor skill scan, and multiple-skill choice', async () => {
    const root = mkdtempSync(join(tmpdir(), 'prov1-deep-'));
    try {
      const level3Repo = join(root, 'a', 'b', 'repo-three');
      const level4Repo = join(root, 'a', 'b', 'c', 'repo-four');
      const skillA = join(root, 'skills', 'burn-down-github-issues');
      const skillB = join(root, 'a', 'simiancraft-skills', 'skills', 'burn-down-github-issues');
      mkdirSync(level3Repo, { recursive: true });
      mkdirSync(level4Repo, { recursive: true });
      mkdirSync(skillA, { recursive: true });
      mkdirSync(skillB, { recursive: true });
      writeFileSync(join(skillA, 'board.ts'), '');
      writeFileSync(join(skillA, 'lanes.ts'), '');
      writeFileSync(join(skillB, 'board.ts'), '');
      writeFileSync(join(skillB, 'lanes.ts'), '');

      const cleanEnv = cleanGitEnv();

      for (const dir of [level3Repo, level4Repo]) {
        execFileSync('git', ['init', '-q'], { cwd: dir, env: cleanEnv });
        execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/acme/deep-demo.git'], {
          cwd: dir,
          env: cleanEnv,
        });
      }

      const realExec = (cmd: string, args: readonly string[] = []) => {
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

      const found = await findMatchingCheckouts('acme/deep-demo', null, [root], realExec);
      expect(found.chosen).toBe(level3Repo);
      expect(found.choices.map((c) => c.folder)).toEqual([level3Repo]);

      const skills = await findSkillDir(null, null, realExec, {
        checkoutFolder: level3Repo,
        spaceFolders: [root],
      });
      expect(skills.path).toBeNull();
      expect(skills.choices).toEqual(expect.arrayContaining([skillA, skillB]));

      const { deps } = makeMemoryCache();
      const prov = new RepoProvisioning({
        cache: deps,
        exec: (cmd, args = [], opts) => {
          expect(opts?.on).toBe('forge-east');
          const joined = `${cmd} ${args.join(' ')}`;
          if (cmd === 'sh' && joined.includes('test -d')) {
            return Promise.resolve({
              code: args.at(-1) === '/remote/ok' ? 0 : 1,
              stdout: '',
              stderr: '',
            });
          }
          if (args.includes('get-url')) {
            return Promise.resolve({
              code: 0,
              stdout: 'https://github.com/acme/deep-demo.git\n',
              stderr: '',
            });
          }
          if (cmd === 'sh' && joined.includes('check-skill')) {
            return Promise.resolve({
              code: args.at(-1) === '/remote/skills/burn-down-github-issues' ? 0 : 1,
              stdout: '',
              stderr: '',
            });
          }
          return Promise.resolve({ code: 1, stdout: '', stderr: '' });
        },
      });
      const remoteEntry = await prov.addRepository({
        rawRepository: 'acme/deep-demo',
        machine: 'forge-east',
        machineLabel: 'forge-east',
        spaceFolders: [],
      });
      expect(await prov.setRemoteCheckoutPath(remoteEntry, '/remote/missing', 'forge-east')).toBe(
        false,
      );
      expect(prov.stopByRepo.get(remoteEntry.id)?.kind).toBe('invalid-remote-path');
      expect(await prov.setRemoteCheckoutPath(remoteEntry, '/remote/ok', 'forge-east')).toBe(true);
      expect(prov.entries[0]?.folder).toBe('/remote/ok');
      expect(await prov.setRemoteSkillPath(remoteEntry, '/remote/bad-skill', 'forge-east')).toBe(
        false,
      );
      expect(
        await prov.setRemoteSkillPath(
          remoteEntry,
          '/remote/skills/burn-down-github-issues',
          'forge-east',
        ),
      ).toBe(true);
      expect(getSkillDirForMachine(prov.register, 'forge-east')).toBe(
        '/remote/skills/burn-down-github-issues',
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('review2 #3: Windows without sh reports no-unix-shell everywhere and still allows adding the repository', async () => {
    const winExec = () => Promise.reject(new Error('cannot start sh: program not found'));
    const checkouts = await findMatchingCheckouts('acme/win-repo', 'win-box', ['C:/work'], winExec);
    expect(checkouts.noUnixShell).toBe(true);
    const skill = await findSkillDir('win-box', null, winExec);
    expect(skill.noUnixShell).toBe(true);
    const verifyCheckout = await verifyRemoteCheckoutPath(
      'C:/work/repo',
      'acme/win-repo',
      'win-box',
      winExec,
    );
    expect(verifyCheckout.ok).toBe(false);
    if (!verifyCheckout.ok) expect(verifyCheckout.stopKind).toBe('no-unix-shell');
    const verifySkill = await verifySkillDirPath('C:/skills/bd', 'win-box', winExec);
    expect(verifySkill.ok).toBe(false);
    if (!verifySkill.ok) expect(verifySkill.stopKind).toBe('no-unix-shell');

    const { deps } = makeMemoryCache();
    const prov = new RepoProvisioning({ cache: deps, exec: winExec });
    const added = await prov.addRepository({
      rawRepository: 'acme/win-repo',
      machine: 'win-box',
      machineLabel: 'win-box',
      spaceFolders: ['C:/work'],
    });
    expect(added.repository).toBe('acme/win-repo');
    expect(prov.stopByRepo.get(added.id)?.kind).toBe('no-unix-shell');
    expect(prov.stopByRepo.get(added.id)?.sentence).toBe(
      'Board setup needs a machine with a Unix shell.',
    );
    expect(prov.stopByRepo.get(added.id)?.nextStep).toBe('Choose another machine under Read on.');
  });

  test('adding a repository names the machine that cannot be reached, or that has several checkouts', async () => {
    const { deps } = makeMemoryCache();
    let reachable = false;
    const prov = new RepoProvisioning({
      cache: deps,
      exec: () =>
        reachable
          ? Promise.resolve({
              code: 0,
              stdout: ['a', 'b']
                .map((name) => `/work/${name}\thttps://github.com/acme/twice.git\n`)
                .join(''),
              stderr: '',
            })
          : Promise.reject(new Error('machine not connected')),
    });
    const add = async (rawRepository: string) => {
      const entry = await prov.addRepository({
        rawRepository,
        machine: 'forge-east',
        machineLabel: 'Forge East',
        spaceFolders: ['/work'],
      });
      return prov.stopByRepo.get(entry.id);
    };
    const away = await add('acme/away');
    expect(away?.kind).toBe('machine-unavailable');
    expect(away?.sentence).toBe('Forge East is unavailable or unreachable.');
    reachable = true;
    const twice = await add('acme/twice');
    expect(twice?.kind).toBe('multiple-checkouts');
    expect(twice?.sentence).toBe('More than one checkout of acme/twice was found on Forge East.');
  });

  test('timed-out checkout search reports search timeout instead of no local checkout', async () => {
    const { deps } = makeMemoryCache();
    const timeoutExec = () => Promise.reject(new Error('Command timed out after 8000ms'));
    const prov = new RepoProvisioning({ cache: deps, exec: timeoutExec });

    const entry = await prov.addRepository({
      rawRepository: 'acme/slow-tree',
      machine: null,
      machineLabel: 'This machine',
      spaceFolders: ['/work/huge'],
      hasConfigOnDefaultBranch: true,
    });
    expect(prov.stopByRepo.get(entry.id)?.kind).toBe('checkout-search-timeout');
    expect(prov.stopByRepo.get(entry.id)?.sentence).toBe('The search took too long.');
    expect(prov.stopByRepo.get(entry.id)?.nextStep).toBe('Choose the folder.');

    const ready = await prov.prepareSetup({
      entry,
      machineLabel: 'This machine',
      spaceFolders: ['/work/huge'],
    });
    expect(ready).toBe(false);
    expect(prov.stopByRepo.get(entry.id)?.kind).toBe('checkout-search-timeout');
    expect(prov.stopByRepo.get(entry.id)?.sentence).toBe('The search took too long.');
    expect(prov.stopByRepo.get(entry.id)?.nextStep).toBe('Choose the folder.');
  });
});
