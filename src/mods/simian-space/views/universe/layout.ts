import { h_flex, v_flex } from 'gpui-base';
import type { Context, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { formatAttentionBadge } from '../../model/format/fleet.ts';
import type { SnapshotIndex } from '../../model/select/snapshot-index.ts';
import type {
  ScanMode,
  SelectionTarget,
  SimianSpaceSnapshot,
  UniverseScale,
} from '../../model/types.ts';
import type { UiTokens } from '../../ui/tokens.ts';

export interface UniverseViewHandlers {
  onClickMachine: (machineId: string, clickCount: number, cx: Context) => void;
  onZoomMachine: (machineId: string, cx: Context) => void;
  onClickSystem: (systemId: string, clickCount: number, cx: Context) => void;
  onZoomSystem: (systemId: string, cx: Context) => void;
  onClickPlanet: (planetId: string, clickCount: number, cx: Context) => void;
  onSelectPlanet: (planetId: string, cx: Context) => void;
  onZoomPlanet: (planetId: string, cx: Context) => void;
  onSelectExchange: (exchangeId: string, cx: Context) => void;
  onSelectWorkstation: (workstationId: string, cx: Context) => void;
  onJumpToIssue: (factoryId: string, cardKey: string, cx: Context) => void;
  onToggleExpandedList: (key: string, cx: Context) => void;
}

export interface UniverseCanvasProps {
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
  handlers: UniverseViewHandlers;
}

export function universeScene(
  t: UiTokens,
  title: string,
  detail: string,
  cards: NativeElement[],
  empty: string,
): NativeElement {
  return v_flex()
    .w_full()
    .flex_1()
    .min_h(0)
    .overflow_y_scrollbar()
    .px(20)
    .py(18)
    .gap(12)
    .child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .pb(9)
        .gap(10)
        .border_b(1)
        .border_color(t.hairline)
        .child(div().flex_1().min_w(0).text_size(20).text_color(t.text).truncate().child(title))
        .child(div().text_size(13).text_color(t.textMuted).child(detail)),
    )
    .child(
      h_flex()
        .w_full()
        .flex_wrap()
        .flex_grow(1)
        .flex_shrink(0)
        .justify_center()
        .items_center()
        .gap(16)
        .children(cards.length ? cards : [div().text_color(t.textMuted).child(empty)]),
    );
}

export function requestMark(
  t: UiTokens,
  count: number,
  unavailable = false,
  options?: { id?: string; tooltip?: string | null },
): NativeElement {
  const label = formatAttentionBadge(count, unavailable);
  const el = div()
    .bg(t.blockedFill)
    .px(7)
    .py(3)
    .text_size(12)
    .text_color(t.blocked)
    .child(label ?? '');
  if (options?.id !== undefined) el.id(options.id);
  if (options?.tooltip !== null && options?.tooltip !== undefined) {
    el.tooltip(options.tooltip);
  }
  return el;
}

export function drillButton(
  t: UiTokens,
  id: string,
  what: string,
  action: (cx: Context) => void,
): NativeElement {
  return h_flex()
    .id(id)
    .items_center()
    .justify_center()
    .py(5)
    .px(9)
    .gap(6)
    .cursor_pointer()
    .text_color(t.text)
    .hover((s) => s.bg(t.cyanFill).text_color(t.cyan))
    .on_click((_, cx) => {
      cx.stop_propagation();
      action(cx);
    })
    .child(svg('mods/simian-space/focus.svg').size(16))
    .child(div().text_size(13).child(what));
}
