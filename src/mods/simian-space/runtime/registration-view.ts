import { h_flex, type InputState, v_flex } from 'gpui-base';
import { type Context, div, image, type NativeElement } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { renderAlertDialog } from '../../../lib/simian-herdr-ui/components/alert-dialog/alert-dialog.ts';
import { renderCard } from '../../../lib/simian-herdr-ui/components/card/card.ts';
import { renderCheckbox } from '../../../lib/simian-herdr-ui/components/checkbox/checkbox.ts';
import { renderInput } from '../../../lib/simian-herdr-ui/components/input/input.ts';
import {
  renderStepper,
  type StepperStepStatus,
} from '../../../lib/simian-herdr-ui/components/stepper/stepper.ts';
import type { KitSkin } from '../../../lib/simian-herdr-ui/skins/contract.ts';
import { SIMIAN_SPACE_SKIN } from '../../../lib/simian-herdr-ui/skins/simian-space/skin.ts';
import { simianSpaceTokens } from '../../../lib/simian-herdr-ui/skins/tokens.ts';
import { getSkillDirForMachine } from '../io/repository-register.ts';
import { ART } from '../model/assets.ts';
import { parseBoardUrl, parseRepositoryAddress } from '../model/board-url.ts';
import { formatAgeAgo } from '../model/format/time.ts';
import {
  isProvisionLockActive,
  isProvisionLockBroken,
  type RepositoryEntry,
} from '../model/provisioning.ts';
import type { SimianSpaceSnapshot } from '../model/types.ts';
import { alert } from '../ui/alert.ts';
import { button } from '../ui/button.ts';
import { card as surface } from '../ui/card.ts';
import { textInput } from '../ui/input.ts';
import { scrollArea } from '../ui/scroll-area.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../ui/tokens.ts';
import {
  type FactoryLooksRegistrationAdapter,
  renderSettingsPictureThumb,
} from './factory-looks-view.ts';
import type { FactorySettings } from './factory-settings.ts';
import { loaderHost } from './snapshot-store.ts';

export function renderRegistration(
  t: UiTokens,
  state: FactorySettings,
  snapshot: SimianSpaceSnapshot,
  input: InputState | null,
  skies: ReadonlyMap<string, string> | undefined,
  toggle: (cx: Context) => void,
  now: number,
  add?: (cx: Context) => void,
  width = 0,
  scroll?: import('gpui-base').ScrollHandle | null,
  looks?: FactoryLooksRegistrationAdapter,
) {
  const label = (s: string, strong = false) =>
    div()
      .text_size(strong ? TEXT_SIZE.titleSm : TEXT_SIZE.body)
      .text_color(strong ? t.text : t.textMuted)
      .whitespace_normal()
      .child(s);
  const row = () => h_flex().w_full().flex_wrap().items_center().gap(SPACE.s8);
  const panel = () =>
    v_flex()
      .w_full()
      .flex_none()
      .border(RULE.hairline)
      .border_color(t.borderStrong)
      .bg(t.panelDenseBg)
      .p(SPACE.s12)
      .gap(SPACE.s8);
  const action = (id: string, title: string, onClick: (cx: Context) => void, disabled = false) =>
    button(t, {
      variant: 'compact',
      id: `registration-${id}`,
      label: title,
      size: 'md',
      tone: 'default',
      disabled: disabled || state.busy,
      onClick,
    });
  if (add || snapshot.mode !== 'demo') {
    const failed = state.registerState === 'failed' && !state.busy;
    if (failed)
      return panel()
        .id('registration-error')
        .child(label(state.registerNotice ?? 'Cannot read the factory register.', true))
        .child(
          label('Check data/simian-space/factories.json in this Herdr home, then read it again.'),
        )
        .child(action('retry', 'Read again', (cx) => state.readAgain(cx)));
    if (add ? state.registerState === 'pending' : !state.register)
      return panel().id('registration-pending').child(label('Reading registered factories…'));
  }
  if (add) {
    const paused = state.allPaused;
    const card = renderCard(
      { skin: SIMIAN_SPACE_SKIN, tokens: simianSpaceTokens() },
      {
        id: 'registration-welcome',
        title: paused ? 'All factories are paused' : 'Your first factory',
        artSrc: ART.galaxy,
        bodyZone: label(
          paused
            ? 'In Settings, choose More › Resume on a paused factory.'
            : 'A factory reads a GitHub Projects board; Simian Space only writes when you press Create board in Settings.',
        ),
        footerZone: action('open', paused ? 'Resume a factory' : '+ Add factory', add),
      },
    );
    return scrollArea({
      id: 'registered-factories',
      fill: true,
      padding: SPACE.s16,
      align: 'center',
      itemZones: [v_flex().w_full().max_w(480).flex_none().child(card)],
    });
  }
  const entries = state.register?.entries ?? [];
  const items: NativeElement[] = [];
  const top = panel().child(label('Factories', true));
  items.push(top);
  if (snapshot.mode === 'demo') {
    top
      .child(label('Demo uses fictional boards. Switch to Live to manage this home’s factories.'))
      .child(action('live', 'Switch to Live', toggle));
    looks?.appendDemoCards(t, items, snapshot, skies, now, width);
  } else if (input) {
    const machines = row().child(label('Read on'));
    const choices = new Map<string | null, string>([[null, 'This machine']]);
    for (const m of snapshot.machines) if (m.machineKey) choices.set(m.machineKey, m.displayName);
    if (state.machine && !choices.has(state.machine)) choices.set(state.machine, state.machine);
    let i = 0;
    const readerLabel = choices.get(state.machine) ?? state.machine ?? 'This machine';
    for (const [key, name] of choices)
      machines.child(
        action(`machine-${i++}`, state.machine === key ? `✓ ${name}` : name, (cx) =>
          state.select(key, cx),
        ),
      );
    top.child(machines);
    const controls = row()
      .child(action('find', 'Find boards', (cx) => state.find(cx), !state.register))
      .child(action('reload', 'Reload list', (cx) => state.load(loaderHost(cx))));
    const undo = state.undo;
    if (undo)
      controls.child(
        action('undo', 'Undo removal', (cx) => state.save({ kind: 'restore', ...undo }, cx)),
      );
    top.child(controls);
    if (state.discoveryWarning)
      top.child(
        alert(t, {
          id: 'registration-incomplete',
          variant: 'strip',
          tone: 'slate',
          titleZone: label(state.discoveryWarning).flex_1().min_w(SPACE.s0),
        }),
      );
    if (state.message) top.child(label(state.message));
    const spaceFolders = collectSpaceFolders(snapshot, state.machine);
    if (state.register) {
      const parsedBoard = parseBoardUrl(state.draft);
      const parsedRepo = parsedBoard ? null : parseRepositoryAddress(state.draft);
      const form = row()
        .child(
          div()
            .flex_1()
            .min_w(150)
            .child(
              textInput(t, {
                id: 'registration-field',
                state: input,
                size: 'md',
                variant: 'plain',
                stopMouseDown: true,
              }),
            ),
        )
        .child(
          action(
            'submit',
            state.editing ? 'Save name' : 'Add',
            (cx) => state.submit(cx, spaceFolders, readerLabel),
            state.editing ? !state.draft.trim() : !(parsedBoard || parsedRepo),
          ),
        );
      if (state.editing) form.child(action('cancel', 'Cancel', (cx) => state.edit(null, cx)));
      top
        .child(
          label(
            state.editing
              ? 'Factory name'
              : 'Or paste a GitHub project address or repository (owner/repo)',
          ),
        )
        .child(form);
    }
    const provisioning = state.provisioning;
    if (provisioning?.lastWarning) {
      top.child(
        alert(t, {
          id: 'registration-provision-warning',
          variant: 'strip',
          tone: 'amber',
          titleZone: label(
            `${provisioning.lastWarning.sentence} ${provisioning.lastWarning.nextStep}`,
          )
            .flex_1()
            .min_w(SPACE.s0),
        }),
      );
    }
    if (state.found.length) {
      const selected = state.found.filter((b) => b.checked);
      const picks = panel().child(label('Found boards', true));
      const cards = row();
      const context = {
        tokens: simianSpaceTokens(),
        skin: SIMIAN_SPACE_SKIN,
        density: 'regular' as const,
        reducedMotion: true,
      };
      for (const [idx, b] of state.found.entries()) {
        const id = `registration-pick-${idx}`;
        const pick = surface(t, {
          layout: 'row',
          align: 'center',
          fullWidth: false,
          surface: 'card',
          padding: 'compact',
          gap: 'sm',
          selected: b.checked,
          tone: b.checked ? 'cyan' : 'neutral',
          disabled: state.busy,
          headerZone: renderCheckbox(context, {
            id: `registration-checkmark-${idx}`,
            checked: b.checked,
            readOnly: true,
          }),
          contentZone: v_flex()
            .flex_1()
            .min_w(SPACE.s0)
            .gap(SPACE.s4)
            .child(label(b.name, true))
            .child(label(b.otherOperator ? `${b.owner} · Board of ${b.otherOperator}` : b.owner)),
        })
          .relative()
          .py(SPACE.s8)
          .w(Math.min(310, Math.max(210, width - 64)))
          .flex_none();
        // The marker is read-only. The whole card is one hit target, including the marker.
        if (!state.busy)
          pick.child(
            onPressClick(
              div().absolute().inset_0().id(id).role('button').cursor_pointer().tooltip(b.url),
              id,
              (_, cx) => {
                b.checked = !b.checked;
                cx.notify();
              },
            ),
          );
        cards.child(pick);
      }
      picks.child(cards);
      if (selected.length > 0) {
        picks.child(
          button(t, {
            id: 'registration-batch',
            tone: 'accent',
            label: `Add selected (${selected.length})`,
            disabled: state.busy,
            onClick: (cx) =>
              state.save(
                {
                  kind: 'batch',
                  boards: selected.map((b) => ({
                    name: b.name,
                    url: b.url,
                    machine: state.machine,
                  })),
                },
                cx,
              ),
          }).h(36),
        );
      }
      items.push(picks);
    }
    const pendingRepos = state.pendingRepos ?? [];
    if (pendingRepos.length) {
      const pendingPanel = panel()
        .id('registration-discovered-repos')
        .child(label('Configured repositories without an open board', true))
        .child(
          label('Add a repository below, then press Set up board to preview and create its board.'),
        );
      const repoRow = row();
      for (const [idx, repo] of pendingRepos.entries()) {
        repoRow.child(
          surface(t, {
            id: `registration-discovered-repo-${idx}`,
            layout: 'row',
            align: 'center',
            fullWidth: false,
            surface: 'card',
            padding: 'compact',
            gap: 'sm',
            contentZone: label(repo.repository, true),
            footerZone: action(`add-repo-${idx}`, '+ Add', (cx) =>
              state.addPendingRepository(repo, readerLabel, spaceFolders, cx),
            ),
          })
            .tooltip(repo.url ?? repo.repository)
            .flex_none(),
        );
      }
      pendingPanel.child(repoRow);
      items.push(pendingPanel);
    }
    const repoEntries = provisioning?.entries ?? [];
    if (repoEntries.length) {
      const repoPanel = panel().id('registration-repositories').child(label('Repositories', true));
      const kitCtx = {
        tokens: simianSpaceTokens(),
        skin: SIMIAN_SPACE_SKIN,
        density: 'compact' as const,
        reducedMotion: true,
      };
      for (const repoEntry of repoEntries) {
        repoPanel.child(
          renderRepositoryCard({
            t,
            state,
            snapshot,
            entry: repoEntry,
            machineLabel: choices.get(repoEntry.machine) ?? repoEntry.machine ?? 'This machine',
            now,
            kitCtx,
            label,
            row,
            action,
          }),
        );
      }
      items.push(repoPanel);
    }
    const known = new Map(snapshot.factories.map((f) => [f.id, f]));
    const columns = width >= 2 * 360 + 3 * SPACE.s12 ? 2 : 1;
    let group = h_flex();
    for (const [index, entry] of entries.entries()) {
      if (index % columns === 0) {
        group = h_flex().w_full().flex_none().items_start().gap(SPACE.s12);
        items.push(group);
      }

      const { id, name, paused, machine } = entry;
      const f = known.get(id);
      const card = surface(t, {
        id: `registration-board-${id}`,
        surface: 'dense',
        padding: 'md',
        gap: 'sm',
        minWidth: SPACE.s0,
      }).flex_1();
      const title = h_flex().w_full().items_center().gap(SPACE.s8);
      const look = looks?.lookFor(id);
      const path = look?.picture.kind === 'file' ? look.picture.path : skies?.get(id);
      title.child(
        looks
          ? renderSettingsPictureThumb(t, path)
          : (path ? image(path) : div().bg(t.cardBg)).w(88).h(52).flex_none(),
      );
      const cached = state.lastRead.get(id);
      const time = f?.refreshedAtMs || cached?.time;
      const age = time ? formatAgeAgo(time, now) : null;
      const status = paused
        ? 'Paused'
        : f?.staleError
          ? 'Could not read'
          : age
            ? `Read ${age}`
            : 'Not read';
      const rawName = label(name, true);
      const nameNode = looks ? looks.styleName(rawName, id) : rawName;
      title.child(
        v_flex()
          .min_w(SPACE.s0)
          .flex_1()
          .items_start()
          .gap(SPACE.s4)
          .child(nameNode)
          .child(label(`${choices.get(machine) ?? machine} · ${status}`)),
      );
      card.child(title.tooltip(entry.url));
      looks?.decorateCard(t, card, id);
      const repos = (f?.summary ?? cached?.counts)?.repositories;
      if (repos?.length) card.child(label(repos.join(' · ')));
      const open = state.menu === id;
      const tools = row()
        .child(action(`check-${id}`, 'Check now', (cx) => state.check(entry, cx), !!paused))
        .child(div().flex_1())
        .child(
          action(`more-${id}`, open ? 'Close ▴' : 'More ▾', (cx) => {
            state.menu = open ? null : id;
            cx.notify();
          }),
        );
      card.child(tools);
      if (open) {
        const menu = v_flex()
          .id(`registration-menu-${id}`)
          .role('menu')
          .w_full()
          .gap(SPACE.s4)
          .bg(t.panelDenseBg);
        const command = (key: string, text: string, run: (cx: Context) => void) =>
          button(t, {
            id: `registration-${key}-${id}`,
            label: text,
            tone: key === 'remove' ? 'danger' : 'quiet',
            align: 'start',
            disabled: state.busy,
            onClick: (cx) => {
              state.menu = null;
              run(cx);
            },
          })
            .w_full()
            .role('menu_item');
        menu
          .child(
            command('pause', paused ? 'Resume' : 'Pause', (cx) =>
              state.save({ kind: 'pause', id, paused: !paused }, cx),
            ),
          )
          .child(command('rename', 'Rename', (cx) => state.edit(entry, cx)));
        if (looks) menu.child(command('looks', 'Looks', (cx) => looks.toggleEditor(id, cx)));
        if (machine !== state.machine)
          menu.child(
            command('move', `Use ${choices.get(state.machine) ?? 'chosen machine'}`, (cx) =>
              state.save({ kind: 'machine', machine: state.machine, id }, cx),
            ),
          );
        menu.child(command('remove', 'Remove', (cx) => state.save({ kind: 'remove', id }, cx)));
        card.child(menu);
      }
      const editor = looks?.renderEditor(t, id, width);
      if (editor) card.child(editor);
      group.child(card);
    }
    if (entries.length % columns)
      group.child(div().flex_1().p(SPACE.s12).border(RULE.hairline).border_color(t.transparent));
  }
  return scrollArea({
    handle: scroll,
    id: 'registered-factories',
    fill: true,
    padding: SPACE.s12,
    gap: SPACE.s12,
    itemZones: items,
  });
}

const PROVISION_DIALOG_SKIN: KitSkin = {
  ...SIMIAN_SPACE_SKIN,
  components: {
    ...SIMIAN_SPACE_SKIN.components,
    dialog: (t) => {
      const base = SIMIAN_SPACE_SKIN.components.dialog?.(t) ?? {};
      return {
        ...base,
        veil: {
          ...base.veil,
          base: {
            ...base.veil?.base,
            bg: undefined,
            padding: t.space.s0,
          },
          densities: {
            compact: { padding: t.space.s0 },
            regular: { padding: t.space.s0 },
          },
        },
      };
    },
  },
};

/**
 * Renders the full-viewport confirm modal for board provisioning (mounted in the
 * shell's `modalZone` so the dark veil covers the whole screen below the window header
 * without a double-darkened inner strip).
 */
export function renderProvisionConfirmDialog(
  t: UiTokens,
  state: FactorySettings,
): NativeElement | null {
  const confirm = state.provisioning?.confirm;
  if (!confirm) return null;
  const label = (s: string, strong = false) =>
    div()
      .text_size(strong ? TEXT_SIZE.titleSm : TEXT_SIZE.body)
      .text_color(strong ? t.text : t.textMuted)
      .whitespace_normal()
      .child(s);
  const exists = confirm.dryRun.exists !== null;
  const dialogEl = renderAlertDialog(
    {
      tokens: simianSpaceTokens(),
      skin: PROVISION_DIALOG_SKIN,
      host: state.provisioning.dialogHost,
      density: 'regular',
      reducedMotion: true,
    },
    {
      id: 'registration-provision-dialog',
      open: true,
      title: exists ? 'Add existing GitHub project board?' : 'Create GitHub project board?',
      cancelLabel: 'Cancel',
      confirmLabel: exists ? 'Add board' : 'Create board',
      tone: 'accent',
      bodyZone: v_flex()
        .gap(SPACE.s6)
        .child(label(`Board: ${confirm.dryRun.title}`, true))
        .child(
          label(
            `Owner: ${confirm.dryRun.owner} · Repository: ${confirm.dryRun.repo}${confirm.dryRun.operator ? ` · GitHub login: ${confirm.dryRun.operator}` : ''}`,
          ),
        )
        .child(label(`Checkout: ${confirm.folder} · Machine: ${confirm.machineLabel}`))
        .child(
          label(
            exists
              ? 'This open board already exists on GitHub. Simian Space will not create a second board or rewrite its lanes; it will read the board back and register it as a factory.'
              : 'The skill scripts will create this board, write the 37 lanes and Phase field, and write a small pointer file (runs/board.json) in the run folder named by the config beside the checkout. The board starts EMPTY and no agent is started.',
          ),
        ),
      onOpenChange: (open) => {
        if (!open) state.cancelRepositorySetup();
      },
      onCancel: () => {
        state.cancelRepositorySetup();
      },
      onConfirm: () => {
        state.queueConfirmedSetup();
      },
    },
  );
  return div()
    .id('registration-provision-overlay')
    .absolute()
    .inset_0()
    .bg(t.dialogVeil)
    .flex()
    .items_center()
    .justify_center()
    .p(SPACE.s16)
    .on_mouse_down('left', stopModalPointer)
    .on_mouse_down('right', stopModalPointer)
    .on_mouse_down('middle', stopModalPointer)
    .on_mouse_up('left', stopModalPointer)
    .on_mouse_up('right', stopModalPointer)
    .on_mouse_up('middle', stopModalPointer)
    .on_scroll_wheel(stopModalPointer)
    .child(dialogEl);
}

function stopModalPointer(_event: unknown, cx: Context): void {
  cx.stop_propagation();
}

function collectSpaceFolders(snapshot: SimianSpaceSnapshot, machine: string | null): string[] {
  const machineKeyById = new Map<string, string | null>();
  for (const m of snapshot.machines) machineKeyById.set(m.id, m.machineKey);
  const folders: string[] = [];
  for (const sys of snapshot.systems) {
    if (!sys.folder) continue;
    const sysMachineKey = machineKeyById.get(sys.machineId) ?? null;
    if (sysMachineKey === machine) folders.push(sys.folder);
  }
  return folders;
}

function renderRepositoryCard(params: {
  readonly t: UiTokens;
  readonly state: FactorySettings;
  readonly snapshot: SimianSpaceSnapshot;
  readonly entry: RepositoryEntry;
  readonly machineLabel: string;
  readonly now: number;
  readonly kitCtx: {
    readonly tokens: ReturnType<typeof simianSpaceTokens>;
    readonly skin: typeof SIMIAN_SPACE_SKIN;
    readonly density: 'compact';
    readonly reducedMotion: boolean;
  };
  readonly label: (s: string, strong?: boolean) => NativeElement;
  readonly row: () => NativeElement;
  readonly action: (
    id: string,
    title: string,
    onClick: (cx: Context) => void,
    disabled?: boolean,
  ) => NativeElement;
}): NativeElement {
  const { t, state, snapshot, entry, machineLabel, now, kitCtx, label, row, action } = params;
  const prov = state.provisioning;
  const activeLock = isProvisionLockActive(entry, now);
  const brokenLock = isProvisionLockBroken(entry, now);
  const runningLocally = prov.isRunningLocally(entry.id);
  const checkingGitHub = prov.isCheckingGitHub(entry.id);
  const activeStep = prov.stepByRepo.get(entry.id);
  const rawStop = prov.stopByRepo.get(entry.id);
  const effectiveStop =
    entry.folder &&
    (rawStop?.kind === 'no-checkout' ||
      rawStop?.kind === 'checkout-search-timeout' ||
      rawStop?.kind === 'multiple-checkouts')
      ? undefined
      : rawStop;
  const quiet = runningLocally || checkingGitHub;
  const stop = quiet
    ? undefined
    : (effectiveStop ??
      (entry.phase === 'creating'
        ? brokenLock
          ? {
              kind: 'timeout' as const,
              sentence: 'It is unknown whether the board was created.',
              nextStep: 'Press Check boards to read GitHub before trying again.',
            }
          : activeLock
            ? undefined
            : {
                kind: 'create-uncertain' as const,
                sentence:
                  'Board creation stopped before finishing, so it is unknown whether the board was created.',
                nextStep: 'Press Check boards to read GitHub before trying again.',
              }
        : entry.phase === 'lanes-missing'
          ? {
              kind: 'lanes-missing' as const,
              sentence: 'The board was created, but writing its lanes did not finish.',
              nextStep:
                'Press Finish setup to write the lanes safely (only while the board has no cards).',
            }
          : undefined));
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
