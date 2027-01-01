import { type Context, div, type Entity, type NativeElement, View, type ViewClass } from 'gpui-kit';
import { CutRender } from './cut-render.ts';

interface Drawing {
  readonly draw: () => NativeElement;
}

export type ViewHost = Context & { new: (view: ViewClass, props: Drawing) => Entity };

/** One class for every such view: each class made at run time waits for the engine's clean-up. */
class DrawnView extends View {
  private draw: () => NativeElement = () => div();

  override init({ draw }: Drawing): void {
    this.draw = draw;
  }

  override render(): NativeElement {
    return this.draw();
  }
}

/**
 * A part in a view of its own, which the host paints again without asking the script.
 *
 * Such a view shows an error of its own when its render was cut short, and a render of the screen
 * around it does not take that away. Whoever owns the part calls `look` from a watch.
 */
export class OwnView {
  readonly entity: Entity;
  private readonly cutRender: CutRender;

  /** Only between two renders: the host makes no view during one. */
  constructor(cx: ViewHost, draw: () => NativeElement) {
    const cutRender = new CutRender();
    this.cutRender = cutRender;
    this.entity = cx.new(DrawnView, { draw: () => cutRender.draw(draw) });
  }

  look(cx: Pick<Context, 'notify'>): void {
    if (this.cutRender.look()) cx.notify(this.entity);
  }

  release(): void {
    this.entity.release();
  }
}

// The host declares new(Class) as a construct signature, but exposes a method.
export function makesViews(cx: Context): cx is ViewHost {
  return 'new' in cx && typeof cx.new === 'function';
}
