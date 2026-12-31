import type { ScrollHandle } from 'gpui-base';
import type { Context } from 'gpui-kit';
import type { KitRenderContext } from '../../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import type { TrendLineInput } from '../../../../../lib/simian-herdr-ui/components/trend-chart/trend-plot.ts';
import type { SystemDay } from '../../../model/system/day.ts';
import type { LineStyle } from '../../../model/system/styles.ts';
import type { Measure } from '../../../model/system/words.ts';
import type { Body } from '../../../model/types.ts';

export interface BandLine
  extends Pick<
    TrendLineInput,
    'id' | 'label' | 'color' | 'faintColor' | 'mark' | 'dash' | 'emphasis' | 'points'
  > {
  /** Places (`x`) whose value is a lower bound. */
  readonly partial: ReadonlySet<number>;
  /** Tokens read at each place, for the reading. */
  readonly read?: ReadonlyMap<number, number>;
  /** The helpers' part of the tokens written at each place, for the reading. */
  readonly helpers?: ReadonlyMap<number, number>;
  /** How many tokens fit into the context, where that is known. */
  readonly limit?: number | null;
}

export interface BandModel {
  readonly measure: Measure;
  /** Context in tokens used, for all lines: some agent does not say how many fit. */
  readonly contextInTokens: boolean;
  readonly folded: boolean;
  /** Live: the record fills only while Simian Space is open. */
  readonly recording: boolean;
  readonly loaded: boolean;
  /** The shown measure needs session records, and reading them is off. */
  readonly usageOff: boolean;
  /** Some planet's session record is still being read. */
  readonly reading: boolean;
  readonly day: SystemDay;
  /** All planets of the system, with a line or without. */
  readonly planetCount: number;
  readonly lines: readonly BandLine[];
  /** Planets named apart from the lines: not reported, or still being read. */
  readonly notes: readonly string[];
  readonly totals: {
    readonly working: number;
    readonly waiting: number;
    readonly idle: number;
    readonly turns: string;
    readonly worked: string;
  };
  readonly readingX: number | null;
  /** The planet whose line or name the pointer is on. */
  readonly pointedId: string | null;
  readonly context: KitRenderContext;
  readonly onMeasure: (measure: Measure, cx: Context) => void;
  readonly onFold: (folded: boolean, cx: Context) => void;
  readonly onReading: (x: number | null) => void;
  readonly onPoint: (planetId: string | null) => void;
  /** The pointer left that name; it may already be on the next one. */
  readonly onPointEnd: (planetId: string) => void;
}

/** What the solar system screen takes besides the snapshot. */
export interface SystemScene {
  /** The planets in the order the row holds while the screen is shown. */
  readonly planets: readonly Body[];
  readonly band: BandModel;
  readonly styles: ReadonlyMap<string, LineStyle>;
  readonly facts: (body: Body) => readonly [string, string];
  readonly rowScroll: ScrollHandle | null;
  /** The card asked into view in this render; the handle tells its place only after layout. */
  readonly rowTarget: number | null;
}
