import { describe, expect, test } from 'bun:test';
import { makeMemoryCache } from '../board-setup-standin.ts';
import { installKitStandin } from '../kit-standin.ts';

await installKitStandin();

const { changeRepositoryRegister, getSkillDirForMachine, readRepositoryRegister } = await import(
  '../../../../src/mods/simian-space/io/repository-register.ts'
);
const { PROVISION_LOCK_TTL_MS } = await import(
  '../../../../src/mods/simian-space/model/provisioning.ts'
);

describe('io/repository-register (fakes only)', () => {
  test('repository-register stores entries and per-machine skillDirs separately from factories.json with CAS locks', async () => {
    const { files, deps } = makeMemoryCache();
    let reg = await readRepositoryRegister(deps);
    expect(reg.entries).toEqual([]);
    reg = await changeRepositoryRegister(
      reg,
      { kind: 'set-skill-dir', machine: null, path: '/skills/local' },
      deps,
    );
    reg = await changeRepositoryRegister(
      reg,
      { kind: 'set-skill-dir', machine: 'node-b', path: '/skills/remote' },
      deps,
    );
    expect(getSkillDirForMachine(reg, null)).toBe('/skills/local');
    expect(getSkillDirForMachine(reg, 'node-b')).toBe('/skills/remote');

    reg = await changeRepositoryRegister(
      reg,
      {
        kind: 'add',
        repository: 'acme/aurora',
        machine: null,
        folder: '/work/aurora',
        hasConfigOnDefaultBranch: true,
      },
      deps,
    );
    expect(files.has('/app-home/data/simian-space/repositories.json')).toBe(true);
    expect(files.has('/app-home/data/simian-space/factories.json')).toBe(false);
    const id = reg.entries[0]?.id ?? '';
    const t0 = 1_760_000_000_000;
    reg = await changeRepositoryRegister(
      reg,
      { kind: 'acquire-lock', id, phase: 'creating', nowMs: t0 },
      deps,
    );
    // Active lock blocks a second acquisition.
    await expect(
      changeRepositoryRegister(
        reg,
        { kind: 'acquire-lock', id, phase: 'creating', nowMs: t0 + 1000 },
        deps,
      ),
    ).rejects.toThrow('already running');
    // Expired lock counts as broken and allows recovery.
    reg = await changeRepositoryRegister(
      reg,
      { kind: 'acquire-lock', id, phase: 'creating', nowMs: t0 + PROVISION_LOCK_TTL_MS },
      deps,
    );
    expect(reg.entries[0]?.lockedAtMs).toBe(t0 + PROVISION_LOCK_TTL_MS);
  });
});
