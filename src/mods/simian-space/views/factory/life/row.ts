/** The row of factories: the way to the next one, and the fold of everything below it. */

import { h_flex, v_flex } from 'gpui-base';
import { div, type NativeElement } from 'gpui-kit';
import { renderCarousel } from '../../../../../lib/simian-herdr-ui/components/carousel/carousel.ts';
import { ICONS } from '../../../model/assets.ts';
import { DAY_MS, historyStart, keptOf, type LifeSubject } from '../../../model/factory/life.ts';
import { button } from '../../../ui/button.ts';
import { SPACE, TEXT_SIZE } from '../../../ui/tokens.ts';
import { inkOf } from './marks.ts';
import type { LifeProps } from './types.ts';
import { sinceWords } from './words.ts';

/** Below this width the name stands under the picture. */
const NARROW_W = 720;
const FOLD_W = 28;
const WIDE_SLIDE = { width: 220, mediaWidth: 56, mediaHeight: 40 };
const NARROW_SLIDE = { width: 96, mediaWidth: 94, mediaHeight: 40 };

/** How tall the row stands, so that the station canvas below can be given the rest. */
export function lifeRowHeight(width: number): number {
  return width < NARROW_W ? 104 : 58;
}

export function renderLifeRow(
  props: LifeProps,
  pictures: ReadonlyMap<string, string> | undefined,
  /** False until the records have been counted once: no age is claimed. */
  counted: boolean,
): NativeElement {
  const { t, subjects, openedId, handlers, folded, width } = props;
  const narrow = width < NARROW_W;
  const opened = subjects.findIndex((subject) => subject.id === openedId);
  const carousel = renderCarousel(
    { ...props.kit, canvasWidth: width },
    {
      id: 'factory-life-row',
      label: 'Factories',
      index: Math.max(0, opened),
      onIndexChange: (index) => {
        const subject = subjects[index];
        if (subject !== undefined) handlers.openFactory(subject.id);
      },
      slideSize: narrow ? NARROW_SLIDE : WIDE_SLIDE,
      captionPlacement: narrow ? 'below' : 'beside',
      showPosition: false,
      previousLabel: 'Previous factory',
      nextLabel: 'Next factory',
      density: 'compact',
      items: subjects.map((subject) => {
        const ink = inkOf(props.looks.get(subject.id));
        const age = counted ? ageWords(subject, props.nowMs) : '…';
        return {
          id: subject.id,
          caption: subject.name,
          src: pictures?.get(subject.id) ?? null,
          unavailableLabel: ink.glyph,
          ariaLabel: `${subject.name}, ${age}`,
          tooltip: `${subject.name} · ${age}`,
          captionZone: v_flex()
            .w_full()
            .min_w(SPACE.s0)
            .child(
              h_flex()
                .w_full()
                .min_w(SPACE.s0)
                .gap(SPACE.s4)
                .items_center()
                .text_size(TEXT_SIZE.compact)
                .text_color(ink.color)
                .child(div().flex_none().child(ink.glyph))
                .child(div().min_w(SPACE.s0).truncate().child(subject.name)),
            )
            .child(div().text_size(TEXT_SIZE.caption).text_color(t.textMuted).child(age)),
        };
      }),
    },
  );
  return h_flex()
    .id('factory-life-row-band')
    .w_full()
    .h(lifeRowHeight(width))
    .flex_none()
    .items_center()
    .gap(SPACE.s6)
    .px(SPACE.s12)
    .bg(t.panelDenseBg)
    .child(div().flex_1().min_w(SPACE.s0).child(carousel))
    .child(
      button(t, {
        id: 'factory-life-fold',
        variant: 'bare-icon',
        icon: folded ? ICONS.chevronDown : ICONS.chevronUp,
        tooltip: folded ? 'Show the score' : 'Hide the score',
        onClick: (cx) => handlers.onFold(cx),
      })
        .w(FOLD_W)
        .flex_none(),
    );
}

function ageWords(subject: LifeSubject, nowMs: number): string {
  const since = sinceWords(subject.state);
  if (since !== null) return since;
  const kept = keptOf(subject.state);
  const start = kept === null ? null : historyStart(kept);
  if (start !== null) return `${Math.max(0, Math.floor((nowMs - start) / DAY_MS))}d`;
  const { kind } = subject.state;
  return kind === 'ready' || kind === 'stale' ? 'no record' : kind.replace('-', ' ');
}
