import type { Context, NativeElement } from 'gpui-kit';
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
  contain?(x: number, y: number, w: number, h: number): { dx: number; dy: number } | undefined;
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
  readonly fitZoom: number;
  readonly autoFraming: boolean;
  readonly initialized: boolean;
  readonly dragged: boolean;
  set(x: number, y: number, zoom: number, cx?: Context): void;
  fit(x: number, y: number, width: number, height: number, followBounds?: boolean): void;
}

export interface SpatialProps {
  machineSlots?: ReadonlyMap<string, number>;
  canvasWidth: number;
  canvasHeight: number;
  expandedLists: ReadonlySet<string>;
  t: UiTokens;
  snapshot: SimianSpaceSnapshot;
  index: SnapshotIndex;
  scale: UniverseScale;
  scan: ScanMode;
  machineId: string | null;
  systemId: string | null;
  planetId: string | null;
  selection: SelectionTarget;
  reducedMotion: boolean;
  preferDirectoriesWhenEmpty: boolean;
  nowMs: number;
  camera: SpatialCamera;
  motionTime: number;
  animate: () => void;
  freeze: (id: string, hover: boolean) => void;
  hoveredMessage?: string | null;
  visibleMessage?: (id: string) => void;
  orbitPhase: (body: Body) => number;
  planet: (body: Body, size: number) => NativeElement;
  reveal: SelectionTarget | null;
  showOther: (target: SelectionTarget, cx: Context) => void;
  select: (target: SelectionTarget, cx: Context) => void;
  canPeek: (body: Body) => boolean;
  peek: (body: Body, cx: Context) => void;
}

import { div, image, svg } from 'gpui-kit';
import { ART } from '../model/assets.ts';
import { bodyLabel } from '../model/format/agent.ts';
import { RULE } from '../ui/tokens.ts';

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

export function drawWorld(
  worlds: WorldPictures,
  body: Body,
  diameter: number,
  t: UiTokens,
  zone: string,
  animated: boolean,
  selected = false,
) {
  const size = Math.max(4, Math.round(diameter));
  const picture = worlds.lookup(body, animated, pictureTier(size), selected, size);
  const motion = picture.motion;
  const path = motion?.path ?? picture.path;
  const disk = div().relative().size(size).flex_none().accessibility_label(bodyLabel(body));
  if (body.moonIds.length > 0)
    disk.child(
      svg(ART.orbit)
        .absolute()
        .left(-size * 0.12)
        .top(-size * 0.12)
        .size(size * 1.24)
        .text_color(t.cyanMuted),
    );
  if (path) disk.child(image(path).size(size));
  else
    disk.child(
      div().size(size).rounded_full().border(RULE.hairline).border_color(t.textMuted).bg(t.cardBg),
    );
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
function pictureTier(diameter: number): 32 | 96 | 256 {
  return diameter <= 32 ? 32 : diameter <= 100 ? 96 : 256;
}
