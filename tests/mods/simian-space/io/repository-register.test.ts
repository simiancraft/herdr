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

  const FILE = '/app-home/data/simian-space/repositories.json';
  const AURORA = {
    id: 'r-1',
    repository: 'acme/aurora',
    machine: null,
    folder: '/a',
    phase: 'added',
  };
  const NEWER = {
    ...AURORA,
    id: 'r-2',
    repository: 'acme/borealis',
    phase: 'archived',
    extra: [1],
  };
  const CORONA = { ...AURORA, id: 'r-3', repository: 'acme/corona', folder: '/c' };
  const saved = (entries: readonly unknown[], skillDirs: unknown = []) =>
    JSON.stringify({ version: 1, skillDirs, entries });

  test('an entry that cannot be read stays in the file, in its place, through every save', async () => {
    const { files, deps } = makeMemoryCache();
    const badDirs = [{ machine: 'forge-east' }, { machine: null, path: '/skills' }];
    files.set(FILE, saved([AURORA, NEWER, 'note', CORONA], badDirs));
    let reg = await readRepositoryRegister(deps);
    expect(reg.entries.map((e) => e.repository)).toEqual(['acme/aurora', 'acme/corona']);
    expect(getSkillDirForMachine(reg, null)).toBe('/skills');
    expect(reg.unreadable.map(({ list, index, reason }) => [list, index, reason])).toEqual([
      ['skillDirs', 0, 'no folder path'],
      ['entries', 1, 'unknown phase "archived"'],
      ['entries', 2, 'not an entry'],
    ]);

    reg = await changeRepositoryRegister(
      reg,
      { kind: 'set-folder', id: 'r-3', folder: '/d' },
      deps,
    );
    reg = await changeRepositoryRegister(
      reg,
      { kind: 'set-skill-dir', machine: null, path: '/other' },
      deps,
    );
    const file = JSON.parse(files.get(FILE) ?? '');
    expect(file.entries[1]).toEqual(NEWER);
    expect(file.entries[2]).toBe('note');
    expect(file.entries[3]).toMatchObject({ id: 'r-3', folder: '/d' });
    expect(file.skillDirs).toEqual([{ machine: 'forge-east' }, { machine: null, path: '/other' }]);

    reg = await changeRepositoryRegister(reg, { kind: 'remove', id: 'r-1' }, deps);
    reg = await changeRepositoryRegister(reg, { kind: 'remove', id: 'r-3' }, deps);
    expect(reg.entries).toEqual([]);
    expect(JSON.parse(files.get(FILE) ?? '').entries.toSorted()).toEqual([NEWER, 'note']);

    const again = {
      kind: 'add',
      repository: 'acme/Borealis',
      machine: null,
      folder: null,
    } as const;
    await expect(changeRepositoryRegister(reg, again, deps)).rejects.toThrow('could not be read');
  });

  test('each part that is not valid costs only its own entry', async () => {
    const { files, deps } = makeMemoryCache();
    const faults = {
      id: 7,
      repository: 'no address',
      machine: 3,
      folder: 'a\u0000b',
      phase: null,
      lockedAtMs: 'now',
      boardUrl: 'https://example.com',
      boardTitle: 'x'.repeat(129),
      expectedBoardTitle: {},
      expectedBoardOwner: 1,
      linkWarning: false,
    };
    for (const [key, value] of Object.entries(faults)) {
      files.set(FILE, saved([{ ...NEWER, phase: 'added', [key]: value }, AURORA]));
      const reg = await readRepositoryRegister(deps);
      expect([key, reg.entries.map((e) => e.id)]).toEqual([key, ['r-1']]);
      expect(reg.unreadable).toHaveLength(1);
    }
    for (const twin of [
      { ...CORONA, id: 'r-1' },
      { ...CORONA, repository: 'Acme/Aurora' },
    ]) {
      files.set(FILE, saved([AURORA, twin], 'not a list'));
      const reg = await readRepositoryRegister(deps);
      expect(reg.entries).toHaveLength(1);
      await changeRepositoryRegister(reg, { kind: 'set-folder', id: 'r-1', folder: null }, deps);
      const file = JSON.parse(files.get(FILE) ?? '');
      expect([file.entries[1], file.skillDirs]).toEqual([twin, ['not a list']]);
    }
  });

  test('a save never replaces a file that changed since it was read, or that cannot be read', async () => {
    const { files, deps } = makeMemoryCache();
    files.set(FILE, saved([AURORA]));
    const mine = await readRepositoryRegister(deps);
    const theirs = await readRepositoryRegister(deps);
    const add = { kind: 'add', repository: 'acme/corona', machine: null, folder: null } as const;
    await changeRepositoryRegister(theirs, add, deps);
    const other = files.get(FILE);
    const remove = { kind: 'remove', id: 'r-1' } as const;
    await expect(changeRepositoryRegister(mine, remove, deps)).rejects.toThrow('CAS');
    expect(files.get(FILE)).toBe(other);

    // The same after an edit by hand that left the file broken.
    for (const broken of ['{"version":1,"entries":[', saved([AURORA]).replace('1', '2'), '[]']) {
      files.set(FILE, broken);
      await expect(changeRepositoryRegister(mine, remove, deps)).rejects.toThrow('CAS');
      await expect(readRepositoryRegister(deps)).rejects.toThrow();
      expect(files.get(FILE)).toBe(broken);
    }
  });
});
