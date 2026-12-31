/**
 * Pictures kept as native views. An element is built anew in every drawing; a native view is
 * built once and then only shown, so a picture of many boxes costs nothing while it stays the
 * same. The host makes views only outside a drawing: a picture is drawn plainly the first time
 * and kept by the next `settle`, or it is prepared before its first drawing.
 *
 * Pictures only: a kept view hears no pointer and no keys.
 */

import { type Context, div, type Entity, type NativeElement, View, type ViewClass } from 'gpui-kit';

/** What a picture is drawn from; equal parts, compared one by one, are the same picture. */
export type PictureParts = readonly unknown[];

/** Makes pictures ahead of the drawing that will show them. */
export interface PictureBatch {
  readonly add: (id: string, parts: PictureParts, make: () => NativeElement) => void;
}

interface Picture {
  readonly parts: PictureParts;
  readonly make: () => NativeElement;
  /** Null until the picture is kept as a view. */
  readonly entity: Entity | null;
}

type ViewHost = Context & { new: (view: ViewClass) => Entity };

type PictureLists = Map<string, readonly Picture[]>;

/** For new data, for what the user just chose, and for the other size of that. */
const MAX_BATCHES = 3;
/** Per id: the picture on screen and the one before it, since a reader often goes back. */
const KEPT_PICTURES = 2;

export class RetainedPictures {
  /** The pictures that were drawn, the last one first. */
  private readonly shown: PictureLists = new Map();
  /** Pictures made ahead and not drawn yet, one map for each batch, oldest first. */
  private readonly batches: PictureLists[] = [];
  private readonly retired: Entity[] = [];
  private readonly onUnsettled: () => void;

  /** `onUnsettled` is called while drawing when there is something to `settle` afterwards. */
  constructor(onUnsettled: () => void) {
    this.onUnsettled = onUnsettled;
  }

  /** The picture `id`, filling its parent: the kept view, or the elements themselves. */
  draw(id: string, parts: PictureParts, make: () => NativeElement): NativeElement {
    const shown = this.shown.get(id) ?? [];
    const known = shown.find((item) => isSame(item.parts, parts));
    if (known !== undefined && known === shown[0]) return pictureElement(known);
    const picture = known ?? this.takePrepared(id, parts) ?? { parts, make, entity: null };
    const pictures = [picture, ...shown.filter((other) => other !== known)];
    this.shown.set(id, pictures.slice(0, KEPT_PICTURES));
    this.retire(pictures.slice(KEPT_PICTURES));
    this.onUnsettled();
    return pictureElement(picture);
  }

  /**
   * Starts to make pictures ahead; call it from a task or an event, not while drawing. One id
   * may have several, each from other parts. A new batch lets go of the oldest one, with every
   * picture in it that was never drawn.
   */
  batch(cx: Context): PictureBatch {
    const pictures: PictureLists = new Map();
    this.batches.push(pictures);
    while (this.batches.length > MAX_BATCHES) releaseAll(this.batches.shift());
    return {
      add: (id, parts, make) => {
        if (!(makesViews(cx) && this.batches.includes(pictures))) return;
        const made = pictures.get(id) ?? [];
        if (made.some((picture) => isSame(picture.parts, parts))) return;
        pictures.set(id, [...made, { parts, make, entity: keep(make, cx) }]);
      },
    };
  }

  /** After a drawing: keeps what was drawn plainly, and lets go of what was replaced. */
  settle(cx: Context): void {
    for (const entity of this.retired.splice(0)) entity.release();
    if (!makesViews(cx)) return;
    for (const [id, pictures] of this.shown) {
      if (pictures.every((picture) => picture.entity !== null)) continue;
      const kept = pictures.map((picture) =>
        picture.entity === null ? { ...picture, entity: keep(picture.make, cx) } : picture,
      );
      this.shown.set(id, kept);
    }
  }

  /** Forgets every picture whose id is not among `ids`; may be called while drawing. */
  keepOnly(ids: ReadonlySet<string>): void {
    for (const [id, pictures] of this.shown) {
      if (ids.has(id)) continue;
      this.shown.delete(id);
      this.retire(pictures);
      this.onUnsettled();
    }
  }

  close(): void {
    for (const pictures of [this.shown, ...this.batches.splice(0)]) releaseAll(pictures);
    for (const entity of this.retired.splice(0)) entity.release();
  }

  private takePrepared(id: string, parts: PictureParts): Picture | undefined {
    for (const pictures of this.batches) {
      const made = pictures.get(id) ?? [];
      const picture = made.find((item) => isSame(item.parts, parts));
      if (picture === undefined) continue;
      pictures.set(
        id,
        made.filter((item) => item !== picture),
      );
      return picture;
    }
    return undefined;
  }

  private retire(pictures: readonly Picture[]): void {
    for (const { entity } of pictures) if (entity !== null) this.retired.push(entity);
  }
}

function releaseAll(lists: PictureLists | undefined): void {
  for (const pictures of lists?.values() ?? []) {
    for (const { entity } of pictures) entity?.release();
  }
  lists?.clear();
}

function isSame(a: PictureParts, b: PictureParts): boolean {
  return a.length === b.length && a.every((part, index) => Object.is(part, b[index]));
}

function pictureElement({ make, entity }: Picture): NativeElement {
  return entity === null ? make() : div().absolute().inset_0().child(entity);
}

function keep(make: () => NativeElement, cx: ViewHost): Entity {
  return cx.new(
    class extends View {
      override render(): NativeElement {
        return make();
      }
    },
  );
}

// The host declares new(Class) as a construct signature, but exposes a method.
function makesViews(cx: Context): cx is ViewHost {
  return 'new' in cx && typeof cx.new === 'function';
}
