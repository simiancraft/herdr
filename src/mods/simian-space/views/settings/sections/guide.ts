import { h_flex, type ScrollHandle, v_flex } from 'gpui-base';
import { type Context, div, image, type NativeElement, svg } from 'gpui-kit';
import { drawWorld, type WorldPictures } from '../../../bodies/spatial.ts';
import { contextMeter } from '../../../marks/context-meter.ts';
import { statusBadge } from '../../../marks/status-badge.ts';
import { ICONS, planetArtPath } from '../../../model/assets.ts';
import { factoryActivity, phaseDisplay } from '../../../model/factory/activity.ts';
import {
  type FlowSummary,
  formatFlowTurns,
  formatFlowWaiting,
} from '../../../model/flow/summary.ts';
import { bodyWords } from '../../../model/format/agent.ts';
import { formatNeedsYouCount } from '../../../model/format/fleet.ts';
import { contextShare } from '../../../model/format/usage.ts';
import { type GuideLink, guideHistory, guideLinks } from '../../../model/guide.ts';
import type { Body, SimianSpaceSnapshot } from '../../../model/types.ts';
import { button } from '../../../ui/button.ts';
import { displayTitle } from '../../../ui/display-title.ts';
import { iconWord } from '../../../ui/icon-word.ts';
import { scrollArea } from '../../../ui/scroll-area.ts';
import { ICON_SIZE, RULE, SPACE, TEXT_SIZE, type UiTokens } from '../../../ui/tokens.ts';

export interface SettingsGuideSectionProps {
  readonly t: UiTokens;
  readonly narrowWindow: boolean;
  readonly scroll?: ScrollHandle | null;
  readonly reveal?: (focus: string | null, row: number) => void;
  readonly width?: number;
  readonly focus?: string | null | undefined;
  readonly snapshot?: SimianSpaceSnapshot;
  readonly nowMs?: number;
  readonly worlds?: WorldPictures | undefined;
  readonly flow?: ((body: Body) => FlowSummary | undefined) | undefined;
  readonly registered?: number | null | undefined;
  readonly enabled?: boolean;
  readonly sky?: string | undefined;
  readonly open?: ((link: GuideLink, enabled: boolean, cx: Context) => void) | undefined;
}
type Topic = Exclude<GuideLink, 'register' | 'records' | 'sky'>;

export function renderSettingsGuideSection(p: SettingsGuideSectionProps): NativeElement {
  const { t, snapshot: s } = p;
  const wide = (p.width ?? 0) >= 840;
  const enabled = s?.usage !== 'off';
  const bodies = s?.bodies ?? [];
  const planet =
    bodies.find((b) => b.role === 'planet' && b.moonIds.length > 0) ??
    bodies.find((b) => b.role === 'planet');
  const picture = (size: number) =>
    planet && p.worlds
      ? drawWorld(p.worlds, planet, size, t, 'guide', false)
      : image(planetArtPath('agent')).size(size);
  const section = (label: string) =>
    h_flex()
      .w_full()
      .items_center()
      .gap(SPACE.s12)
      .child(div().text_color(t.text).text_size(TEXT_SIZE.title).font_semibold().child(label))
      .child(div().flex_1().h(RULE.hairline).bg(t.borderStrong));
  const action = (key: GuideLink, label: string, done = false) =>
    button(t, {
      id: `guide-${key}`,
      icon: done ? ICONS.finished : undefined,
      label,
      focused: p.focus === `guide-${key}`,
      tone: done ? 'accent' : 'surface',
      size: 'sm',
      onClick: (cx) => p.open?.(key, enabled, cx),
    });
  const setup = (wide ? h_flex() : v_flex()).gap(SPACE.s8).w_full();
  const sky = p.sky ?? 'cinder';
  const registered = p.registered ?? 0;
  setup
    .child(
      action(
        'register',
        registered ? `${registered} registered` : guideLinks.register,
        registered > 0,
      ),
    )
    .child(action('records', `Read session records · ${p.enabled ? 'On' : 'Off'}`, p.enabled))
    .child(action('sky', `Choose a sky · ${sky.charAt(0).toUpperCase() + sky.slice(1)}`, !!p.sky));
  const header = v_flex()
    .w_full()
    .max_w(1080)
    .gap(SPACE.s12)
    .child(displayTitle('Guide', 16, t.text).id('settings-guide-title'))
    .child(section('Start here'))
    .child(setup)
    .child(section('What do you want to know?'));
  const rows = [header];
  const frame = () =>
    v_flex()
      .min_w(0)
      .p(SPACE.s12)
      .gap(SPACE.s8)
      .bg(t.panelBg)
      .border(RULE.hairline)
      .border_color(t.borderStrong)
      .rounded(SPACE.s8);
  const art = () => v_flex().w(108).flex_none().items_center().justify_center().gap(SPACE.s6);
  const icon = (path: string) => svg(path).size(28).text_color(t.cyan);
  const caption = (value: string) =>
    div().text_size(TEXT_SIZE.caption).text_color(t.textMuted).max_w(106).truncate().child(value);
  const copy = (value: string) =>
    div().text_size(TEXT_SIZE.bodyLg).text_color(t.textMuted).whitespace_normal().child(value);
  const card = (key: Topic, visual: NativeElement, description: string, label: string) => {
    const panel = frame().id(`guide-card-${key}`);
    const row = h_flex().gap(SPACE.s12).items_center().w_full();
    const words = v_flex()
      .flex_1()
      .min_w(0)
      .gap(SPACE.s8)
      .items_start()
      .child(
        div()
          .text_size(TEXT_SIZE.lead)
          .font_semibold()
          .text_color(t.text)
          .whitespace_normal()
          .child(guideLinks[key]),
      )
      .child(copy(description))
      .child(action(key, label));
    return panel.child(row.child(visual).child(words));
  };
  const requests = s?.attentionQueue.length;
  const factory = s?.factories[0];
  const activity = factory ? factoryActivity(factory, p.nowMs ?? s?.capturedAtMs ?? 0) : null;
  const phase = activity?.phases.find(([, n]) => n > 0);
  const line = art().child(
    icon(phase ? (phaseDisplay(phase[0]).icon ?? ICONS.factory) : ICONS.factory),
  );
  if (activity) line.child(caption(activity.status));
  if (phase) line.child(caption(`${phaseDisplay(phase[0]).label} · ${phase[1]}`));
  const full = bodies.reduce<Body | undefined>(
    (top, b) => ((contextShare(b) ?? -1) > (top ? (contextShare(top) ?? -1) : -1) ? b : top),
    undefined,
  );
  const usage = art();
  if (full && enabled)
    usage
      .child(caption(bodyWords(full)))
      .child(contextMeter(t, full.contextUsed, full.contextCapacity, true));
  else usage.child(icon(ICONS.context)).child(caption(enabled ? 'Not reported' : 'Off'));
  const last = s?.exchanges.find(
    (e) => e.atMs <= (p.nowMs ?? 0) && e.atMs >= (p.nowMs ?? 0) - 3600000,
  );
  const talk = art()
    .child(caption(last?.fromLabel ?? 'Sender'))
    .child(
      h_flex()
        .items_center()
        .child(div().size(7).rounded_full().bg(t.cyan))
        .child(div().w(62).h(RULE.medium).bg(t.cyanMuted))
        .child(svg(ICONS.chevronRight).size(ICON_SIZE.sm).flex_none().text_color(t.cyan)),
    )
    .child(caption(last?.toLabel ?? 'Receiver'));
  const portrait = h_flex()
    .relative()
    .items_center()
    .justify_center()
    .size(wide ? 180 : 114)
    .flex_none()
    .child(picture(wide ? 148 : 92));
  const helper = planet?.moonIds[0];
  const moon = helper ? bodies.find((b) => b.id === helper) : undefined;
  if (moon && p.worlds)
    portrait.child(
      div()
        .absolute()
        .top(SPACE.s12)
        .right(SPACE.s6)
        .child(drawWorld(p.worlds, moon, wide ? 32 : 24, t, 'guide-moon', false)),
    );
  const examples = guideHistory(bodies, p.flow);
  const history = (turns: boolean) => {
    const preview = art().child(icon(turns ? ICONS.activity : ICONS.replay));
    const example = turns ? examples.turns : examples.wait;
    if (!example) return preview.child(caption('No history'));
    return preview
      .child(caption(bodyWords(example.body)))
      .child(
        caption(
          turns
            ? formatFlowTurns(example.value)
            : formatFlowWaiting(example.value).replace(' waiting', ' wait'),
        ),
      );
  };
  const cards = [
    card(
      'needs',
      art()
        .child(svg(ICONS.attention).size(32).text_color(t.attentionBeacon))
        .child(caption(requests === undefined ? 'Needs you' : formatNeedsYouCount(requests))),
      'Needs you lists open requests and failed agents. Select a name to inspect it.',
      'Needs you',
    ),
    card(
      'work',
      art()
        .child(picture(52))
        .when(!!planet, (el) =>
          planet ? el.child(statusBadge(t, planet.status, { compact: true })) : el,
        ),
      'Agents lists each agent and helper with its status and latest reported task. Select a row for details.',
      'Agents',
    ),
    card(
      'factories',
      line,
      'Each factory reads a GitHub board through its phases (Simian Space only writes when you press Create board in Settings). Moving means a station changed, a pull request merged, or an issue closed in the last 24 hours. Open one for its score beside the others, its week, and its merges.',
      'Factories',
    ),
    card(
      'turns',
      history(true),
      'Compare recorded turns in Agents over 24 hours. A gap means there was no coverage.',
      'Turns · 24 h',
    ),
    card(
      'context',
      usage,
      'With Read session records on, Context puts the fullest windows first. Choose Tokens to sort by the total read and written per minute.',
      enabled ? 'By context' : 'Open Data',
    ),
    card(
      'messages',
      talk,
      'With Read session records on, the Universe map connects agents that exchanged messages in the last hour. Thicker lines mean more messages.',
      enabled ? 'Universe map' : 'Open Data',
    ),
    card(
      'away',
      history(false),
      'Activity, in Events, shows what happened since your last visit, by agent and by factory. Hatched time was not observed. Read session records helps fill gaps.',
      'Activity',
    ),
  ];
  for (let i = 0; i < cards.length; i += wide ? 2 : 1) {
    const row = h_flex().w_full().items_stretch().gap(SPACE.s12);
    for (const item of cards.slice(i, i + (wide ? 2 : 1))) row.child(item.flex_1());
    rows.push(row);
  }
  const footer = v_flex().gap(SPACE.s12).w_full().child(section('How to read a planet'));
  const legend = v_flex()
    .flex_1()
    .min_w(0)
    .gap(SPACE.s6)
    .child(copy('Color · provider / model'))
    .child(copy('Clouds · context used'))
    .child(
      iconWord({
        icon: ICONS.moon,
        word: 'Moon · child agent or helper',
        color: t.textMuted,
      }).text_size(TEXT_SIZE.bodyLg),
    )
    .child(copy('Planets and moons orbit faster as token use rises.'))
    .child(copy('Dashed orbit · rate unknown. Working agents move slowly. Idle agents stay still.'))
    .child(
      h_flex()
        .flex_wrap()
        .gap(SPACE.s8)
        .children(
          (['working', 'blocked', 'done'] as const).map((status) =>
            statusBadge(t, status, { compact: true }),
          ),
        ),
    );
  footer.child(
    frame().child(h_flex().w_full().gap(SPACE.s16).items_center().child(portrait).child(legend)),
  );
  footer
    .child(section('Mouse and keys'))
    .child(
      frame()
        .child(
          copy(
            'Drag to pan. Scroll to zoom, click to inspect, or double-click to go closer. With a sun chosen, press Enter to open its solar system.',
          ),
        )
        .child(
          copy(
            'Choose Fit to show the whole map. Use Back or press Backspace outside a text field to go back.',
          ),
        ),
    );
  footer
    .child(section('A solar system'))
    .child(
      frame()
        .child(
          copy(
            'Open a system to compare its planets over 24 hours: Working, Turns, Waiting, Context, and Tokens. Each line has the color and mark beside its planet’s name. Press a line to select the planet.',
          ),
        )
        .child(
          copy(
            'A hatched stretch was not observed. ≥ marks a partly observed value. Point at the chart to rank every planet at that hour, below the lines. Context and Tokens need Read session records.',
          ),
        ),
    );
  rows.push(footer);
  const index = Object.keys(guideLinks).findIndex((key) => p.focus === `guide-${key}`);
  p.reveal?.(
    p.focus ?? null,
    index < 0 ? -1 : index < 3 ? 0 : 1 + Math.floor((index - 3) / (wide ? 2 : 1)),
  );
  return v_flex()
    .id('settings-guide-section')
    .size_full()
    .child(
      scrollArea({
        id: 'settings-guide-scroll',
        fullHeight: true,
        padding: wide ? SPACE.s24 : SPACE.s12,
        handle: p.scroll,
        gap: SPACE.s12,
        align: 'center',
        itemZones: rows.map((row) => row.max_w(1080).flex_none()),
      }),
    );
}
