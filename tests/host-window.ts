import { type NestedViewClass, nestedView } from './nested-view.ts';

type Run = (cx: unknown) => void;

/** A view of its own, as it stands in the drawing of the window. */
export interface OwnPart<Node> {
  draw(): Node;
  release(): boolean;
}

/**
 * One window of the host with the views that a script makes in it. `asked` names who was asked to
 * draw again. A task belongs to the view that was running when it was started. What `init` gets
 * belongs to nobody: it speaks for whichever view is running, and for none between two calls.
 *
 * Seen in real windows: a press in a part with a view of its own arrives, and its handler runs to
 * the end; but `notify()` on the context kept from `init` then draws that part alone. The page
 * stays as it was until something else asks the window to draw, for seconds while nothing moves.
 * So a stand-in with one `notify` for everybody passes where the window fails.
 */
export function hostWindow<Node extends object>(base: object) {
  type Part = OwnPart<Node> | 'the window';
  const asked = new Set<Part>();
  const parts = new Set<OwnPart<Node>>();
  const tasks: { readonly ms: number; readonly run: () => void; done: boolean }[] = [];
  let running: Part | null = null;
  let isDrawing = false;
  const mayChange = (): void => {
    if (isDrawing) throw new Error('not while the host draws');
  };
  const drawing = <Value>(part: Part, render: () => Value): Value => {
    const before = isDrawing;
    isDrawing = true;
    try {
      return during(part, render);
    } finally {
      isDrawing = before;
    }
  };
  const during = <Value>(part: Part, run: () => Value): Value => {
    const before = running;
    running = part;
    try {
      return run();
    } finally {
      running = before;
    }
  };
  const whoRuns = (): Part => {
    if (running === null) throw new Error('no call of the host is running');
    return running;
  };
  const contextOf = (owner: () => Part): object => {
    const start = (ms: number, run: Run) => {
      const part = owner();
      const task = { ms, done: false, run: () => during(part, () => run(contextOf(() => part))) };
      tasks.push(task);
      return { cancel: () => (task.done = true) };
    };
    return {
      ...base,
      notify(part?: OwnPart<Node>) {
        mayChange();
        asked.add(part ?? owner());
      },
      // The body of a task runs on in the view that started it, also after a wait.
      spawn(run: (cx: unknown) => Promise<void>) {
        const part = owner();
        during(part, () => run(contextOf(() => part))).catch(() => {});
        return { cancel: () => {} };
      },
      new(ViewClass: NestedViewClass<Node>, props: unknown) {
        mayChange();
        const view = nestedView(ViewClass, props);
        const part: OwnPart<Node> = {
          ...drawing('the window', () => view.render()),
          draw: () => drawing(part, () => view.render()),
          release: () => parts.delete(part),
        };
        parts.add(part);
        return part;
      },
      timer: { every: start, after: (_ms: number, run: Run) => start(0, run) },
    };
  };
  return {
    asked,
    parts,
    /** A render of the window itself. */
    draw: <Value>(render: () => Value) => drawing('the window', render),
    /** For `init` and `close`. */
    call: <Value>(run: (cx: unknown) => Value) =>
      during('the window', () => run(contextOf(whoRuns))),
    /** An event in `part`, with the context that its handler gets. */
    press: (part: Part, run: Run) => during(part, () => run(contextOf(() => part))),
    /** The tasks that wait `ms`, and those that wait for nothing. */
    tick(ms: number) {
      for (const task of [...tasks]) {
        if (task.done || (task.ms !== ms && task.ms !== 0)) continue;
        if (task.ms === 0) task.done = true;
        task.run();
      }
    },
  };
}
