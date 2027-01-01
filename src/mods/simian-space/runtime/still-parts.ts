import type { Context, Entity, NativeElement } from 'gpui-kit';
import { makesViews, OwnView } from '../../../lib/simian-herdr-ui/adapter/own-view.ts';

interface Part {
  key: readonly unknown[];
  draw: () => NativeElement;
  /** Unchanged since an earlier frame, so a view of its own pays off. */
  settled: boolean;
  frame: number;
  view: OwnView | null;
}

/**
 * Keeps parts of a tile that seldom change in views of their own, which the host
 * paints again without asking the script. Parts with a native animation do not
 * belong here: moving one into a view would start its animation afresh.
 */
export class StillParts {
  private readonly parts = new Map<string, Part>();
  private readonly spent: OwnView[] = [];
  private frame = 0;

  begin(): void {
    this.frame += 1;
  }

  /** `key` names everything `draw` reads. A changed part is drawn at once, in place. */
  part(id: string, key: readonly unknown[], draw: () => NativeElement): NativeElement | Entity {
    const held = this.parts.get(id);
    if (held && sameKey(held.key, key)) {
      held.settled = true;
      held.frame = this.frame;
      return held.view?.entity ?? draw();
    }
    if (held?.view) this.spent.push(held.view);
    this.parts.set(id, { key, draw, settled: false, frame: this.frame, view: null });
    return draw();
  }

  /** The host makes no view during a render; the watch does it between two. */
  flush(cx: Context): void {
    for (const view of this.spent.splice(0)) view.release();
    if (!makesViews(cx)) return;
    for (const [id, part] of this.parts) {
      if (part.frame < this.frame) {
        part.view?.release();
        this.parts.delete(id);
      } else if (part.view) {
        part.view.look(cx);
      } else if (part.settled) {
        part.view = new OwnView(cx, part.draw);
      }
    }
  }

  release(): void {
    for (const view of this.spent.splice(0)) view.release();
    for (const part of this.parts.values()) part.view?.release();
    this.parts.clear();
  }
}

export function sameKey(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
}
