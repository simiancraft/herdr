import { h_flex, v_flex } from 'gpui-base';
import type { Color, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { ICONS } from '../../../model/assets.ts';
import {
  checkTip,
  checkWord,
  type IssueCheck,
  type IssueReading,
} from '../../../model/factory/issue.ts';
import { badge } from '../../../ui/badge.ts';
import { button } from '../../../ui/button.ts';
import { card } from '../../../ui/card.ts';
import { iconDisc } from '../../../ui/icon-disc.ts';
import { listItem } from '../../../ui/list-item.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { ICON_SIZE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';
import type { InspectorProps } from '../types.ts';
import { issueText } from './issue-text.ts';

export function renderIssueReading(props: InspectorProps, reading: IssueReading) {
  const { t } = props;
  const box = v_flex()
    .text_color(t.text)
    .text_size(TEXT_SIZE.lead)
    .w_full()
    .min_w(SPACE.s0)
    .gap(SPACE.s8);
  const text = (s: string) =>
    div().text_color(t.textMuted).text_size(TEXT_SIZE.body).whitespace_normal().child(s);
  if (reading.kind === 'loading') return box.child(text('Reading issue…'));
  if (reading.kind !== 'ready')
    return box.child(text('Could not read this issue.')).child(
      button(t, {
        id: 'issue-retry',
        variant: 'compact',
        icon: ICONS.refresh,
        label: 'Retry',
        onClick: (cx) =>
          props.handlers.onSelectIssue(
            reading.factoryId,
            reading.cardId,
            props.selection.kind === 'card' ? props.selection.fromStationId : null,
            cx,
          ),
      }),
    );
  const { detail } = reading;
  const markdown = (key: string, body: string) => issueText(props, reading, key, body);
  if (detail.labels.length) {
    const tags = h_flex().w_full().flex_wrap().gap(SPACE.s5);
    for (const label of detail.labels)
      tags.child(badge(t, { label, variant: 'chip', tone: 'cyan' }));
    box.child(tags);
  }
  box
    .child(sectionEyebrow(t, 'Description'))
    .child(detail.body.trim() ? markdown('description', detail.body) : text('No description.'));
  if (detail.partial) box.child(text('GitHub returned partial information.'));
  for (const pr of detail.pulls) {
    const panel = card(t, { surface: 'card', padding: 'md', gap: 'xs', fullWidth: true }).child(
      h_flex()
        .items_center()
        .gap(SPACE.s6)
        .w_full()
        .child(
          div().flex_1().min_w(SPACE.s0).whitespace_normal().child(`#${pr.number} ${pr.title}`),
        )
        .child(badge(t, { label: pr.state, tone: 'muted', variant: 'outline', flexNone: true })),
    );
    for (const check of pr.checks) {
      const { sign, color } = checkLook(t, check.outcome);
      panel.child(
        listItem(t, {
          kind: 'row',
          height: SPACE.s28,
          fullWidth: true,
          tooltip: checkTip(check),
          leadingZone: sign,
          titleZone: div().flex_1().min_w(SPACE.s0).truncate().child(check.name),
          trailingZone: div().flex_none().text_color(color).child(checkWord(check.status)),
        }),
      );
    }
    box.child(panel);
  }
  if (detail.comments.length) box.child(sectionEyebrow(t, 'Latest comments'));
  for (const [i, c] of detail.comments.entries())
    box.child(text(`${c.author} · ${c.date}`)).child(markdown(String(i), c.body));
  return box;
}

/** The widest sign; the others get a margin, so that all names start in one line. */
const SIGN_W = 16;

/**
 * Only a failed check is red, on a filled disc: there is something for the person. A pending one
 * runs by itself, so it has the line and the color of an agent that works. A required action holds
 * the pull request up, but GitHub does not say for whom it is: a line in the color of text. One that
 * waits for a rule may need a person or not, so it has its word alone, like a check that says
 * nothing to act on.
 */
function checkLook(t: UiTokens, outcome: IssueCheck['outcome']) {
  const line = (icon: string, color: Color): { sign: NativeElement; color: Color } => ({
    sign: svg(icon).size(ICON_SIZE.sm).mx(SPACE.s1).flex_none().text_color(color),
    color,
  });
  switch (outcome) {
    case 'failed':
      return {
        sign: iconDisc({ icon: ICONS.failed, side: SIGN_W, fill: t.error, ink: t.onAccent }),
        color: t.error,
      };
    case 'passed':
      return line(ICONS.finished, t.done);
    case 'pending':
      return line(ICONS.working, t.working);
    case 'action':
      return line(ICONS.attention, t.text);
    case 'waiting':
    case 'unknown':
      // The name stays in line with the others.
      return { sign: div().w(SIGN_W).flex_none(), color: t.textMuted };
  }
}
