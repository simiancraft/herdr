/** The card of a repository whose board is not set up yet: its step, why it stopped, and what to press. */

import { h_flex } from 'gpui-base';
import { type Context, div, type NativeElement } from 'gpui-kit';
import { renderInput } from '../../../../lib/simian-herdr-ui/components/input/input.ts';
import { renderStepper } from '../../../../lib/simian-herdr-ui/components/stepper/stepper.ts';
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
import { card as surface } from '../../ui/card.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../ui/tokens.ts';
import type { FactorySettings } from '../factory-settings.ts';
import { registrationParts } from '../registration-parts.ts';
import { collectSpaceFolders } from './find-checkout.ts';

const SETUP_STEPS = [
  { id: 'board', label: 'Board' },
  { id: 'lanes', label: 'Lanes' },
  { id: 'added', label: 'Added' },
] as const;

interface RepositoryCard {
  readonly t: UiTokens;
  readonly state: FactorySettings;
  readonly snapshot: SimianSpaceSnapshot;
  readonly entry: RepositoryEntry;
  readonly machineLabel: string;
  readonly now: number;
}

type Stop = ProvisionStopNotice | undefined;

export function renderRepositoryCard(params: RepositoryCard): NativeElement {
  const { t, state, entry, machineLabel, now } = params;
  const { label } = registrationParts(t, state.busy);
  const prov = state.provisioning;
  const card = surface(t, {
    id: `registration-repo-${entry.id}`,
    surface: 'card',
    padding: 'md',
    gap: 'sm',
    minWidth: SPACE.s0,
  })
    .child(label(entry.repository, true))
    .child(label(`${statusOf(params)} · ${machineLabel}`))
    .child(label(`Checkout: ${entry.folder ?? 'Not chosen yet'}`));
  appendSteps(card, params);
  if (prov.isRunningLocally(entry.id) || prov.isCheckingGitHub(entry.id)) return card;

  const stop = stopOf(entry, prov.stopByRepo.get(entry.id), now);
  appendFoundFolders(card, params);
  if (entry.machine !== null && stop?.kind !== 'no-unix-shell')
    appendPathFields(card, params, stop);
  if (stop) appendStop(card, params, stop);
  return card.child(renderActions(params, stop));
}

function statusOf({ state, entry, now }: RepositoryCard): string {
  const prov = state.provisioning;
  if (prov.isCheckingGitHub(entry.id)) return 'Checking GitHub…';
  if (prov.preparing.has(entry.id)) return 'Checking before setup…';
  if (prov.isRunningLocally(entry.id)) {
    const step = prov.stepByRepo.get(entry.id);
    if (step === 'lanes') return 'Writing the lanes…';
    return step === 'added' ? 'Reading the board back from GitHub…' : 'Creating the board…';
  }
  if (entry.phase === 'creating') return 'Board state unknown';
  if (isProvisionLockActive(entry, now)) return 'Setting up board…';
  return entry.phase === 'lanes-missing'
    ? 'Board created, lanes not finished'
    : 'Added, board not created yet';
}

/** Board, Lanes, Added: shown from the first step on, and while the lanes are missing. */
function appendSteps(card: NativeElement, { state, entry }: RepositoryCard): void {
  const active = state.provisioning.stepByRepo.get(entry.id);
  const lanesMissing = entry.phase === 'lanes-missing';
  if (!(active || lanesMissing || state.provisioning.isRunningLocally(entry.id))) return;
  const current = SETUP_STEPS.findIndex(
    ({ id }) => id === (active ?? (lanesMissing ? 'lanes' : 'board')),
  );
  card.child(
    renderStepper(kitContext(), {
      id: `registration-stepper-${entry.id}`,
      ariaLabel: `Setup steps for ${entry.repository}`,
      steps: SETUP_STEPS.map(({ id, label }, idx) => ({
        id,
        label,
        status: idx < current ? 'complete' : idx === current ? 'current' : 'upcoming',
        pending: active === id,
      })),
    }),
  );
}

/** One button for each checkout and each skill folder, where the search found more than one. */
function appendFoundFolders(card: NativeElement, { t, state, entry }: RepositoryCard): void {
  const { row, action } = registrationParts(t, state.busy);
  const append = (
    id: string,
    folders: readonly string[],
    choose: (folder: string, cx: Context) => void,
  ) => {
    if (folders.length < 2) return;
    const choices = row();
    for (const [idx, folder] of folders.entries())
      choices.child(action(`${id}-${entry.id}-${idx}`, folder, (cx) => choose(folder, cx)));
    card.child(choices);
  };
  const { checkoutChoicesByRepo, skillChoicesByRepo } = state.provisioning;
  append(
    'registration-checkout',
    (checkoutChoicesByRepo.get(entry.id) ?? []).map(({ folder }) => folder),
    (folder, cx) => state.chooseRepositoryFolder(entry.id, folder, cx),
  );
  append('registration-skill-choice', skillChoicesByRepo.get(entry.id) ?? [], (folder, cx) =>
    state.chooseSkillFolder(entry.id, entry.machine, folder, cx),
  );
}

/** Fields for the checkout and the skill folder on another machine, where no folder picker reaches. */
function appendPathFields(card: NativeElement, params: RepositoryCard, stop: Stop): void {
  const { state, entry, machineLabel } = params;
  const prov = state.provisioning;
  const open = prov.editingPathByRepo.get(entry.id);
  if (
    open === 'checkout' ||
    stop?.kind === 'no-checkout' ||
    stop?.kind === 'checkout-search-timeout'
  )
    card.child(
      renderPathField(params, {
        kind: 'checkout',
        inputId: 'registration-remote-checkout',
        actionId: 'registration-save-remote-checkout',
        name: 'Checkout',
        example: entry.repository.split('/')[1] ?? 'repo',
        value: prov.checkoutDraftByRepo.get(entry.id) ?? entry.folder ?? '',
        actionLabel: 'Use folder',
        save: (cx) => state.saveRemoteCheckoutPath(entry, machineLabel, cx),
      }),
    );
  if (open === 'skill' || stop?.kind === 'no-skill')
    card.child(
      renderPathField(params, {
        kind: 'skill',
        inputId: 'registration-remote-skill',
        actionId: 'registration-save-remote-skill',
        name: 'Skill folder',
        example: 'burn-down-github-issues',
        value: prov.skillDraftByRepo.get(entry.id) ?? savedSkillDir(params),
        actionLabel: 'Use skill',
        save: (cx) => state.saveRemoteSkillPath(entry, machineLabel, cx),
      }),
    );
}

/** Nothing on the card changes the repository during a setup or the check before it. */
function isLocked({ state, entry, now }: RepositoryCard): boolean {
  return state.provisioning.preparing.has(entry.id) || isProvisionLockActive(entry, now);
}

function renderPathField(
  params: RepositoryCard,
  field: {
    readonly kind: 'checkout' | 'skill';
    readonly inputId: string;
    readonly actionId: string;
    readonly name: string;
    readonly example: string;
    readonly value: string;
    readonly actionLabel: string;
    readonly save: (cx: Context) => void;
  },
): NativeElement {
  const { t, state, entry, machineLabel } = params;
  const { row, action } = registrationParts(t, state.busy);
  const { kind, inputId, actionId, name, example, value, actionLabel, save } = field;
  const input = renderInput(
    { ...kitContext(), host: state.provisioning.pathHost },
    {
      id: `${inputId}-${entry.id}`,
      ariaLabel: `${name} path on ${machineLabel}`,
      placeholder: `/path/to/${example} on ${machineLabel}`,
      value,
      density: 'compact',
      onValueChange: (path) => state.setRemotePathDraft(entry.id, kind, path),
    },
  );
  return row()
    .child(div().flex_1().min_w(160).child(input))
    .child(action(`${actionId}-${entry.id}`, actionLabel, save, isLocked(params)));
}

function appendStop(
  card: NativeElement,
  { t, state, entry }: RepositoryCard,
  { kind, sentence, nextStep, command }: ProvisionStopNotice,
): void {
  const { action, notice } = registrationParts(t, state.busy);
  card.child(
    notice(
      `registration-repo-stop-${entry.id}`,
      kind === 'unlinked-warning' ? 'amber' : 'slate',
      `${sentence} ${nextStep}`,
    ),
  );
  if (!command) return;
  const prov = state.provisioning;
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
          .child(command),
      )
      .child(
        action(
          `registration-copy-scope-${entry.id}`,
          prov.copiedKey === copyKey ? 'Copied' : 'Copy',
          (cx) => prov.copyCommand(copyKey, command, cx),
        ),
      ),
  );
}

/** The next step of the setup first, then the folders, then Remove. */
function renderActions(params: RepositoryCard, stop: Stop): NativeElement {
  const { t, state, snapshot, entry, machineLabel } = params;
  const { row, action } = registrationParts(t, state.busy);
  const locked = isLocked(params);
  const spaceFolders = collectSpaceFolders(snapshot, entry.machine);
  const actions = row();
  const addAction = (id: string, title: string, run: (cx: Context) => void, disabled = locked) =>
    actions.child(action(`${id}-${entry.id}`, title, run, disabled));
  const noUnixShell = stop?.kind === 'no-unix-shell';

  if (
    entry.phase === 'creating' ||
    stop?.kind === 'timeout' ||
    stop?.kind === 'create-uncertain' ||
    stop?.kind === 'lock-active'
  )
    // The one button that works while another window holds the lock: it writes nothing to GitHub.
    addAction(
      'registration-check-repo',
      'Check boards',
      (cx) => state.checkRepositoryAfterTimeout(entry, cx),
      false,
    );
  else if (entry.phase === 'lanes-missing' && stop?.kind === 'board-has-cards')
    addAction('registration-add-existing', 'Add board', (cx) =>
      state.addExistingRepositoryBoard(entry, cx),
    );
  else if (entry.phase === 'lanes-missing')
    addAction('registration-finish-repo', 'Finish setup', (cx) =>
      state.finishRepositorySetup(entry, machineLabel, spaceFolders, cx),
    );
  else if (stop?.kind !== 'no-config' && !noUnixShell)
    addAction('registration-setup-repo', 'Set up board', (cx) =>
      state.prepareRepositorySetup(entry, machineLabel, spaceFolders, cx),
    );

  if (!noUnixShell && entry.machine === null) {
    addAction('registration-folder-repo', entry.folder ? 'Change folder' : 'Choose folder', (cx) =>
      state.pickRepositoryFolder(entry, cx),
    );
    if (stop?.kind === 'no-skill' || stop?.kind === 'multiple-skills')
      addAction('registration-skill-repo', 'Choose skill', (cx) =>
        state.pickSkillFolder(entry, cx),
      );
  } else if (!noUnixShell) {
    addAction('registration-folder-repo', entry.folder ? 'Change folder' : 'Enter folder', (cx) =>
      state.openRemotePathEditor(entry.id, 'checkout', entry.folder ?? '', cx),
    );
    addAction('registration-skill-repo', 'Skill path', (cx) =>
      state.openRemotePathEditor(entry.id, 'skill', savedSkillDir(params), cx),
    );
  }
  addAction('registration-remove-repo', 'Remove', (cx) => state.removeRepository(entry.id, cx));
  return actions;
}

function savedSkillDir({ state, entry }: RepositoryCard): string {
  return getSkillDirForMachine(state.provisioning.register, entry.machine) ?? '';
}

function kitContext() {
  return {
    tokens: simianSpaceTokens(),
    skin: SIMIAN_SPACE_SKIN,
    density: 'compact' as const,
    reducedMotion: true,
  };
}

/** Why a setup stands still: the stop of its last step, else what the saved entry alone tells. */
function stopOf(entry: RepositoryEntry, recorded: Stop, nowMs: number): Stop {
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
