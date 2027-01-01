import { h_flex, TextView, v_flex } from 'gpui-base';
import { div } from 'gpui-kit';
import { renderCheckbox } from '../../../../../lib/simian-herdr-ui/components/checkbox/checkbox.ts';
import { SIMIAN_SPACE_SKIN } from '../../../../../lib/simian-herdr-ui/skins/simian-space/skin.ts';
import { simianSpaceTokens } from '../../../../../lib/simian-herdr-ui/skins/tokens.ts';
import { ICONS } from '../../../model/assets.ts';
import type { IssueReading } from '../../../model/factory/issue.ts';
import { ISSUE_PREVIEW, issueBlocks, issueSpans } from '../../../model/factory/issue-blocks.ts';
import { button } from '../../../ui/button.ts';
import { card } from '../../../ui/card.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import type { InspectorProps } from '../types.ts';

const tokens = simianSpaceTokens();
const documents = new WeakMap<
  IssueReading,
  Map<string, { short: boolean; blocks: ReturnType<typeof issueBlocks> }>
>();

export function issueText(props: InspectorProps, reading: IssueReading, key: string, body: string) {
  const { t } = props;
  const id = `issue-${reading.cardId}-${key}`;
  const root = v_flex().id(id).w_full().gap(SPACE.s7);
  let cache = documents.get(reading);
  if (!cache) {
    cache = new Map();
    documents.set(reading, cache);
  }
  let document = cache.get(key);
  if (!document) {
    const short = body.length > ISSUE_PREVIEW;
    document = { short, blocks: issueBlocks(short ? body.slice(0, ISSUE_PREVIEW) : body) };
    cache.set(key, document);
  }
  const { short, blocks } = document;
  let counter = 0;
  const next = () => `${id}-${counter++}`;
  // Only escaped text and our formatting reach HTML. No remote image or link elements.
  const plain = (source: string, code = false) => {
    const escaped = source
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('\n', '<br>');
    const html = code
      ? escaped.replaceAll(' ', '&nbsp;')
      : escaped
          .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
          .replace(/`([^`]+)`/g, '<strong>$1</strong>');
    return TextView.html(next(), html)
      .scrollable(false)
      .selectable(true)
      .text_color(t.text)
      .text_size(TEXT_SIZE.lead)
      .w_full();
  };
  const rich = (source: string) => {
    const spans = issueSpans(source);
    if (spans.length === 1 && !spans[0]?.href) return plain(source);
    const stack = v_flex().w_full().min_w(SPACE.s0).gap(SPACE.s2);
    for (const span of spans) {
      const url = span.href;
      if (!url) {
        stack.child(plain(span.text));
        continue;
      }
      stack.child(
        props.externalUrlActionFor(url).available
          ? button(t, {
              id: next(),
              variant: 'link',
              icon: ICONS.external,
              label: span.text,
              tooltip: url,
              onClick: (cx) => props.handlers.onOpenExternalUrl(url, cx),
            }).whitespace_normal()
          : plain(url === span.text ? url : `${span.text} (${url})`),
      );
    }
    return stack;
  };
  for (const block of blocks) {
    if (block.kind === 'table') {
      const table = v_flex().w_full().gap(SPACE.s4);
      if (block.headings.length === 2 && block.rows.every((row) => row.length === 2)) {
        for (const [i, row] of [block.headings, ...block.rows].entries()) {
          const pair = h_flex()
            .w_full()
            .gap(SPACE.s8)
            .p(SPACE.s6)
            .bg(i === 0 ? t.hoverBg : t.cardBg);
          for (const value of row) pair.child(div().min_w(SPACE.s0).flex_1().child(rich(value)));
          table.child(pair);
        }
      } else {
        if (!block.rows.length) table.child(rich(block.headings.join(' · ')));
        for (const row of block.rows) {
          const record = card(t, { surface: 'card', padding: 'sm', gap: 'xs', fullWidth: true });
          for (let i = 0; i < Math.max(row.length, block.headings.length); i++) {
            record
              .child(
                div()
                  .text_color(t.textMuted)
                  .text_size(TEXT_SIZE.body)
                  .child(block.headings[i] ?? `Column ${i + 1}`),
              )
              .child(rich(row[i] ?? ''));
          }
          table.child(record);
        }
      }
      root.child(table);
    } else if (block.kind === 'item') {
      const row = h_flex()
        .items_start()
        .w_full()
        .gap(SPACE.s6)
        .pl(Math.min(4, block.indent) * SPACE.s6);
      row.child(
        block.checked === null
          ? div().flex_none().text_color(t.link).child(block.marker)
          : renderCheckbox(
              { tokens, skin: SIMIAN_SPACE_SKIN, density: 'compact', reducedMotion: true },
              { id: next(), checked: block.checked, readOnly: true },
            ),
      );
      root.child(row.child(div().flex_1().min_w(SPACE.s0).child(rich(block.text))));
    } else if (block.kind === 'quote' || block.kind === 'code') {
      root.child(
        card(t, {
          surface: 'card',
          fullWidth: true,
          padding: 'sm',
          accentBar: block.kind === 'quote',
          tone: block.kind === 'quote' ? 'cyan' : 'muted',
        }).child(block.kind === 'code' ? plain(block.text, true) : rich(block.text)),
      );
    } else if (block.kind === 'heading') {
      root.child(rich(block.text).font_semibold().text_size(TEXT_SIZE.titleSm));
    } else root.child(rich(block.text));
  }
  if (short)
    root.child(
      button(t, {
        id: `${id}-all`,
        label: 'Show all',
        onClick: (cx) => {
          cache.set(key, { short: false, blocks: issueBlocks(body) });
          cx.notify();
        },
      }),
    );
  return root;
}
