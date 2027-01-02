import { type InputState, v_flex } from 'gpui-base';
import { type Context, div, type NativeElement } from 'gpui-kit';
import { onPressClick, stopEvent } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { currentDrawing } from '../../../lib/simian-herdr-ui/adapter/cut-render.ts';
import {
  type AlertDialogActionDetails,
  renderAlertDialog,
} from '../../../lib/simian-herdr-ui/components/alert-dialog/alert-dialog.ts';
import { renderCard } from '../../../lib/simian-herdr-ui/components/card/card.ts';
import { renderCheckbox } from '../../../lib/simian-herdr-ui/components/checkbox/checkbox.ts';
import type { KitSkin } from '../../../lib/simian-herdr-ui/skins/contract.ts';
import { SIMIAN_SPACE_SKIN } from '../../../lib/simian-herdr-ui/skins/simian-space/skin.ts';
import { simianSpaceTokens } from '../../../lib/simian-herdr-ui/skins/tokens.ts';
import { ART, ICONS } from '../model/assets.ts';
import { parseBoardUrl, parseRepositoryAddress } from '../model/board-url.ts';
import type { SimianSpaceSnapshot } from '../model/types.ts';
import { button } from '../ui/button.ts';
import { card as surface } from '../ui/card.ts';
import { textInput } from '../ui/input.ts';
import { scrollArea } from '../ui/scroll-area.ts';
import { toggleChip } from '../ui/toggle.ts';
import { SPACE, type UiTokens } from '../ui/tokens.ts';
import { collectSpaceFolders } from './board-setup/find-checkout.ts';
import { renderRepositoryCard } from './board-setup/repository-card.ts';
import { factoryCardRows } from './factory-cards.ts';
import type { FactoryLooksRegistrationAdapter } from './factory-looks-view.ts';
import type { FactorySettings } from './factory-settings.ts';
import { renderRegisteredFactoryCard } from './registered-factory-card.ts';
import { registrationParts } from './registration-parts.ts';
import type { ConfirmButton, RepoProvisioning } from './repo-provisioning.ts';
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
  const { label, row, panel, action, notice } = registrationParts(t, state.busy);
  if (add || snapshot.mode !== 'demo') {
    const failed = state.registerState === 'failed' && !state.busy;
    if (failed)
      return panel()
        .id('registration-error')
        .child(label(state.registerNotice ?? 'Cannot read the factory register.', true))
        .child(
          label('Check data/simian-space/factories.json in this Herdr home, then read it again.'),
        )
        .child(action('registration-retry', 'Read again', (cx) => state.readAgain(cx)));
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
        footerZone: paused
          ? action('registration-open', 'Resume a factory', add)
          : action('registration-open', 'Add factory', add, false, ICONS.plus),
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
      .child(action('registration-live', 'Switch to Live', toggle));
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
        toggleChip(t, {
          id: `registration-machine-${i++}`,
          label: name,
          active: state.machine === key,
          size: 'sm',
          disabled: state.busy,
          tooltip: state.machine === key ? 'In use' : '',
          onClick: (cx) => state.select(key, cx),
        }).accessibility_label(state.machine === key ? `${name}, in use` : name),
      );
    top.child(machines);
    const controls = row()
      .child(action('registration-find', 'Find boards', (cx) => state.find(cx), !state.register))
      .child(action('registration-reload', 'Reload list', (cx) => state.load(loaderHost(cx))));
    const undo = state.undo;
    if (undo)
      controls.child(
        action('registration-undo', 'Undo removal', (cx) =>
          state.save({ kind: 'restore', ...undo }, cx),
        ),
      );
    top.child(controls);
    if (state.discoveryWarning)
      top.child(notice('registration-incomplete', 'slate', state.discoveryWarning));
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
            'registration-submit',
            state.editing ? 'Save name' : 'Add',
            (cx) => state.submit(cx, spaceFolders, readerLabel),
            state.editing ? !state.draft.trim() : !(parsedBoard || parsedRepo),
          ),
        );
      if (state.editing)
        form.child(action('registration-cancel', 'Cancel', (cx) => state.edit(null, cx)));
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
    const fileWarning = provisioning?.fileWarning;
    if (fileWarning)
      top.child(notice('registration-unreadable-repositories', 'amber', fileWarning));
    const warning = provisioning?.lastWarning;
    if (warning)
      top.child(
        notice(
          'registration-provision-warning',
          'amber',
          `${warning.sentence} ${warning.nextStep}`,
        ),
      );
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
            footerZone: action(
              `registration-add-repo-${idx}`,
              'Add',
              (cx) => state.addPendingRepository(repo, readerLabel, spaceFolders, cx),
              false,
              ICONS.plus,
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
      for (const repoEntry of repoEntries) {
        repoPanel.child(
          renderRepositoryCard({
            t,
            state,
            snapshot,
            entry: repoEntry,
            machineLabel: choices.get(repoEntry.machine) ?? repoEntry.machine ?? 'This machine',
            now,
          }),
        );
      }
      items.push(repoPanel);
    }
    const known = new Map(snapshot.factories.map((f) => [f.id, f]));
    const cards = entries.map((entry) =>
      renderRegisteredFactoryCard({
        t,
        state,
        entry,
        factory: known.get(entry.id),
        machineNames: choices,
        sky: skies?.get(entry.id),
        now,
        width,
        looks,
      }),
    );
    items.push(...factoryCardRows(t, cards, width));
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

/** The keys stay with the page while the confirmation is open; the ring shows only when it has them. */
interface ConfirmKeys {
  readonly hasKeys: boolean;
  readonly takeKeys: () => void;
}

const CONFIRM_PARTS: Readonly<Record<ConfirmButton, string>> = {
  cancel: 'registration-provision-dialog-cancel:root',
  confirm: 'registration-provision-dialog-confirm:root',
};

/** The button whose ring the last drawing of the confirmation shows. */
export function shownConfirmRing({ confirm, dialogHost }: RepoProvisioning): ConfirmButton | null {
  const shown = dialogHost.focusedPartAddress();
  if (confirm === null) return null;
  if (shown === CONFIRM_PARTS.confirm) return 'confirm';
  return shown === CONFIRM_PARTS.cancel ? 'cancel' : null;
}

/**
 * Renders the full-viewport confirm modal for board provisioning (mounted in the
 * shell's `modalZone` so the dark veil covers the whole screen below the window header
 * without a double-darkened inner strip).
 */
export function renderProvisionConfirmDialog(
  t: UiTokens,
  state: FactorySettings,
  { hasKeys, takeKeys }: ConfirmKeys,
): NativeElement | null {
  const confirm = state.provisioning?.confirm;
  if (!confirm) return null;
  state.provisioning.noteConfirmDrawing(currentDrawing());
  const { dialogHost } = state.provisioning;
  if (hasKeys) dialogHost.requestFocus(CONFIRM_PARTS[confirm.ring]);
  else if (shownConfirmRing(state.provisioning) !== null) dialogHost.clearFocus();
  const answer = (pressed: ConfirmButton, details: AlertDialogActionDetails, run: () => void) => {
    takeKeys();
    const isWaiting = pressed === 'confirm' && state.busy;
    if (state.provisioning.takesPress(pressed) && !isWaiting) run();
    else details.cancel();
  };
  // Herdr gives a pressed button the keys already when the mouse goes down.
  const onPress = (_event: unknown, cx: Context) => {
    cx.stop_propagation();
    state.provisioning.notePress(state.busy);
    takeKeys();
    cx.notify();
  };
  const { label } = registrationParts(t, state.busy);
  const exists = confirm.dryRun.exists !== null;
  const dialogEl = renderAlertDialog(
    {
      tokens: simianSpaceTokens(),
      skin: PROVISION_DIALOG_SKIN,
      host: dialogHost,
      density: 'regular',
      reducedMotion: true,
    },
    {
      id: 'registration-provision-dialog',
      open: true,
      title: exists ? 'Add existing GitHub project board?' : 'Create GitHub project board?',
      cancelLabel: 'Cancel',
      // The question stays open until the other work has ended; till then its button says what runs.
      confirmLabel: state.busy ? state.work : exists ? 'Add board' : 'Create board',
      confirmDisabled: state.busy,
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
      onCancel: (details) => answer('cancel', details, () => state.cancelRepositorySetup()),
      onConfirm: (details) => answer('confirm', details, () => state.queueConfirmedSetup()),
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
    .on_mouse_down('left', onPress)
    .on_mouse_down('right', onPress)
    .on_mouse_down('middle', onPress)
    .on_mouse_up('left', stopEvent)
    .on_mouse_up('right', stopEvent)
    .on_mouse_up('middle', stopEvent)
    .on_scroll_wheel(stopEvent)
    .child(dialogEl);
}
