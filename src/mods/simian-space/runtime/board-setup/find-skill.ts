/** Finds the one skill folder whose scripts a board setup runs, or says why the owner has to act first. */

import { findSkillDir } from '../../io/board-setup/find-skill.ts';
import type { ExecFn } from '../../io/github.ts';
import { describeProvisionStop, type ProvisionStopNotice } from '../../model/provisioning.ts';

export async function locateSkill(params: {
  readonly machine: string | null;
  readonly machineLabel: string;
  readonly rememberedPath: string | null;
  readonly spaceFolders: readonly string[];
  readonly checkoutFolder: string;
  readonly run: ExecFn | undefined;
}): Promise<
  | { readonly ok: true; readonly path: string }
  | {
      readonly ok: false;
      readonly stop: ProvisionStopNotice;
      /** The skill folders to choose from when there is more than one, else null. */
      readonly choices: readonly string[] | null;
    }
> {
  const { machineLabel } = params;
  const skillProbe = await findSkillDir(params.machine, params.rememberedPath, params.run, {
    spaceFolders: params.spaceFolders,
    checkoutFolder: params.checkoutFolder,
  });
  if (skillProbe.noUnixShell) {
    return { ok: false, stop: describeProvisionStop('no-unix-shell'), choices: null };
  }
  if (skillProbe.machineUnavailable) {
    return {
      ok: false,
      stop: describeProvisionStop('machine-unavailable', { machineLabel }),
      choices: null,
    };
  }
  if (skillProbe.choices.length > 1) {
    return {
      ok: false,
      stop: describeProvisionStop('multiple-skills', { machineLabel }),
      choices: skillProbe.choices,
    };
  }
  if (!skillProbe.path) {
    return { ok: false, stop: describeProvisionStop('no-skill', { machineLabel }), choices: null };
  }
  return { ok: true, path: skillProbe.path };
}
