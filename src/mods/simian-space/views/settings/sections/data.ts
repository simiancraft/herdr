/**
 * Data section inside Settings (`views/settings/sections/data.ts`).
 *
 * Domain entity: `data` (live agent session record reading); children: `sections`
 * (the opt-in token-and-context kit switch, plain-words privacy rules, live
 * reporting coverage by reason, and the loads of Simian Space with the script memory left).
 */

import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import type { KitRenderContext } from '../../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import {
  renderSwitch,
  switchPrimitive,
} from '../../../../../lib/simian-herdr-ui/components/switch/switch.ts';
import { ICONS } from '../../../model/assets.ts';
import {
  type LoadRecord,
  lastLoadText,
  loadCountText,
  MEASURE_MEMORY_ID,
  MEASURE_MEMORY_LABEL,
  type MemoryReading,
  memoryLeftText,
} from '../../../model/format/loads.ts';
import {
  AGENT_USAGE_RETRY_SAVE_ID,
  AGENT_USAGE_SAVE_ERROR_MESSAGE,
  AGENT_USAGE_SWITCH_ID,
  AGENT_USAGE_SWITCH_LABEL,
  type AgentUsageStatusInput,
  summarizeAgentUsageCoverage,
} from '../../../model/format/usage.ts';
import type { SnapshotIndex } from '../../../model/select/snapshot-index.ts';
import type { SimianSpaceSnapshot } from '../../../model/types.ts';
import { alert } from '../../../ui/alert.ts';
import { button } from '../../../ui/button.ts';
import { displayTitle } from '../../../ui/display-title.ts';
import { panel } from '../../../ui/panel.ts';
import { scrollArea } from '../../../ui/scroll-area.ts';
import { separator } from '../../../ui/separator.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

const DATA_PAGE_MAX_W = 720;

/** Below this width beside the button, the text takes the line and the button stands under it. */
const MEMORY_TEXT_MIN_W = 200;

const CARD_OF_CONTROL: readonly (string | null)[] = [AGENT_USAGE_SWITCH_ID, MEASURE_MEMORY_ID];
export const DATA_LOADS_ROW = CARD_OF_CONTROL.indexOf(MEASURE_MEMORY_ID);

const PRIVACY_FACTS: readonly { readonly heading: string; readonly detail: string }[] = [
  {
    heading: 'What is read',
    detail:
      "Reads backwards in 256 KB blocks from the end of each running agent's own session record until the five-minute window is covered (at most 8 MB per record and 64 MB per machine, at most every 30 seconds while visible), together with the records Claude Code keeps of that session's own sub-agents if they changed within those minutes, and on return after more than 15 minutes away (at most every 15 minutes) scans up to 8 MB from the end of up to 40 own records from the last 24 hours (at most 200 MB total). While a view shows agents' past context and tokens, it reads the whole of their present session records and those of their sub-agents once, then only what was added (at most eight agents at a time, each at most every five minutes, at most 8 seconds per run).",
  },
  {
    heading: 'What is kept',
    detail:
      'Keeps context used plus five-minute read (new and cached input) and written (output) token rates in memory (marked "at least" when a limit cut a record off) with the share of the helpers, keeps the past of the agents on screen (context used, resets, token and tool call counts over time, and the pull requests of your factories that Claude Code linked to the session) in memory only, and stores 24-hour finished-turn times, durations, question timestamps, read-coverage start times, and inter-agent message times and terminal addresses in the 14-day local history record.',
  },
  {
    heading: 'Never read out',
    detail:
      'Conversation text, message lengths, prompts, file paths, and repository names never leave the filter script or reach Simian Space, its files, or its logs.',
  },
  {
    heading: 'Codex sessions',
    detail:
      "Uses the first line (up to 64 KB) of each open rollout file to tell a terminal's own record from sub-agent records, which count toward their parent's token rates and past token and tool call counts, never its context. Codex started through its shared background service holds no rollout record in its own process and stays not reported.",
  },
];

export interface SettingsDataSectionProps {
  readonly scroll?: import('gpui-base').ScrollHandle | null | undefined;
  readonly t: UiTokens;
  readonly narrowWindow: boolean;
  readonly focusedMemberId: string | null;
  readonly kitContext: KitRenderContext;
  readonly snapshot: SimianSpaceSnapshot;
  readonly index: SnapshotIndex;
  readonly usageStatus: AgentUsageStatusInput;
  readonly onToggleEnabled: (next: boolean) => void;
  readonly onRetrySave?: (cx: Context) => void;
  readonly loads: LoadRecord;
  readonly memory: MemoryReading | null;
  readonly nowMs: number;
  readonly onMeasureMemory: (cx: Context) => void;
  /** Scrolls the card with the focused control into view: 0 holds the switch, 1 the loads. */
  readonly reveal: (focusedMemberId: string | null, row: number) => void;
}

/** Renders the Settings > Data section with the opt-in usage switch, privacy summary, and coverage counts. */
export function renderSettingsDataSection(props: SettingsDataSectionProps): NativeElement {
  const { t, narrowWindow, focusedMemberId, kitContext, snapshot, index, usageStatus } = props;
  const coverage = summarizeAgentUsageCoverage(snapshot, index, usageStatus);
  props.reveal(focusedMemberId, CARD_OF_CONTROL.indexOf(focusedMemberId));

  const switchRow = h_flex()
    .w_full()
    .items_center()
    .justify_between()
    .gap(SPACE.s12)
    .child(
      // Without a host: the page itself reads this switch's keys and draws its mark. The host
      // only keeps the switch, so that a render makes none anew.
      renderSwitch(
        { ...kitContext, host: undefined },
        {
          id: AGENT_USAGE_SWITCH_ID,
          checked: usageStatus.enabled,
          label: AGENT_USAGE_SWITCH_LABEL,
          focused: focusedMemberId === AGENT_USAGE_SWITCH_ID,
          onCheckedChange: (next) => props.onToggleEnabled(next),
          instance: kitContext.host?.use(switchPrimitive, {
            id: AGENT_USAGE_SWITCH_ID,
            checked: usageStatus.enabled,
          }),
        },
      ),
    )
    .child(
      div()
        .id('settings-data-switch-state')
        .text_size(TEXT_SIZE.compact)
        .text_color(usageStatus.enabled ? t.cyan : t.textDim)
        .child(usageStatus.enabled ? 'On' : 'Off'),
    );

  const switchCardZones: NativeElement[] = [
    switchRow,
    div()
      .text_size(TEXT_SIZE.body)
      .text_color(t.textMuted)
      .whitespace_normal()
      .child(
        'Shows token rates, context usage, finished turns, and when agents messaged each other.',
      ),
  ];
  if (usageStatus.saveFailed === true) {
    switchCardZones.push(
      alert(t, {
        id: 'settings-data-save-error',
        tone: 'amber',
        variant: 'card',
        contentZone: div()
          .flex_1()
          .min_w(SPACE.s0)
          .whitespace_normal()
          .text_size(TEXT_SIZE.body)
          .text_color(t.text)
          .child(AGENT_USAGE_SAVE_ERROR_MESSAGE),
        actionZone: button(t, {
          id: AGENT_USAGE_RETRY_SAVE_ID,
          icon: ICONS.refresh,
          label: 'Retry',
          size: 'sm',
          tone: 'accent',
          focused: focusedMemberId === AGENT_USAGE_RETRY_SAVE_ID,
          onClick: (cx) => props.onRetrySave?.(cx),
        }),
      }),
    );
  }
  switchCardZones.push(
    separator(t),
    v_flex()
      .w_full()
      .gap(SPACE.s10)
      .children(PRIVACY_FACTS.map((fact) => renderPrivacyFactRow(t, fact))),
  );

  const switchCard = panel(t, {
    surface: 'dense',
    id: 'settings-data-section',
    fullWidth: true,
    padding: narrowWindow ? 'md' : 'lg',
    gap: 'md',
    itemZones: switchCardZones,
  });

  const coverageZones: NativeElement[] = [
    div()
      .id('settings-data-coverage-headline')
      .text_size(TEXT_SIZE.titleSm)
      .text_color(t.text)
      .whitespace_normal()
      .child(coverage.headline),
  ];
  if (coverage.subline !== null) {
    coverageZones.push(
      div()
        .id('settings-data-coverage-subline')
        .text_size(TEXT_SIZE.body)
        .text_color(t.textMuted)
        .whitespace_normal()
        .child(coverage.subline),
    );
  }
  if (coverage.rows.length > 0) {
    coverageZones.push(
      separator(t),
      v_flex()
        .id('settings-data-coverage-rows')
        .w_full()
        .gap(SPACE.s6)
        .children(
          coverage.rows.map((row) =>
            h_flex()
              .id(`settings-data-reason-${row.key}`)
              .w_full()
              .items_start()
              .gap(SPACE.s8)
              .child(
                div()
                  .flex_none()
                  .text_size(TEXT_SIZE.body)
                  .text_color(row.tone === 'reporting' ? t.cyan : t.textDim)
                  .child(row.tone === 'reporting' ? '●' : '○'),
              )
              .child(
                div()
                  .flex_1()
                  .min_w(SPACE.s0)
                  .whitespace_normal()
                  .text_size(TEXT_SIZE.body)
                  .text_color(row.tone === 'reporting' ? t.text : t.textMuted)
                  .child(row.label),
              ),
          ),
        ),
    );
  }

  const coverageCard = panel(t, {
    surface: 'dense',
    id: 'settings-data-coverage',
    fullWidth: true,
    padding: narrowWindow ? 'md' : 'lg',
    gap: 'sm',
    itemZones: coverageZones,
  });

  const column = v_flex()
    .w_full()
    .max_w(DATA_PAGE_MAX_W)
    .gap(SPACE.s12)
    .child(
      h_flex()
        .items_center()
        .gap(SPACE.s16)
        .py(SPACE.s12)
        .child(displayTitle('Data', 16, t.text).id('settings-data-title'))
        .child(div().h(RULE.hairline).flex_1().bg(t.borderStrong)),
    )
    .child(switchCard)
    .child(coverageCard);

  return scrollArea({
    handle: props.scroll,
    id: 'settings-data-scroll',
    fullHeight: true,
    padding: narrowWindow ? SPACE.s12 : SPACE.s24,
    gap: SPACE.s12,
    itemZones: [
      v_flex().w_full().flex_none().items_center().child(column),
      v_flex()
        .w_full()
        .flex_none()
        .items_center()
        .child(v_flex().w_full().max_w(DATA_PAGE_MAX_W).child(renderLoadsCard(props))),
    ],
  });
}

/** About this window and not about the agents, so the numbers are the real ones in Demo too. */
function renderLoadsCard(props: SettingsDataSectionProps): NativeElement {
  const { t, loads, memory, nowMs } = props;
  const line = (id: string, text: string) =>
    div()
      .id(id)
      .min_w(SPACE.s0)
      .whitespace_normal()
      .text_size(TEXT_SIZE.body)
      .text_color(t.textMuted)
      .child(text);
  return panel(t, {
    surface: 'dense',
    id: 'settings-data-loads',
    fullWidth: true,
    padding: props.narrowWindow ? 'md' : 'lg',
    gap: 'sm',
    itemZones: [
      line('settings-data-load-count', loadCountText(loads, nowMs))
        .text_size(TEXT_SIZE.titleSm)
        .text_color(t.text),
      line('settings-data-last-load', lastLoadText(loads, nowMs)),
      h_flex()
        .w_full()
        .flex_wrap()
        .items_center()
        .gap(SPACE.s12)
        .child(
          line('settings-data-memory-left', memoryLeftText(memory, nowMs))
            .flex_1()
            .flex_basis(MEMORY_TEXT_MIN_W),
        )
        .child(
          button(t, {
            id: MEASURE_MEMORY_ID,
            label: MEASURE_MEMORY_LABEL,
            size: 'sm',
            focused: props.focusedMemberId === MEASURE_MEMORY_ID,
            onClick: props.onMeasureMemory,
          }).flex_none(),
        ),
    ],
  });
}

function renderPrivacyFactRow(
  t: UiTokens,
  fact: { readonly heading: string; readonly detail: string },
): NativeElement {
  return v_flex()
    .w_full()
    .gap(SPACE.s2)
    .pl(SPACE.s10)
    .border_l(RULE.medium)
    .border_color(t.cyanMuted)
    .child(div().text_size(TEXT_SIZE.bodyLg).font_semibold().text_color(t.text).child(fact.heading))
    .child(
      div()
        .whitespace_normal()
        .text_size(TEXT_SIZE.body)
        .text_color(t.textMuted)
        .child(fact.detail),
    );
}
