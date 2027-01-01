import type { ScrollHandle } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import type { KitRenderContext } from '../../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import type { BodyActionSet } from '../../../model/actions.ts';
import type { Others } from '../../../model/record/comparison.ts';
import type { ContextRecord, ResetRate } from '../../../model/record/context-record.ts';
import type { RecordStretch, RecordWindow } from '../../../model/record/record-window.ts';
import type { LineStyle } from '../../../model/system/styles.ts';
import type { Body } from '../../../model/types.ts';
import type { UiTokens } from '../../../ui/tokens.ts';

export interface PlanetScreen {
  readonly actions: (planet: Body) => BodyActionSet;
  readonly onTerminal: (planet: Body, cx: Context) => void;
  readonly onFocus: (planet: Body, cx: Context) => void;
  readonly onPin: (planet: Body, cx: Context) => void;
  /** The sections under the first screen, at the width they get. */
  readonly sections: (planet: Body, width: number) => readonly NativeElement[];
  /** The small map in a place of its own, where the first screen has room for it. */
  readonly map?: NativeElement | null | undefined;
  /** What the keyboard is on: a button or a moon by its id, a part of a section by its address. */
  readonly focusedId?: string | null | undefined;
  /** Where the page and the list of moons stand; none until the first visit is prepared. */
  readonly scroll?:
    | { readonly page: ScrollHandle; readonly moons: ScrollHandle }
    | null
    | undefined;
}

/**
 * Why there is no line, each in its own words; `empty`: the record ended before a first value.
 * `drawing` has none: the line comes with one of the next frames.
 */
export type NoRecord =
  'off' | 'reading' | 'drawing' | 'failed' | 'coming' | 'empty' | 'not-reported';

/** What a section shows, or why it cannot. */
export type Reading<Value> =
  | { readonly kind: 'record'; readonly value: Value }
  | { readonly kind: 'none'; readonly why: NoRecord };

/** What every section of one agent's record takes; the hours and the place read are the same. */
export interface RecordSectionProps {
  readonly t: UiTokens;
  readonly label: string;
  readonly software: string;
  readonly style: LineStyle;
  readonly width: number;
  readonly context: KitRenderContext;
  /** The whole record and the part of it that is shown; null while there is none. */
  readonly stretch: RecordStretch | null;
  readonly window: RecordWindow | null;
  /** The time pointed at in any of the charts. */
  readonly pointedMs: number | null;
  readonly onPoint: (atMs: number | null) => void;
  readonly onOpenData: () => void;
}

/** What a strip is drawn from. */
export interface StripShown {
  readonly stretch: RecordStretch;
  readonly window: RecordWindow;
  readonly record: ContextRecord | null;
}

export interface ContextSectionProps extends RecordSectionProps {
  readonly reading: Reading<ContextRecord>;
  /** False while only the strip has its line: the chart comes with one of the next frames. */
  readonly withChart: boolean;
  /** What the strip still shows while the other lines are drawn from a newer reading. */
  readonly formerStrip: StripShown | null;
  readonly others: Others<ResetRate>;
  /** Moves the window so that it begins at a time; null brings it to the end. */
  readonly onWindow: (fromMs: number | null) => void;
}
