import { h_flex } from 'gpui-base';
import { image, type NativeElement, svg } from 'gpui-kit';
import { ART } from '../../../model/assets.ts';
import { agentIdentity } from '../../../model/body/agent-worlds.ts';
import { modelScale, reportedTokenRate } from '../../../model/body/orbit-rate.ts';
import { orbitalPeriodMs } from '../../../model/body/spec.ts';
import type { Body } from '../../../model/types.ts';
import { SPACE, type UiTokens } from '../../../ui/tokens.ts';
import type { StripProps } from './agent-strip.ts';

export type PortraitSource =
  | (NonNullable<StripProps['worlds']> & { quiet?: () => NonNullable<StripProps['worlds']> })
  | undefined;

export function providerMark(body: Body, identity = agentIdentity(body)): NativeElement {
  if (identity.provider === 'unknown') {
    const app = agentIdentity({ software: body.software, modelName: null });
    return image(app.icon).size(SPACE.s24).flex_none().accessibility_label(app.label);
  }
  return image(identity.providerIcon)
    .size(SPACE.s24)
    .flex_none()
    .accessibility_label(identity.providerLabel);
}

/** A quiet thumbnail in the lazy list. The carousel owns the moving surfaces. */
export function portrait(
  t: UiTokens,
  body: Body,
  moons: readonly Body[],
  path: string | undefined,
  reducedMotion: boolean,
): NativeElement {
  const frame = 46;
  const diameter = Math.round(30 * modelScale(body));
  const cluster = h_flex().relative().items_center().justify_center().size(frame).flex_none();
  if (moons.length)
    cluster.child(
      svg(ART.orbit).size(frame).absolute().left(SPACE.s0).top(SPACE.s0).text_color(t.cyanMuted),
    );
  cluster.child(path ? image(path).size(diameter) : image(agentIdentity(body).icon).size(diameter));
  for (const [i, moon] of moons.slice(0, 4).entries()) {
    const period = moonPeriod(moon, reducedMotion);
    cluster.child(
      svg(`mods/simian-space/satellite-${i}.svg`)
        .id(`agent-thumb-moon-${moon.id}`)
        .size(frame)
        .absolute()
        .left(SPACE.s0)
        .top(SPACE.s0)
        .text_color(moon.status === 'unknown' ? t.textMuted : t[moon.status])
        .when(period !== null, (el) => el.spin(period ?? 0)),
    );
  }
  return cluster;
}

export function moonPeriod(moon: Body, reducedMotion: boolean): number | null {
  return reducedMotion || moon.status !== 'working'
    ? null
    : orbitalPeriodMs(reportedTokenRate(moon));
}
