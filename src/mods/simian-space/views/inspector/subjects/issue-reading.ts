import { TextView, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { onPressClick } from '../../../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import { type IssueReading, issueMarkdown } from '../../../model/factory/issue.ts';
import { button } from '../../../ui/button.ts';
import { sectionEyebrow } from '../../../ui/section.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { InspectorProps } from '../types.ts';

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
        label: 'Try again',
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
  // Disable raw HTML and turn remote images into links. Only deliberate GitHub links can leave the inspector.
  const markdown = (key: string, body: string) => {
    const links = new Map<string, string>();
    const content = issueMarkdown(body, links);
    const block = v_flex()
      .w_full()
      .gap(SPACE.s5)
      .child(
        TextView.markdown(`issue-${reading.cardId}-${key}`, content)
          .raw_html(false)
          .scrollable(false)
          .selectable(true)
          .on_link_click((url, cx) => props.handlers.onOpenExternalUrl(url, cx))
          .text_color(t.text)
          .text_size(TEXT_SIZE.lead)
          .w_full(),
      );
    let i = 0;
    for (const [url, label] of links) {
      const linkId = `issue-link-${key}-${i++}`;
      const link = div()
        .id(linkId)
        .w_full()
        .whitespace_normal()
        .text_color(t.link)
        .text_size(TEXT_SIZE.lead)
        .tooltip(url);
      if (props.externalUrlActionFor(url).available)
        onPressClick(link.cursor_pointer(), linkId, (_, cx) =>
          props.handlers.onOpenExternalUrl(url, cx),
        ).child(`↗ ${label}`);
      else link.child(url);
      block.child(link);
    }
    return block;
  };
  if (detail.labels.length) box.child(text(detail.labels.join(' · ')));
  box
    .child(sectionEyebrow(t, 'Description'))
    .child(detail.body.trim() ? markdown('description', detail.body) : text('No description.'));
  if (detail.partial) box.child(text('GitHub returned partial information.'));
  for (const pr of detail.pulls) {
    box.child(sectionEyebrow(t, `Pull request #${pr.number} · ${pr.state}`)).child(text(pr.title));
    for (const check of pr.checks.length ? pr.checks : ['No checks reported'])
      box.child(text(check));
  }
  if (detail.comments.length) box.child(sectionEyebrow(t, 'Latest comments'));
  for (const [i, c] of detail.comments.entries())
    box.child(text(`${c.author} · ${c.date}`)).child(markdown(String(i), c.body));
  return box;
}
