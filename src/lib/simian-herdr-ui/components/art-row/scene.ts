/**
 * Kitchen-sink catalogue scenes for `art-row`: what goes from one place to another with a small
 * picture at both ends, the same in a narrow window, and news with a picture over the full height.
 */

import { v_flex } from 'gpui-base';
import { image, type NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { type ArtRowEnd, renderArtRow } from './art-row.ts';

const ART = 'mods/simian-space/';
const INSET = 36;
const FILL = 112;
const NARROW = 330;

export const ART_ROW_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'art-row',
  title: 'Art Row',
  category: 'basics',
  summary: 'Tell one thing that happened, with its picture, and where it went.',
  parts: [
    'root',
    'row',
    'edge',
    'start',
    'lines',
    'end',
    'place',
    'art',
    'artTarget',
    'ring',
    'title',
    'line',
    'lane',
    'facts',
    'fact',
    'when',
    'time',
    'note',
    'toggle',
    'detail',
  ],
  scenes: [
    {
      id: 'art-row-between',
      title: 'From one to the other',
      description: 'The lane has the colors of both ends. Each end is a target of its own.',
      render: (ctx) =>
        list(ctx, [
          between(ctx, 'moving', { isMoving: true, time: '20s ago' }),
          between(ctx, 'dimmed', { time: '12m ago', end: { state: 'dimmed', word: 'Last known' } }),
          between(ctx, 'missing', {
            time: '41m ago',
            end: { state: 'missing', word: 'Not there now' },
          }),
        ]),
    },
    {
      id: 'art-row-narrow',
      title: 'In a narrow window',
      description: 'The ends stand under each other, and an arrow still says the direction.',
      render: (ctx) =>
        list(ctx, [
          between(ctx, 'down', { isMoving: true, time: '20s ago', width: NARROW }),
          between(ctx, 'rests', { time: '12m ago', width: NARROW }),
        ]),
    },
    {
      id: 'art-row-news',
      title: 'News with a picture',
      description:
        'The picture fills its side, and the words give the height. The sentence leads on.',
      render: (ctx) => {
        const { colors } = resolveRenderEnvironment(ctx).tokens;
        return list(ctx, [
          renderArtRow(ctx, {
            id: 'scene-art-row-harbor',
            artForm: 'fill',
            artWidth: FILL,
            start: {
              title: 'Harbor',
              art: picture('galaxy-15.webp', FILL),
              edge: colors.series1,
              onPress: () => {},
              tooltip: 'Go to Harbor',
            },
            lines: {
              texts: ['Three ferries came in late,', 'and the night line waits for them.'],
              onPress: () => {},
              tooltip: 'Show the night line',
            },
            facts: [
              { id: 'boats', text: '3 ferries' },
              { id: 'wait', text: '18 min' },
            ],
            time: '14:20',
            note: 'today',
          }),
          openable(ctx),
        ]);
      },
    },
  ],
};

const openRows = new WeakMap<object, boolean>();

function openable(ctx: KitRenderContext): NativeElement {
  const { colors } = resolveRenderEnvironment(ctx).tokens;
  const owner = ctx.host ?? ctx;
  return renderArtRow(ctx, {
    id: 'scene-art-row-mill',
    artForm: 'fill',
    artWidth: FILL,
    start: { title: 'Mill', art: picture('planet-3.webp', FILL), edge: colors.series2 },
    lines: { texts: ['Two deliveries were sent back.'], tooltip: 'Nothing more is known' },
    time: '13:05',
    toggle: {
      label: '2 notes',
      isOpen: openRows.get(owner) ?? true,
      onToggle: (isOpen) => openRows.set(owner, isOpen),
    },
    detail: v_flex().children(['12:58 Wrong address', '13:05 Damaged box']),
  });
}

function between(
  ctx: KitRenderContext,
  id: string,
  row: {
    readonly time: string;
    readonly isMoving?: boolean;
    readonly width?: number;
    readonly end?: { readonly state: ArtRowEnd['state']; readonly word: string };
  },
): NativeElement {
  const { colors } = resolveRenderEnvironment(ctx).tokens;
  const isMissing = row.end?.state === 'missing';
  return renderArtRow(ctx, {
    id: `scene-art-row-${id}`,
    start: {
      title: 'Harbor',
      lines: ['North shore'],
      art: picture('planet-1.webp', INSET),
      edge: colors.series1,
      onPress: () => {},
      tooltip: 'Go to Harbor',
    },
    end: {
      title: 'Mill',
      lines: [row.end?.word ?? 'Up the river'],
      art: isMissing ? undefined : picture('planet-3.webp', INSET),
      state: row.end?.state,
      edge: isMissing ? undefined : colors.series2,
      onPress: isMissing ? undefined : () => {},
      tooltip: isMissing ? 'Mill closed in spring' : 'Go to Mill',
    },
    time: row.time,
    isMoving: row.isMoving,
    width: row.width,
  });
}

function picture(name: string, size: number): NativeElement {
  return image(`${ART}${name}`).size(size);
}

function list(ctx: KitRenderContext, rows: readonly NativeElement[]): NativeElement {
  const { space } = resolveRenderEnvironment(ctx).tokens;
  return v_flex()
    .w_full()
    .gap(space.s8)
    .children([...rows]);
}
