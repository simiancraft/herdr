/** The card of a repository whose board is not set up yet: its step, why it stopped, and what to press. */

import { h_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { renderInput } from '../../../../lib/simian-herdr-ui/components/input/input.ts';
import {
  renderStepper,
  type StepperStepStatus,
} from '../../../../lib/simian-herdr-ui/components/stepper/stepper.ts';
import { SIMIAN_SPACE_SKIN } from '../../../../lib/simian-herdr-ui/skins/simian-space/skin.ts';
import { simianSpaceTokens } from '../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { getSkillDirForMachine } from '../../io/repository-register.ts';
import {
  describeProvisionStop,
  isProvisionLockActive,
  isProvisionLockBroken,
  type ProvisionStopNotice,
  type RepositoryEntry,
} from '../../model/provisioning.ts';
import type { SimianSpaceSnapshot } from '../../model/types.ts';
import { alert } from '../../ui/alert.ts';
import { card as surface } from '../../ui/card.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../ui/tokens.ts';
import type { FactorySettings } from '../factory-settings.ts';
import { registrationParts } from '../registration-parts.ts';
import { collectSpaceFolders } from './find-checkout.ts';

export function renderRepositoryCard(params: {
  readonly t: UiTokens;
  readonly state: FactorySettings;
  readonly snapshot: SimianSpaceSnapshot;
  readonly entry: RepositoryEntry;
  readonly machineLabel: string;
  readonly now: number;
}): NativeElement {
  const { t, state, snapshot, entry, machineLabel, now } = params;
  const { label, row, action } = registrationParts(t, state.busy);
  const kitCtx = {
    tokens: simianSpaceTokens(),
    skin: SIMIAN_SPACE_SKIN,
    density: 'compact' as const,
    reducedMotion: true,
  };
  const prov = state.provisioning;
  const activeLock = isProvisionLockActive(entry, now);
  const runningLocally = prov.isRunningLocally(entry.id);
  const checkingGitHub = prov.isCheckingGitHub(entry.id);
  const activeStep = prov.stepByRepo.get(entry.id);
  const quiet = runningLocally || checkingGitHub;
  const stop = quiet ? undefined : stopOf(entry, prov.stopByRepo.get(entry.id), now);
  const choices = prov.checkoutChoicesByRepo.get(entry.id) ?? [];
  const skillChoices = prov.skillChoicesByRepo.get(entry.id) ?? [];
  const spaceFolders = collectSpaceFolders(snapshot, entry.machine);

  const stepLine = runningLocally
    ? activeStep === 'lanes'
      ? 'Writing the lanes…'
      : activeStep === 'added'
        ? 'Reading the board back from GitHub…'
        : 'Creating the board…'
    : entry.phase === 'creating'
      ? 'Board state unknown'
      : activeLock
        ? 'Setting up board…'
        : entry.phase === 'lanes-missing'
          ? 'Board created, lanes not finished'
          : 'Added, board not created yet';
  const statusLine = checkingGitHub ? 'Checking GitHub…' : stepLine;

  const card = surface(t, {
    id: `registration-repo-${entry.id}`,
    surface: 'card',
    padding: 'md',
    gap: 'sm',
    minWidth: SPACE.s0,
  })
    .child(label(entry.repository, true))
    .child(label(`${statusLine} · ${machineLabel}`))
    .child(label(`Checkout: ${entry.folder ?? 'Not chosen yet'}`));

  if (runningLocally || activeStep !== undefined || entry.phase === 'lanes-missing') {
    const stepStatuses: readonly [StepperStepStatus, StepperStepStatus, StepperStepStatus] =
      activeStep === 'added'
        ? ['complete', 'complete', 'current']
        : activeStep === 'lanes' || (activeStep === undefined && entry.phase === 'lanes-missing')
          ? ['complete', 'current', 'upcoming']
          : ['current', 'upcoming', 'upcoming'];
    card.child(
      renderStepper(kitCtx, {
        id: `registration-stepper-${entry.id}`,
        ariaLabel: `Setup steps for ${entry.repository}`,
        steps: [
          { id: 'board', label: 'Board', status: stepStatuses[0], pending: activeStep === 'board' },
          { id: 'lanes', label: 'Lanes', status: stepStatuses[1], pending: activeStep === 'lanes' },
          { id: 'added', label: 'Added', status: stepStatuses[2], pending: activeStep === 'added' },
        ],
      }),
    );
  }

  if (quiet) {
    return card;
  }

  if (choices.length > 1) {
    const pickRow = row();
    for (const [idx, candidate] of choices.entries()) {
      pickRow.child(
        action(`checkout-${entry.id}-${idx}`, candidate.folder, (cx) =>
          state.chooseRepositoryFolder(entry.id, candidate.folder, cx),
        ),
      );
    }
    card.child(pickRow);
  }

  if (skillChoices.length > 1) {
    const skillPickRow = row();
    for (const [idx, skillPath] of skillChoices.entries()) {
      skillPickRow.child(
        action(`skill-choice-${entry.id}-${idx}`, skillPath, (cx) =>
          state.chooseSkillFolder(entry.id, entry.machine, skillPath, cx),
        ),
      );
    }
    card.child(skillPickRow);
  }

  const isRemoteMachine = entry.machine !== null;
  const noUnixShell = stop?.kind === 'no-unix-shell';
  const activeEditor = prov.editingPathByRepo.get(entry.id);
  const showRemoteCheckoutInput =
    !noUnixShell &&
    isRemoteMachine &&
    (activeEditor === 'checkout' ||
      stop?.kind === 'no-checkout' ||
      stop?.kind === 'checkout-search-timeout');
  const showRemoteSkillInput =
    !noUnixShell && isRemoteMachine && (activeEditor === 'skill' || stop?.kind === 'no-skill');
  if (showRemoteCheckoutInput) {
    const checkoutDraft = prov.checkoutDraftByRepo.get(entry.id) ?? entry.folder ?? '';
    card.child(
      row()
        .child(
          div()
            .flex_1()
            .min_w(160)
            .child(
              renderInput(
                { ...kitCtx, host: prov.dialogHost },
                {
                  id: `registration-remote-checkout-${entry.id}`,
                  ariaLabel: `Checkout path on ${machineLabel}`,
                  placeholder: `/path/to/${entry.repository.split('/')[1] ?? 'repo'} on ${machineLabel}`,
                  value: checkoutDraft,
                  density: 'compact',
                  onValueChange: (val) => state.setRemotePathDraft(entry.id, 'checkout', val),
                },
              ),
            ),
        )
        .child(
          action(
            `save-remote-checkout-${entry.id}`,
            'Use folder',
            (cx) => state.saveRemoteCheckoutPath(entry, machineLabel, cx),
            activeLock,
          ),
        ),
    );
  }
  if (showRemoteSkillInput) {
    const savedSkill = getSkillDirForMachine(prov.register, entry.machine) ?? '';
    const skillDraft = prov.skillDraftByRepo.get(entry.id) ?? savedSkill;
    card.child(
      row()
        .child(
          div()
            .flex_1()
            .min_w(160)
            .child(
              renderInput(
                { ...kitCtx, host: prov.dialogHost },
                {
                  id: `registration-remote-skill-${entry.id}`,
                  ariaLabel: `Skill folder path on ${machineLabel}`,
                  placeholder: `/path/to/burn-down-github-issues on ${machineLabel}`,
                  value: skillDraft,
                  density: 'compact',
                  onValueChange: (val) => state.setRemotePathDraft(entry.id, 'skill', val),
                },
              ),
            ),
        )
        .child(
          action(
            `save-remote-skill-${entry.id}`,
            'Use skill',
            (cx) => state.saveRemoteSkillPath(entry, machineLabel, cx),
            activeLock,
          ),
        ),
    );
  }

  if (stop) {
    card.child(
      alert(t, {
        id: `registration-repo-stop-${entry.id}`,
        variant: 'strip',
        tone: stop.kind === 'unlinked-warning' ? 'amber' : 'slate',
        titleZone: label(`${stop.sentence} ${stop.nextStep}`).flex_1().min_w(SPACE.s0),
      }),
    );
    if (stop.command) {
      const cmd = stop.command;
      const copyKey = `scope-${entry.id}`;
      card.child(
        h_flex()
          .id(`registration-repo-cmd-${entry.id}`)
          .w_full()
          .items_center()
          .justify_between()
          .gap(SPACE.s8)
          .bg(t.panelDenseBg)
          .border(RULE.hairline)
          .border_color(t.hairline)
          .px(SPACE.s10)
          .py(SPACE.s6)
          .child(
            div()
              .flex_1()
              .min_w(SPACE.s0)
              .text_size(TEXT_SIZE.compact)
              .text_color(t.text)
              .whitespace_normal()
              .child(cmd),
          )
          .child(
            action(`copy-scope-${entry.id}`, prov.copiedKey === copyKey ? 'Copied' : 'Copy', (cx) =>
              prov.copyCommand(copyKey, cmd, cx),
            ),
          ),
      );
    }
  }

  const actions = row();
  const needsBoardCheck =
    entry.phase === 'creating' ||
    stop?.kind === 'timeout' ||
    stop?.kind === 'create-uncertain' ||
    stop?.kind === 'lock-active';
  if (needsBoardCheck) {
    actions.child(
      action(
        `check-repo-${entry.id}`,
        'Check boards',
        (cx) => state.checkRepositoryAfterTimeout(entry, cx),
        runningLocally,
      ),
    );
  } else if (entry.phase === 'lanes-missing' && stop?.kind === 'board-has-cards') {
    actions.child(
      action(
        `add-existing-${entry.id}`,
        'Add board',
        (cx) => state.addExistingRepositoryBoard(entry, cx),
        activeLock,
      ),
    );
  } else if (entry.phase === 'lanes-missing') {
    actions.child(
      action(
        `finish-repo-${entry.id}`,
        'Finish setup',
        (cx) => state.finishRepositorySetup(entry, machineLabel, spaceFolders, cx),
        activeLock,
      ),
    );
  } else if (stop?.kind !== 'no-config' && !noUnixShell) {
    actions.child(
      action(
        `setup-repo-${entry.id}`,
        'Set up board',
        (cx) => state.prepareRepositorySetup(entry, machineLabel, spaceFolders, cx),
        activeLock,
      ),
    );
  }

  if (!noUnixShell) {
    if (entry.machine === null) {
      actions.child(
        action(
          `folder-repo-${entry.id}`,
          entry.folder ? 'Change folder' : 'Choose folder',
          (cx) => state.pickRepositoryFolder(entry, cx),
          activeLock,
        ),
      );
      if (stop?.kind === 'no-skill' || stop?.kind === 'multiple-skills') {
        actions.child(
          action(
            `skill-repo-${entry.id}`,
            'Choose skill',
            (cx) => state.pickSkillFolder(entry, cx),
            activeLock,
          ),
        );
      }
    } else {
      actions.child(
        action(
          `folder-repo-${entry.id}`,
          entry.folder ? 'Change folder' : 'Enter folder',
          (cx) => state.openRemotePathEditor(entry.id, 'checkout', entry.folder ?? '', cx),
          activeLock,
        ),
      );
      actions.child(
        action(
          `skill-repo-${entry.id}`,
          'Skill path',
          (cx) =>
            state.openRemotePathEditor(
              entry.id,
              'skill',
              getSkillDirForMachine(prov.register, entry.machine) ?? '',
              cx,
            ),
          activeLock,
        ),
      );
    }
  }

  actions.child(
    action(
      `remove-repo-${entry.id}`,
      'Remove',
      (cx) => state.removeRepository(entry.id, cx),
      activeLock,
    ),
  );
  card.child(actions);
  return card;
}

/** Why a setup stands still: the stop of its last step, else what the saved entry alone tells. */
function stopOf(
  entry: RepositoryEntry,
  recorded: ProvisionStopNotice | undefined,
  nowMs: number,
): ProvisionStopNotice | undefined {
  const needsCheckout =
    recorded?.kind === 'no-checkout' ||
    recorded?.kind === 'checkout-search-timeout' ||
    recorded?.kind === 'multiple-checkouts';
  if (recorded && !(needsCheckout && entry.folder)) return recorded;
  if (entry.phase === 'lanes-missing') return describeProvisionStop('lanes-missing');
  if (entry.phase !== 'creating' || isProvisionLockActive(entry, nowMs)) return undefined;
  if (!isProvisionLockBroken(entry, nowMs)) return describeProvisionStop('create-uncertain');
  // The lock ran out, but nobody saw the script time out, so the sentence does not say it did.
  return {
    ...describeProvisionStop('timeout'),
    sentence: 'It is unknown whether the board was created.',
  };
}
