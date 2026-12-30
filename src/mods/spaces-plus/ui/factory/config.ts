import { h_flex, Input, v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { parseBoardUrl } from '../../model/board-url.ts';
import { actionButton, toggleChip } from '../parts/button.ts';
import { hairlineH, sectionEyebrow } from '../parts/chrome.ts';
import type { UiTokens } from '../theme.ts';
import type { FactoryConfigControls, FactoryViewHandlers } from './layout.ts';

/**
 * Board URL and machine selector form for live GitHub Projects v2 loading.
 * Editable input handles its own keystrokes while root shortcuts stay scoped to `focusHandle`.
 */
export function renderBoardConfigForm(
  t: UiTokens,
  controls: FactoryConfigControls,
  handlers: FactoryViewHandlers,
): NativeElement {
  const parsed = parseBoardUrl(controls.urlDraft);
  const hasDraft = controls.urlDraft.trim().length > 0;
  const isEditingExisting = controls.configuredUrl !== null;
  const isSameSavedConfig =
    parsed !== null &&
    parsed.url === controls.configuredUrl &&
    controls.machineDraft === controls.configuredMachine;
  const saveBlockedByLoad = controls.savingOrLoading && isSameSavedConfig;

  const machineChoices: (string | null)[] = [null];
  const seen = new Set<string>();
  for (const name of controls.availableMachines) {
    if (name.length > 0 && !seen.has(name)) {
      seen.add(name);
      machineChoices.push(name);
    }
  }
  if (controls.machineDraft !== null && !seen.has(controls.machineDraft)) {
    machineChoices.push(controls.machineDraft);
  }

  return v_flex()
    .w_full()
    .min_w(0)
    .gap(12)
    .child(
      v_flex()
        .gap(4)
        .child(
          div()
            .text_size(17)
            .font_semibold()
            .text_color(t.text)
            .child(isEditingExisting ? 'Factory board settings' : 'Configure factory board'),
        )
        .child(
          div()
            .w_full()
            .min_w(0)
            .whitespace_normal()
            .text_size(12.5)
            .text_color(t.textMuted)
            .child(
              'Reads a GitHub Projects v2 board with gh api graphql. Board settings and cached snapshots stay inside your Herdr home.',
            ),
        ),
    )
    .child(hairlineH(t))
    .child(
      v_flex()
        .w_full()
        .min_w(0)
        .gap(6)
        .child(sectionEyebrow(t, 'GitHub Project URL'))
        .child(
          div()
            .id('factory-board-url-box')
            .w_full()
            .h(34)
            .px(10)
            .flex()
            .items_center()
            .bg(t.cardBg)
            .border(1)
            .border_color(hasDraft && parsed === null ? t.error : t.borderStrong)
            .text_size(12.5)
            .text_color(t.text)
            .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
            .child(Input.new(controls.urlInput)),
        )
        .child(
          div()
            .w_full()
            .min_w(0)
            .whitespace_normal()
            .text_size(11.5)
            .text_color(hasDraft ? (parsed !== null ? t.working : t.error) : t.textDim)
            .child(
              !hasDraft
                ? 'Accepts https://github.com/orgs/<login>/projects/<n> or https://github.com/users/<login>/projects/<n>.'
                : parsed !== null
                  ? `Ready: ${parsed.url}`
                  : 'Enter a valid GitHub org or user project URL (orgs/<login>/projects/<n> or users/<login>/projects/<n>).',
            ),
        ),
    )
    .child(
      v_flex()
        .w_full()
        .min_w(0)
        .gap(6)
        .child(sectionEyebrow(t, 'Run gh on machine'))
        .child(
          h_flex()
            .w_full()
            .flex_wrap()
            .gap(6)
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
        ),
    )
    .child(
      h_flex()
        .w_full()
        .gap(8)
        .pt(4)
        .child(
          actionButton(t, {
            id: 'factory-config-save',
            label: saveBlockedByLoad ? 'Loading...' : 'Save & load',
            active: parsed !== null && !saveBlockedByLoad,
            disabled: parsed === null || saveBlockedByLoad,
            tooltip:
              parsed === null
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
        ),
    );
}
