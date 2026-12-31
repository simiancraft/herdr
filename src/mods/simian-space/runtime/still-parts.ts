import type { Context, Entity, NativeElement, ViewClass } from 'gpui-kit';
import { View } from 'gpui-kit';

interface Part {
  key: readonly unknown[];
  draw: () => NativeElement;
  /** Unchanged since an earlier frame, so a view of its own pays off. */
  settled: boolean;
  frame: number;
  view: Entity | null;
}

/**
 * Keeps parts of a tile that seldom change in views of their own, which the host
 * paints again without asking the script. Parts with a native animation do not
 * belong here: moving one into a view would start its animation afresh.
 */
export class StillParts {
  private readonly parts = new Map<string, Part>();
  private readonly spent: Entity[] = [];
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
      return held.view ?? draw();
    }
    if (held?.view) this.spent.push(held.view);
    this.parts.set(id, { key, draw, settled: false, frame: this.frame, view: null });
    return draw();
  }

  /** The host makes no view during a render; the watch does it between two. */
  flush(cx: Context): void {
    for (const view of this.spent.splice(0)) view.release();
    if (!supportsNestedViews(cx)) return;
    for (const [id, part] of this.parts) {
      if (part.frame < this.frame) {
        part.view?.release();
        this.parts.delete(id);
      } else if (part.settled && !part.view) {
        const { draw } = part;
        part.view = cx.new(
          class extends View {
            override render() {
              return draw();
            }
          },
        );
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

// The host declares new(Class) as a construct signature, but exposes a method.
export function supportsNestedViews(
  cx: Context,
): cx is Context & { new: (view: ViewClass) => Entity } {
  return 'new' in cx && typeof cx.new === 'function';
}
