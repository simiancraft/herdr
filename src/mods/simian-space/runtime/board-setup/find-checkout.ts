/** Finds the one checkout a board setup runs in, or says why the owner has to act first. */

import { findMatchingCheckouts } from '../../io/board-setup/find-checkout.ts';
import type { ExecFn } from '../../io/github.ts';
import {
  type CheckoutCandidate,
  describeProvisionStop,
  type ProvisionStopNotice,
} from '../../model/provisioning.ts';

export async function locateCheckout(params: {
  readonly repository: string;
  readonly machine: string | null;
  readonly machineLabel: string;
  readonly spaceFolders: readonly string[];
  readonly run: ExecFn | undefined;
}): Promise<
  | { readonly ok: true; readonly folder: string }
  | {
      readonly ok: false;
      readonly stop: ProvisionStopNotice;
      /** The checkouts to choose from when there is more than one, else null. */
      readonly choices: readonly CheckoutCandidate[] | null;
    }
> {
  const { repository, machineLabel } = params;
  const match = await findMatchingCheckouts(
    repository,
    params.machine,
    params.spaceFolders,
    params.run,
  );
  if (match.noUnixShell) {
    return { ok: false, stop: describeProvisionStop('no-unix-shell'), choices: null };
  }
  if (match.machineUnavailable) {
    return {
      ok: false,
      stop: describeProvisionStop('machine-unavailable', { machineLabel }),
      choices: null,
    };
  }
  if (match.timedOut) {
    return { ok: false, stop: describeProvisionStop('checkout-search-timeout'), choices: null };
  }
  if (match.choices.length > 1) {
    return {
      ok: false,
      stop: describeProvisionStop('multiple-checkouts', { repository, machineLabel }),
      choices: match.choices,
    };
  }
  if (!match.chosen) {
    return {
      ok: false,
      stop: describeProvisionStop('no-checkout', { repository, machineLabel }),
      choices: null,
    };
  }
  return { ok: true, folder: match.chosen };
}
