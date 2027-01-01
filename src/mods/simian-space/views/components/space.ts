import { h_flex, v_flex } from 'gpui-base';
import { div, svg } from 'gpui-kit';
import type { Drawing } from '../../../../lib/simian-herdr-ui/adapter/cut-render.ts';
import type { KeysGone } from '../../../../lib/simian-herdr-ui/adapter/host.ts';
import type { KitRenderContext } from '../../../../lib/simian-herdr-ui/adapter/render-part.ts';
import { renderButton } from '../../../../lib/simian-herdr-ui/components/button/button.ts';
import type { KitCatalogueEntry } from '../../../../lib/simian-herdr-ui/components/scene-types.ts';
import { drawWorld, type WorldPictures } from '../../bodies/spatial.ts';
import { ART } from '../../model/assets.ts';
import { AGENT_CATALOG } from '../../model/body/agent-worlds.ts';
import { orbitalPeriodMs } from '../../model/body/spec.ts';
import { buildDemoSnapshot } from '../../model/demo.ts';
import type { Body } from '../../model/types.ts';
import { SPACE, uiTokens } from '../../ui/tokens.ts';

/** The drawing-times display, which this screen can switch on. */
export interface DrawingTimes {
  isFpsHudEnabled(): boolean;
  setFpsHudEnabled(enabled: boolean): void;
}

/** What the Components screen needs from the running mod. */
export interface ComponentsNeeds {
  readonly worlds: WorldPictures;
  readonly meter: DrawingTimes;
  /** The render that runs now, which only `main.js` watches for cut ones. */
  readonly drawing: () => Drawing | null;
  /** The part that had the keys is no longer drawn, so the page takes them. */
  readonly onKeysGone: KeysGone;
}

const row = () => h_flex().flex_wrap().items_center().gap(SPACE.s12);
const stack = () => v_flex().gap(SPACE.s8);
const moving = (ctx: KitRenderContext) => ctx.anchorVisible !== false && !ctx.reducedMotion;

/** Moves Simian Space's backdrop entry into the Space section and appends the domain entries. */
export function withSpaceCatalogue(
  kitEntries: readonly KitCatalogueEntry[],
  worlds: WorldPictures,
  meter: DrawingTimes,
): readonly KitCatalogueEntry[] {
  const rehomed = kitEntries.map((entry) =>
    entry.id === 'galactic-backdrop' ? { ...entry, category: 'custom:Space' as const } : entry,
  );
  return [...rehomed, ...spaceEntries(worlds, meter)];
}

/** Each window has its own controls. Pictures and animation use the Agents cache. */
export function spaceEntries(
  worlds: WorldPictures,
  meter: DrawingTimes,
): readonly KitCatalogueEntry[] {
  let template: Body | undefined;
  let turning = false;
  let orbiting = false;
  let count = 1;
  let page = 0;
  const pageSize = 8;
  const pages = Math.ceil(AGENT_CATALOG.length / pageSize);
  function body(id: string, index = 0, used = 40): Body {
    template ??= buildDemoSnapshot(0).bodies[0];
    const identity = AGENT_CATALOG[index % AGENT_CATALOG.length];
    if (!(template && identity)) throw new Error('Missing demo planet');
    return {
      ...template,
      id,
      label: identity.label,
      role: 'planet',
      moonIds: [],
      software: null,
      modelName: identity.model,
      contextCapacity: 100,
      contextUsed: used,
      status: 'working',
    };
  }
  function sample(id: string, size: number, label: string, index = 0, used = 40, animate = false) {
    return stack()
      .items_center()
      .child(drawWorld(worlds, body(id, index, used), size, uiTokens(), id, animate))
      .child(div().child(label));
  }
  return [
    {
      id: 'planet',
      title: 'Planet',
      category: 'custom:Space',
      summary: 'SVG planets at the three picture sizes used by the map and agent cards.',
      parts: ['surface', 'clouds', 'turning'],
      scenes: [
        {
          id: 'sizes',
          title: 'Sizes and turning',
          description: 'Start rotation to see the largest planet turn as its frames become ready.',
          render(ctx) {
            const controls = row().child(
              button(
                ctx,
                'times',
                meter.isFpsHudEnabled() ? 'Hide drawing times' : 'Drawing times',
                () => meter.setFpsHudEnabled(!meter.isFpsHudEnabled()),
                meter.isFpsHudEnabled(),
              ),
            );
            if (ctx.reducedMotion) controls.child(div().child('Motion off'));
            else
              controls.child(
                button(
                  ctx,
                  'turn',
                  turning ? 'Pause rotation' : 'Start rotation',
                  () => {
                    turning = !turning;
                  },
                  turning,
                ),
              );
            return stack()
              .child(controls)
              .child(
                row()
                  .items_end()
                  .children(
                    [32, 96, 256].map((size) =>
                      sample(
                        `size-${size}`,
                        size,
                        `${size} px`,
                        0,
                        40,
                        size === 256 && turning && moving(ctx),
                      ),
                    ),
                  ),
              );
          },
        },
        {
          id: 'clouds',
          title: 'Cloud cover',
          description: 'The same planet as its context fills.',
          render: () =>
            row().children(
              [0, 25, 50, 75, 100].map((used) => sample(`cloud-${used}`, 96, `${used}%`, 0, used)),
            ),
        },
        {
          id: 'load',
          title: 'Load test',
          description: 'Compare the drawing cost of still planets at 32 px.',
          render(ctx) {
            return stack()
              .child(
                row().children(
                  [1, 20, 200].map((n) =>
                    button(
                      ctx,
                      `load-${n}`,
                      String(n),
                      () => {
                        count = n;
                      },
                      n === count,
                    ),
                  ),
                ),
              )
              .child(
                row().children(
                  Array.from({ length: count }, (_, i) =>
                    drawWorld(worlds, body(`load-${i}`, i), 32, uiTokens(), 'load', false),
                  ),
                ),
              );
          },
        },
      ],
    },
    {
      id: 'moons',
      title: 'Moons and orbits',
      category: 'custom:Space',
      summary: 'Satellites show helpers working around a planet.',
      parts: ['orbit', 'satellite'],
      scenes: [
        {
          id: 'orbits',
          title: 'Working moons',
          description: 'Compare one, two, and four helpers.',
          render(ctx) {
            const t = uiTokens();
            return stack()
              .items_start()
              .child(
                ctx.reducedMotion
                  ? div().child('Motion off')
                  : button(
                      ctx,
                      'orbit',
                      orbiting ? 'Pause orbits' : 'Start orbits',
                      () => {
                        orbiting = !orbiting;
                      },
                      orbiting,
                    ),
              )
              .child(
                h_flex()
                  .w_full()
                  .flex_wrap()
                  .gap(SPACE.s8)
                  .children(
                    [1, 2, 4].map((n) => {
                      const disk = h_flex()
                        .relative()
                        .size(132)
                        .items_center()
                        .justify_center()
                        .child(
                          svg(ART.orbit)
                            .absolute()
                            .size(132)
                            .left(0)
                            .top(0)
                            .text_color(t.cyanMuted),
                        )
                        .child(drawWorld(worlds, body(`orbit-${n}`), 96, t, 'orbit', false));
                      for (let i = 0; i < n; i++) {
                        const id = `space-satellite-${n}-${i}`;
                        const marker = svg(`mods/simian-space/satellite-${i}.svg`)
                          .id(id)
                          .absolute()
                          .size(132)
                          .left(0)
                          .top(0)
                          .text_color(t.cyan);
                        const period = orbiting && moving(ctx) ? orbitalPeriodMs(48) : null;
                        disk.child(period === null ? marker : marker.spin(period));
                      }
                      return stack()
                        .items_center()
                        .flex_none()
                        .child(disk)
                        .child(div().child(n === 1 ? '1 helper' : `${n} helpers`));
                    }),
                  ),
              );
          },
        },
      ],
    },
    {
      id: 'agent-planets',
      title: 'Agent planets',
      category: 'custom:Space',
      summary: 'Provider and model families at equal cloud cover.',
      parts: ['provider', 'model'],
      scenes: [
        {
          id: 'identities',
          title: 'Agent identities',
          description: 'Compare the land and ocean colors of different families.',
          render(ctx) {
            const start = page * pageSize;
            return stack()
              .child(
                row()
                  .child(
                    button(ctx, 'prev', 'Previous', () => {
                      page = (page + pages - 1) % pages;
                    }),
                  )
                  .child(div().child(`${page + 1} / ${pages}`))
                  .child(
                    button(ctx, 'next', 'Next', () => {
                      page = (page + 1) % pages;
                    }),
                  ),
              )
              .child(
                row().children(
                  AGENT_CATALOG.slice(start, start + pageSize).map((agent, i) =>
                    sample(`identity-${agent.family}`, 96, agent.label, start + i).child(
                      div().text_color(uiTokens().textMuted).child(agent.providerLabel),
                    ),
                  ),
                ),
              );
          },
        },
      ],
    },
  ];
}

function button(
  ctx: KitRenderContext,
  id: string,
  label: string,
  onPress: () => void,
  active = false,
) {
  return renderButton(ctx, {
    id: `space-${id}`,
    label,
    size: 'sm',
    variant: active ? 'solid' : 'outline',
    onPress,
  });
}
