/** The mark of one line of a chart, in its color, beside a name. */

import type { NativeElement } from 'gpui-kit';
import { renderChartMark } from '../../../../../lib/simian-herdr-ui/adapter/chart-mark.ts';
import type { ChartMark } from '../../../../../lib/simian-herdr-ui/behaviors/mark-geometry.ts';
import type { UiTokens } from '../../../ui/tokens.ts';

const SIZE = 12;
const RADIUS = 4.5;

export function seriesMark(
  t: UiTokens,
  id: string,
  mark: ChartMark,
  color: `#${string}`,
): NativeElement {
  return renderChartMark({ id, mark, color, behind: t.canvasBg, size: SIZE, radius: RADIUS });
}
