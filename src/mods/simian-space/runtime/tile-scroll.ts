import { ScrollHandle } from 'gpui-base';
import type { Context } from 'gpui-kit';
import {
  clampOffset,
  drawnRows,
  fullRows,
  revealedOffset,
  rowToReveal,
  type TileRows,
} from '../model/agent-tiles.ts';
import { visitStart } from '../model/held-order.ts';

const SPARE_STACKS = 8;

/** What names one agent: the keyboard mark, the open detail, and the last one used. */
const FOLLOWED = ['focused', 'selected', 'remembered'] as const;
type Followed = Readonly<Record<(typeof FOLLOWED)[number], string | null>>;

interface TileFrame extends Followed {
  readonly ids: readonly string[];
  readonly columns: number;
  readonly stride: number;
  readonly gap: number;
  /** Used until the area was laid out once. */
  readonly height: number;
  /** Counts explicit sorts; a new number starts at the top. */
  readonly revision: number;
  /** Counts visits; another order on a new one shows the selected agent, else the top. */
  readonly visit: number;
}

interface Drawn {
  readonly ids: readonly string[];
  readonly columns: number;
  readonly rows: TileRows;
  readonly revision: number;
  readonly visit: number;
  readonly start: number;
  readonly end: number;
}

/**
 * Keeps the place of the scrolling tile grid. Every row is a direct child of the
 * area, so the host can reveal it by number; only rows near the view hold tiles.
 */
export class TileScroll {
  readonly handle: ScrollHandle;
  private readonly stacks = new Map<string, ScrollHandle>();
  /** The host makes no handle during a render, so some wait here. */
  private readonly spare: ScrollHandle[] = [];
  private drawn: Drawn | null = null;
  private seen: Followed = { focused: null, selected: null, remembered: null };
  private pressed: string | null = null;
  private anchor: string | null = null;
  /**
   * The offset the host still has to move to, else null. It moves only after it painted once, so
   * until the next frame the tiles must be drawn where they will stand, not in their rows.
   */
  coming: number | null = null;

  constructor(handle = ScrollHandle.new()) {
    this.handle = handle;
    this.tendStacks([]);
  }

  /** A click inside a tile keeps that tile in view, also when it opens one of its helpers. */
  press(id: string): void {
    this.pressed = id;
  }

  /** Where the moon stack of one agent stands; none until the next watch when all are lent. */
  stack(id: string): ScrollHandle | undefined {
    const handle = this.stacks.get(id) ?? this.spare.pop();
    if (handle) this.stacks.set(id, handle);
    return handle;
  }

  /** The rows to draw now. Asks the host to scroll at most once per change. */
  frame(input: TileFrame): { start: number; end: number } {
    const { ids, columns, stride, gap, revision, visit } = input;
    const prior = this.drawn;
    const rows: TileRows = {
      count: Math.ceil(ids.length / columns),
      stride,
      gap,
      view: this.handle.viewport_size().height || input.height,
    };
    const rowOf = (id: string | null) => {
      const at = id === null ? -1 : ids.indexOf(id);
      return at < 0 ? null : Math.floor(at / columns);
    };
    const start = visitStart(prior, input, input.selected);
    const followed = this.follow(input, rowOf);
    const wanted = start !== null && rowOf(input.selected) !== null ? input.selected : followed;
    if (wanted !== null) this.anchor = wanted;
    const reflowed = !!prior && (prior.columns !== columns || prior.rows.stride !== stride);
    let offset = clampOffset(rows, this.handle.offset().y);
    let target = rowOf(wanted);
    if (target === null && prior && (start !== null || prior.revision !== revision)) target = 0;
    else if (reflowed) target = this.keepPlace(prior, rows, rowOf, offset, wanted) ?? target;
    if (target !== null) {
      this.handle.scroll_to_item(target);
      offset = clampOffset(rows, revealedOffset(rows, offset, target));
    }
    const moves = target !== null && Math.abs(offset - this.handle.offset().y) >= 1;
    this.coming = moves ? offset : null;
    const range = drawnRows(rows, offset);
    this.drawn = { ids, columns, rows, revision, visit, ...range };
    return range;
  }

  /** Draws again once other rows came into view. The host reports no scrolling itself. */
  watch(cx: Pick<Context, 'notify'>): void {
    if (!this.drawn) return;
    this.tendStacks(this.drawn.ids);
    if (this.coming !== null) {
      cx.notify();
      return;
    }
    const view = this.handle.viewport_size().height;
    if (view <= 0) return;
    const rows = { ...this.drawn.rows, view };
    const { start, end } = drawnRows(rows, clampOffset(rows, this.handle.offset().y));
    if (start !== this.drawn.start || end !== this.drawn.end) cx.notify();
  }

  release(): void {
    this.drawn = null;
    this.coming = null;
    for (const handle of [...this.stacks.values(), ...this.spare]) handle.release();
    this.stacks.clear();
    this.spare.length = 0;
    this.handle.release();
  }

  private tendStacks(ids: readonly string[]): void {
    for (const [id, handle] of this.stacks) {
      if (ids.includes(id)) continue;
      handle.release();
      this.stacks.delete(id);
    }
    while (this.spare.length < SPARE_STACKS) this.spare.push(ScrollHandle.new());
  }

  /** The agent that was newly pressed, focused, or selected since the last frame. */
  private follow(next: Followed, rowOf: (id: string | null) => number | null): string | null {
    let wanted = this.pressed;
    const seen = { ...this.seen };
    for (const key of FOLLOWED) {
      const id = next[key];
      if (id === seen[key]) continue;
      if (id !== null && rowOf(id) === null) continue;
      seen[key] = id;
      wanted ??= id;
    }
    this.seen = seen;
    this.pressed = null;
    return wanted;
  }

  /** After a change of columns, the agent in use keeps its row on screen, else the first one. */
  private keepPlace(
    prior: Drawn,
    rows: TileRows,
    rowOf: (id: string | null) => number | null,
    offset: number,
    wanted: string | null,
  ): number | null {
    const before = clampOffset(prior.rows, this.handle.offset().y);
    const top = Math.ceil(before / prior.rows.stride);
    const at = this.anchor === null ? -1 : prior.ids.indexOf(this.anchor);
    const row = Math.floor(at / prior.columns);
    const inView =
      at >= 0 &&
      (row + 1) * prior.rows.stride > before &&
      row * prior.rows.stride < before + prior.rows.view;
    if (!inView && wanted !== null) return null;
    const next = rowOf(inView ? this.anchor : (prior.ids[top * prior.columns] ?? null));
    if (next === null) return null;
    const above = inView ? Math.max(0, Math.min(row - top, fullRows(rows) - 1)) : 0;
    return rowToReveal(rows, offset, Math.max(0, next - above));
  }
}
