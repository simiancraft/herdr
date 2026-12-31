/** The measures of the Activity screen for one width; every row has a known height. */

import { SPACE } from '../../../ui/tokens.ts';

/** Below this width a lane's tail stands under its name. */
const TAIL_BESIDE_MIN_W = 700;
const TILES_IN_A_ROW_MIN_W = 860;
const WIDE_HEAD_MIN_W = 900;
/** The tail under a name needs this for a number of four digits: "at least 1204 turns". */
const NARROW_HEAD_W = 144;
/** The time axis keeps this much beside a narrow head, which gives way first. */
const NARROW_TRACK_MIN_W = 202;
const SHORT_BUTTON_MAX_W = 480;
const SINCE_ON_ONE_LINE_MIN_W = 560;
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
  /** 0 puts the tail under the head. */
  readonly tailWidth: number;
  readonly laneHeight: number;
  readonly planetSize: number;
  readonly tileColumns: 2 | 4;
  readonly tileGap: number;
  readonly tileWidth: number;
  readonly tileHeight: number;
  readonly isSinceStacked: boolean;
  /** Buttons are an icon with a tooltip. */
  readonly areButtonsShort: boolean;
  readonly legendColumnWidth: number;
  readonly legendHeight: number;
  readonly timeWidth: number;
}

export function activityMetrics(canvasWidth: number, legendItems: number): ActivityMetrics {
  const isWide = canvasWidth >= TAIL_BESIDE_MIN_W;
  const padX = isWide ? SPACE.s24 : SPACE.s8;
  const contentWidth = Math.max(0, Math.floor(canvasWidth) - 2 * padX);
  const panelPadX = isWide ? SPACE.s12 : SPACE.s6;
  const chartWidth = contentWidth - 2 * panelPadX;
  const tileColumns = canvasWidth >= TILES_IN_A_ROW_MIN_W ? 4 : 2;
  const tileGap = isWide ? SPACE.s12 : SPACE.s8;
  const legendColumns = Math.max(1, Math.floor((chartWidth - LEGEND_PAD_W) / LEGEND_COLUMN_W));
  const legendRows = Math.ceil(legendItems / legendColumns);
  return {
    padX,
    contentWidth,
    panelPadX,
    chartWidth,
    headWidth: canvasWidth >= WIDE_HEAD_MIN_W ? 208 : isWide ? 172 : narrowHeadWidth(chartWidth),
    tailWidth: isWide ? 148 : 0,
    laneHeight: 48,
    planetSize: isWide ? SPACE.s28 : SPACE.s18,
    tileColumns,
    tileGap,
    tileWidth: Math.floor((contentWidth - (tileColumns - 1) * tileGap) / tileColumns),
    tileHeight: 106,
    isSinceStacked: canvasWidth < SINCE_ON_ONE_LINE_MIN_W,
    areButtonsShort: canvasWidth < SHORT_BUTTON_MAX_W,
    legendColumnWidth: Math.floor((chartWidth - LEGEND_PAD_W) / legendColumns),
    legendHeight: legendRows * LEGEND_ITEM_H,
    timeWidth: isWide ? 60 : 44,
  };
}

function narrowHeadWidth(chartWidth: number): number {
  return Math.max(0, Math.min(NARROW_HEAD_W, chartWidth - NARROW_TRACK_MIN_W));
}
