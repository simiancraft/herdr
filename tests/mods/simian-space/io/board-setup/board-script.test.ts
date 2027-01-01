import { describe, expect, test } from 'bun:test';
import type { ExecFn } from '../../../../../src/mods/simian-space/io/github.ts';
import { installKitStandin } from '../../kit-standin.ts';

await installKitStandin();

const { runBoardCreate } = await import(
  '../../../../../src/mods/simian-space/io/board-setup/create-board.ts'
);
const { runBoardDryRun } = await import(
  '../../../../../src/mods/simian-space/io/board-setup/dry-run.ts'
);

/** A checkout that has the config file, and a `board.ts` that answers like `script`. */
function paramsFor(script: ExecFn) {
  const run: ExecFn = (command, args, options) =>
    args?.includes('run') === true
      ? script(command, args, options)
      : Promise.resolve({ code: 0, stdout: '', stderr: '' });
  return {
    machine: null,
    folder: '/work/aurora',
    skillDir: '/skills/board/',
    repository: 'acme/aurora',
    hasConfigOnDefaultBranch: true,
    run,
  };
}

function printing(stdout: string): ExecFn {
  return () => Promise.resolve({ code: 0, stdout, stderr: '' });
}

describe('io/board-setup/board-script', () => {
  test('an output without the summary line stops the dry run and the real run', async () => {
    const params = paramsFor(printing('done'));
    expect(await runBoardDryRun(params)).toMatchObject({
      ok: false,
      stopKind: 'skill-format-mismatch',
    });
    expect(await runBoardCreate(params)).toMatchObject({
      ok: false,
      stopKind: 'skill-format-mismatch',
    });
  });

  test('a token that cannot write projects stops the dry run', async () => {
    const line = 'board aurora_burndown_demo  owner acme  repo acme/aurora  scopes repo';
    expect(await runBoardDryRun(paramsFor(printing(line)))).toEqual({
      ok: false,
      stopKind: 'missing-scope',
    });
  });

  test('a run that throws says why', async () => {
    const params = paramsFor(() => Promise.reject(new Error('bun: command not found')));
    const stopped = { ok: false, stopKind: 'no-bun', detail: 'bun: command not found' };
    expect(await runBoardDryRun(params)).toMatchObject(stopped);
    expect(await runBoardCreate(params)).toMatchObject(stopped);
  });
});
