import type { ScrollHandle } from 'gpui-base';
import type { Context } from 'gpui-kit';
import type { KitRenderContext } from '../../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import type { TrendLineInput } from '../../../../../lib/simian-herdr-ui/components/trend-chart/trend-plot.ts';
import type { SystemDay } from '../../../model/system/day.ts';
import type { LineStyle } from '../../../model/system/styles.ts';
import type { DayFigures, Measure, PlanetFacts } from '../../../model/system/words.ts';
import type { Body } from '../../../model/types.ts';

export interface BandLine
  extends Pick<
    TrendLineInput,
    'id' | 'label' | 'color' | 'faintColor' | 'mark' | 'dash' | 'emphasis' | 'points'
  > {
  /** Places (`x`) whose value is a lower bound. */
  readonly partial: ReadonlySet<number>;
  /** Of these, the places whose value is a lower bound of the record itself, where that is known. */
  readonly missed?: ReadonlySet<number>;
  /** The part of the tokens that was read at each place, for the reading. */
  readonly read?: ReadonlyMap<number, number>;
  /** Places without a value because only the written tokens were recorded. */
  readonly onlyWritten?: ReadonlySet<number>;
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
  /**
   * One line stands for the chart: `empty` while there is nothing to draw, `begun` once there is.
   * The chart then waits for a press, so that the row below does not move under the pointer.
   */
  readonly line: 'empty' | 'begun' | null;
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
  /** What of the record could not be read, where the shown measure comes from it. */
  readonly readFailure: string | undefined;
  readonly totals: {
    readonly working: number;
    readonly waiting: number;
    readonly idle: number;
    /** `null` while nothing of the day is known. */
    readonly day: DayFigures | null;
  };
  readonly readingX: number | null;
  /** The planet whose line or name the pointer is on. */
  readonly pointedId: string | null;
  /** It is on the name in the list, not on the line. */
  readonly isNamePointed?: boolean;
  readonly context: KitRenderContext;
  readonly onMeasure: (measure: Measure, cx: Context) => void;
  readonly onFold: (folded: boolean, cx: Context) => void;
  readonly onShowChart: (cx: Context) => void;
  readonly onReading: (x: number | null) => void;
  readonly onPoint: (planetId: string | null, isOnName?: boolean) => void;
  /** The pointer left that name; it may already be on the next one. */
  readonly onPointEnd: (planetId: string) => void;
}

/** What the solar system screen takes besides the snapshot. */
export interface SystemScene {
  /** The planets in the order the row holds while the screen is shown. */
  readonly planets: readonly Body[];
  readonly band: BandModel;
  readonly styles: ReadonlyMap<string, LineStyle>;
  readonly facts: (body: Body) => PlanetFacts;
  readonly row: SystemRow;
  /** Where the page stands; none until the first visit is prepared. */
  readonly scroll: ScrollHandle | null;
}

/** What the row of planets needs to keep its place from one render, and one visit, to the next. */
export interface SystemRow {
  /** One per system: the row's place is held under it. */
  readonly id: string;
  readonly context: KitRenderContext;
  /** The planet asked into view; a new `turn` asks again. */
  readonly reveal: { readonly id: string; readonly turn: number; readonly glide: boolean } | null;
  readonly onMove: () => void;
  /** The color of a planet's line as the chart draws it, and its quiet form. */
  readonly ink: (style: LineStyle) => Pick<BandLine, 'color' | 'faintColor'>;
}
