/** The measures of the Activity screen for one width; every row has a known height. */

import { SPACE } from '../../../ui/tokens.ts';

/** Below this width a lane's name and tail stand on a line over its track. */
const HEAD_BESIDE_MIN_W = 700;
const TILES_IN_A_ROW_MIN_W = 860;
const WIDE_HEAD_MIN_W = 900;
/** The line over a track, and the lane with it. */
const HEAD_LINE_H = 22;
const TRACK_H = 48;
const SHORT_BUTTON_MAX_W = 480;
const SINCE_ON_ONE_LINE_MIN_W = 560;
/** From this width on the longest known line under a tile's number needs no second one. */
const TILE_ONE_LINE_MIN_W = 276;
const LEGEND_COLUMN_W = 136;
const LEGEND_ITEM_H = 20;
/**
 * What the legend keeps free on its left and right together, and a little more: its columns
 * wrap, and the drawn page can be a pixel narrower than the width it is measured for.
 */
const LEGEND_PAD_W = 2 * SPACE.s8 + SPACE.s4;

export interface ActivityMetrics {
  readonly padX: number;
  readonly contentWidth: number;
  readonly panelPadX: number;
  readonly chartWidth: number;
  readonly headWidth: number;
  /** 0 as `headWidth` is, where both stand over the track. */
  readonly tailWidth: number;
  /** Height of the line over a track; 0 where its name stands beside it. */
  readonly headHeight: number;
  readonly laneHeight: number;
  readonly planetSize: number;
  readonly tileColumns: 2 | 4;
  readonly tileGap: number;
  readonly tileWidth: number;
  readonly tileHeight: number;
  /** Lines for what stands under a tile's number. */
  readonly tileDetailLines: 1 | 2;
  readonly isSinceStacked: boolean;
  readonly sinceHeight: number;
  /** Buttons are an icon with a tooltip. */
  readonly areButtonsShort: boolean;
  readonly legendColumnWidth: number;
  readonly legendHeight: number;
  readonly timeWidth: number;
}

export function activityMetrics(canvasWidth: number, legendItems: number): ActivityMetrics {
  const isWide = canvasWidth >= HEAD_BESIDE_MIN_W;
  const padX = isWide ? SPACE.s24 : SPACE.s8;
  const contentWidth = Math.max(0, Math.floor(canvasWidth) - 2 * padX);
  // The count beside a mark at the end of the time stands in this margin.
  const panelPadX = SPACE.s12;
  const chartWidth = contentWidth - 2 * panelPadX;
  const tileColumns = canvasWidth >= TILES_IN_A_ROW_MIN_W ? 4 : 2;
  const tileGap = isWide ? SPACE.s12 : SPACE.s8;
  const tileWidth = Math.floor((contentWidth - (tileColumns - 1) * tileGap) / tileColumns);
  const tileDetailLines = tileWidth < TILE_ONE_LINE_MIN_W ? 2 : 1;
  const headHeight = isWide ? 0 : HEAD_LINE_H;
  const isSinceStacked = canvasWidth < SINCE_ON_ONE_LINE_MIN_W;
  const legendColumns = Math.max(1, Math.floor((chartWidth - LEGEND_PAD_W) / LEGEND_COLUMN_W));
  const legendRows = Math.ceil(legendItems / legendColumns);
  return {
    padX,
    contentWidth,
    panelPadX,
    chartWidth,
    headWidth: canvasWidth >= WIDE_HEAD_MIN_W ? 208 : isWide ? 172 : 0,
    tailWidth: isWide ? 148 : 0,
    headHeight,
    laneHeight: headHeight + TRACK_H,
    planetSize: isWide ? SPACE.s28 : SPACE.s18,
    tileColumns,
    tileGap,
    tileWidth,
    tileHeight: tileDetailLines === 2 ? 118 : 106,
    tileDetailLines,
    isSinceStacked,
    sinceHeight: isSinceStacked ? 114 : 64,
    areButtonsShort: canvasWidth < SHORT_BUTTON_MAX_W,
    legendColumnWidth: Math.floor((chartWidth - LEGEND_PAD_W) / legendColumns),
    legendHeight: legendRows * LEGEND_ITEM_H,
    timeWidth: isWide ? 60 : 44,
  };
}
