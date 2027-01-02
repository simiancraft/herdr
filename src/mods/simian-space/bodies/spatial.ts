import type { Context, NativeElement } from 'gpui-kit';
import type { ActionAvailability } from '../model/actions.ts';
import type { WayIn } from '../model/nav/way-in.ts';
import type { Lens } from '../model/select/lens.ts';
import type { SnapshotIndex } from '../model/select/snapshot-index.ts';
import type {
  Body,
  ScanMode,
  SelectionTarget,
  SimianSpaceSnapshot,
  UniverseScale,
} from '../model/types.ts';
import type { UiTokens } from '../ui/tokens.ts';

interface SpatialCamera {
  reset?(): void;
  contain?(x: number, y: number, w: number, h: number): { dx: number; dy: number } | undefined;
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
  readonly fitZoom: number;
  readonly autoFraming: boolean;
  readonly initialized: boolean;
  readonly dragged: boolean;
  /** What to call at the press on something that moves with the map; take it while drawing that. */
  hold?(): () => void;
  /** From that press until the release. */
  readonly isHolding?: boolean;
  /** What to ask at the click on it; false at the end of a drag. */
  click(): boolean;
  set(x: number, y: number, zoom: number, cx?: Context): void;
  fit(x: number, y: number, width: number, height: number, followBounds?: boolean): void;
}

export interface SpatialProps {
  machineSlots?: ReadonlyMap<string, number>;
  canvasWidth: number;
  /** On the map the sky goes on this far to the left of 0, below the cards of the rail. */
  railWidth?: number;
  /** Down to here those cards cover it. */
  railBottom?: number;
  /** From here on down the small map covers it. */
  smallMapTop?: number;
  /** The pointer is on one of them, so what lies under it says nothing. */
  overRail?: boolean;
  overlayWidth?: number;
  /** So much of the lower end is taken by the line of hints for the keyboard. */
  hintHeight?: number;
  canvasHeight: number;
  expandedLists: ReadonlySet<string>;
  t: UiTokens;
  snapshot: SimianSpaceSnapshot;
  index: SnapshotIndex;
  scale: UniverseScale;
  scan: ScanMode;
  /** The question asked of the map: its answers stand out, all others step back. */
  lens?: Lens | null;
  machineId: string | null;
  systemId: string | null;
  planetId: string | null;
  selection: SelectionTarget;
  /** The place one came from: marked as if it were chosen, without its card. */
  marked?: SelectionTarget | undefined;
  /** A click beside every place, which takes the mark away. */
  clickSky?: (cx: Context) => void;
  reducedMotion: boolean;
  preferDirectoriesWhenEmpty: boolean;
  nowMs: number;
  camera: SpatialCamera;
  motionTime: number;
  animate: () => void;
  freeze: (id: string, hover: boolean) => void;
  hoveredMessage?: string | null;
  /** True when the end of a press ends what the pointer was on. */
  endPress?: () => boolean;
  visibleMessage?: (id: string) => void;
  glideMs?: number;
  orbitPhase: (body: Body, radius: number) => number;
  planet: (body: Body, size: number, helpers?: readonly Body[]) => NativeElement;
  reveal: SelectionTarget | null;
  showOther: (target: SelectionTarget, cx: Context) => void;
  select: (target: SelectionTarget, cx: Context) => void;
  /** A click on something with a view of its own: the first chooses it, a double click opens it. */
  pressPlace: (target: SelectionTarget, clickCount: number, cx: Context) => void;
  enterPlace: (way: WayIn, cx: Context) => void;
  terminalAction: (body: Body) => ActionAvailability;
  openTerminal: (body: Body, cx: Context) => void;
  focusAction: (body: Body) => ActionAvailability;
  focusAgent: (body: Body, cx: Context) => void;
}

import { div, image, svg } from 'gpui-kit';
import { ART } from '../model/assets.ts';
import { mapOrbitPeriod } from '../model/body/orbit-rate.ts';
import { bodyWords } from '../model/format/agent.ts';
import { STATUS_PRESENTATION } from '../model/presentation.ts';
import { RULE, toneColor } from '../ui/tokens.ts';

export interface WorldPictures {
  lookup: (
    body: Body,
    visible: boolean,
    drawn: number,
    selected?: boolean,
    diameter?: number,
  ) => {
    path: string | undefined;
    motion?:
      | { path?: string | undefined; pending: string[]; loaded: (path: string) => void }
      | undefined;
  };
}

/** Above this a picture of 256 px looks soft; only a planet's own screen draws one so large. */
const LARGE_FROM = 384;

export function drawWorld(
  worlds: WorldPictures,
  body: Body,
  diameter: number,
  t: UiTokens,
  zone: string,
  animated: boolean,
  selected = false,
  helpers?: readonly Body[],
) {
  const size = Math.max(4, Math.round(diameter));
  // Keep the planet texture budget stable across Tree zoom levels.
  const tier =
    zone === 'tree' && body.role === 'planet'
      ? 96
      : zone === 'detail' && size >= 96
        ? 256
        : zone === 'planet' && size > LARGE_FROM
          ? 512
          : pictureTier(size);
  const picture = worlds.lookup(body, animated, tier, selected, size);
  const motion = picture.motion;
  const path = motion?.path ?? picture.path;
  const disk = div().relative().size(size).flex_none().accessibility_label(bodyWords(body));
  if (body.moonIds.length > 0 && zone !== 'cards' && zone !== 'detail' && zone !== 'planet')
    disk.child(orbitLayer(ART.orbit, size).text_color(t.cyanMuted));
  if (path) disk.child(image(path).size(size));
  else
    disk.child(
      div().size(size).rounded_full().border(RULE.hairline).border_color(t.textMuted).bg(t.cardBg),
    );
  if (helpers) {
    for (const [i, moon] of helpers.entries()) {
      const marker = orbitLayer(`mods/simian-space/satellite-${i}.svg`, size).text_color(
        toneColor(t, STATUS_PRESENTATION[moon.status].tone),
      );
      const period = animated ? mapOrbitPeriod(moon) : null;
      disk.child(period === null ? marker : marker.spin(Math.round(period)));
    }
  }
  if (motion)
    for (const frame of motion.pending) {
      disk.child(
        div()
          .absolute()
          .top(0)
          .left(0)
          .id(`${zone}-buffer-${body.id}${frame}`)
          .opacity(0.001)
          .on_size_change((s) => {
            if (s.width > 0) motion.loaded(frame);
          })
          .child(image(frame)),
      );
    }
  return disk;
}

/** Ring and satellite masks share a center and the same radius in their SVG viewboxes. */
function orbitLayer(source: string, diameter: number) {
  return svg(source)
    .absolute()
    .left(-diameter * 0.12)
    .top(-diameter * 0.12)
    .size(diameter * 1.24);
}

function pictureTier(diameter: number): 32 | 96 | 256 {
  return diameter <= 32 ? 32 : diameter <= 100 ? 96 : 256;
}
