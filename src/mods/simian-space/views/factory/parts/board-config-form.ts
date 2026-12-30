/**
 * Board URL and machine selector form for live GitHub Projects v2 loading.
 * Bounded strictly between the top and bottom bars: header and Save/Cancel actions
 * stay pinned while the body scrolls at short heights.
 */

import { h_flex, Input, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { parseBoardUrl } from '../../../model/board-url.ts';
import { computeBoardConfigLayout } from '../../../model/factory/layout.ts';
import { actionButton } from '../../../ui/action-button.ts';
import { sectionEyebrow } from '../../../ui/eyebrow.ts';
import { toggleChip } from '../../../ui/toggle-chip.ts';
import type { UiTokens } from '../../../ui/tokens.ts';
import { CONTROL, RULE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { FactoryConfigControls, FactoryViewHandlers } from '../layout.ts';
import { boardConfigCardLayout } from '../layout.ts';

/** Renders the bounded factory board settings form card. */
export function renderBoardConfigForm(
  t: UiTokens,
  controls: FactoryConfigControls,
  handlers: FactoryViewHandlers,
  canvasHeight: number,
): NativeElement {
  const parsed = parseBoardUrl(controls.urlDraft);
  const hasDraft = controls.urlDraft.trim().length > 0;
  const isEditingExisting = controls.configuredUrl !== null;
  const isSameSavedConfig =
    parsed !== null &&
    parsed.url === controls.configuredUrl &&
    controls.machineDraft === controls.configuredMachine;
  const saveBlockedByLoad = controls.savingOrLoading && isSameSavedConfig;
  const saveDisabled = parsed === null || saveBlockedByLoad;

  const machineChoices = collectMachineChoices(controls);
  const budget = computeBoardConfigLayout(canvasHeight);

  const headerZone = div()
    .text_size(TEXT_SIZE.titleSm)
    .font_semibold()
    .text_color(t.text)
    .truncate()
    .child(isEditingExisting ? 'Factory board settings' : 'Configure factory board');

  const bodyZone = v_flex()
    .w_full()
    .min_w(SPACE.s0)
    .gap(SPACE.s12)
    .child(
      div()
        .w_full()
        .min_w(SPACE.s0)
        .whitespace_normal()
        .text_size(TEXT_SIZE.bodyLg)
        .text_color(t.textMuted)
        .child(
          'Reads a GitHub Projects v2 board with gh api graphql. Board settings and cached snapshots stay inside your Herdr home.',
        ),
    )
    .child(renderUrlField(t, controls, hasDraft, parsed?.url ?? null))
    .child(renderMachineSelector(t, controls, machineChoices, handlers));

  const footerZone = renderConfigFooter(
    t,
    controls,
    parsed !== null,
    saveBlockedByLoad,
    saveDisabled,
    handlers,
  );

  return boardConfigCardLayout({
    t,
    budget,
    headerZone,
    bodyZone,
    footerZone,
  });
}

function collectMachineChoices(controls: FactoryConfigControls): (string | null)[] {
  const choices: (string | null)[] = [null];
  const seen = new Set<string>();
  for (const name of controls.availableMachines) {
    if (name.length > 0 && !seen.has(name)) {
      seen.add(name);
      choices.push(name);
    }
  }
  if (controls.machineDraft !== null && !seen.has(controls.machineDraft)) {
    choices.push(controls.machineDraft);
  }
  return choices;
}

function renderUrlField(
  t: UiTokens,
  controls: FactoryConfigControls,
  hasDraft: boolean,
  parsedUrl: string | null,
): NativeElement {
  return v_flex()
    .w_full()
    .min_w(SPACE.s0)
    .gap(SPACE.s6)
    .child(sectionEyebrow(t, 'GitHub Project URL'))
    .child(
      div()
        .id('factory-board-url-box')
        .w_full()
        .h(CONTROL.inputH)
        .px(SPACE.s10)
        .flex()
        .items_center()
        .bg(t.cardBg)
        .border(RULE.hairline)
        .border_color(hasDraft && parsedUrl === null ? t.error : t.borderStrong)
        .text_size(TEXT_SIZE.bodyLg)
        .text_color(t.text)
        .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
        .child(Input.new(controls.urlInput)),
    )
    .child(
      div()
        .w_full()
        .min_w(SPACE.s0)
        .whitespace_normal()
        .text_size(TEXT_SIZE.compact)
        .text_color(hasDraft ? (parsedUrl !== null ? t.working : t.error) : t.textDim)
        .child(
          !hasDraft
            ? 'Accepts https://github.com/orgs/<login>/projects/<n> or https://github.com/users/<login>/projects/<n>.'
            : parsedUrl !== null
              ? `Ready: ${parsedUrl} · Press Enter to save & load`
              : 'Enter a valid GitHub org or user project URL (orgs/<login>/projects/<n> or users/<login>/projects/<n>).',
        ),
    );
}

function renderMachineSelector(
  t: UiTokens,
  controls: FactoryConfigControls,
  machineChoices: readonly (string | null)[],
  handlers: FactoryViewHandlers,
): NativeElement {
  return v_flex()
    .w_full()
    .min_w(SPACE.s0)
    .gap(SPACE.s6)
    .child(sectionEyebrow(t, 'Run gh on machine'))
    .child(
      h_flex()
        .w_full()
        .flex_wrap()
        .gap(SPACE.s6)
        .children(
          machineChoices.map((machine) =>
            toggleChip(t, {
              id: `factory-cfg-machine-${machine ?? 'local'}`,
              label: machine ?? 'This machine',
              active: controls.machineDraft === machine,
              compact: true,
              onClick: (cx) => handlers.onSelectConfigMachine(machine, cx),
            }),
          ),
        ),
    );
}

function renderConfigFooter(
  t: UiTokens,
  controls: FactoryConfigControls,
  hasValidUrl: boolean,
  saveBlockedByLoad: boolean,
  saveDisabled: boolean,
  handlers: FactoryViewHandlers,
): NativeElement {
  return h_flex()
    .w_full()
    .items_center()
    .gap(SPACE.s8)
    .child(
      actionButton(t, {
        id: 'factory-config-save',
        label: saveBlockedByLoad ? 'Loading...' : 'Save & load',
        active: !saveDisabled,
        disabled: saveDisabled,
        tooltip: !hasValidUrl
          ? 'Enter a valid GitHub org or user project URL first'
          : `Save board and run gh on ${controls.machineDraft ?? 'this machine'}`,
        onClick: (cx) => handlers.onSaveBoardConfig(cx),
      }),
    )
    .when(controls.canCancel, (el) =>
      el.child(
        actionButton(t, {
          id: 'factory-config-cancel',
          label: 'Cancel',
          onClick: (cx) => handlers.onCancelBoardConfig(cx),
        }),
      ),
    );
}
