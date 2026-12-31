/** What the views of a factory's life are given. */

import type { Context } from 'gpui-kit';
import type { KitRenderContext } from '../../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import type { LifeScore, LifeSubject } from '../../../model/factory/life.ts';
import type { LifeFlow, LifeWeek } from '../../../model/factory/life-week.ts';
import type { ResolvedFactoryLook } from '../../../model/factory/looks.ts';
import type { ScoreAxis } from '../../../model/factory/race.ts';
import type { ScoreMetric } from '../../../model/factory/score.ts';
import type { UiTokens } from '../../../ui/tokens.ts';

/** The tabs of the score: its four counts, and the weekly flow. */
export type LifeTab = ScoreMetric | 'flow';

export interface LifeHandlers {
  readonly onTab: (tab: LifeTab, cx: Context) => void;
  readonly onAxis: (axis: ScoreAxis, cx: Context) => void;
  readonly onFold: (cx: Context) => void;
  readonly onRetry: (factoryId: string, cx: Context) => void;
  /** These two come from the kit without a context, so they are carried out shortly after. */
  readonly openFactory: (factoryId: string) => void;
  readonly openPull: (repository: string, number: number) => void;
}

export interface LifeProps {
  readonly t: UiTokens;
  readonly kit: KitRenderContext;
  readonly width: number;
  readonly subjects: readonly LifeSubject[];
  readonly openedId: string;
  readonly looks: ReadonlyMap<string, ResolvedFactoryLook>;
  readonly tab: LifeTab;
  readonly axis: ScoreAxis;
  readonly folded: boolean;
  readonly nowMs: number;
  readonly handlers: LifeHandlers;
}

export interface LifeBlockProps extends LifeProps {
  readonly score: LifeScore;
  readonly week: LifeWeek | null;
  readonly flow: LifeFlow | null;
}
