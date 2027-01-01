import { h_flex, v_flex } from 'gpui-base';
import { div, svg } from 'gpui-kit';
import { ICONS } from '../../../model/assets.ts';
import type { IssueReading } from '../../../model/factory/issue.ts';
import { badge } from '../../../ui/badge.ts';
import { button } from '../../../ui/button.ts';
import { card } from '../../../ui/card.ts';
import { listItem } from '../../../ui/list-item.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { ICON_SIZE, SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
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
      const [icon, color] =
        check.outcome === 'failed'
          ? ([ICONS.failed, t.error] as const)
          : check.outcome === 'passed'
            ? ([ICONS.finished, t.done] as const)
            : check.outcome === 'pending'
              ? ([ICONS.waiting, t.blocked] as const)
              : ([null, t.textMuted] as const);
      panel.child(
        listItem(t, {
          kind: 'row',
          height: SPACE.s28,
          fullWidth: true,
          tooltip: `${check.name} · ${check.status}`,
          // An outcome nobody knows has no icon; its name stays in line with the others.
          leadingZone: (icon === null ? div() : svg(icon).text_color(color))
            .size(ICON_SIZE.sm)
            .flex_none(),
          titleZone: div().flex_1().min_w(SPACE.s0).truncate().child(check.name),
          trailingZone: div()
            .flex_none()
            .text_color(color)
            .child(check.status.replaceAll('_', ' ')),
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
