export type NestedViewClass<T = unknown> = new () => {
  init?(props: unknown): void;
  render(): T;
};

/** A nested view as the host makes it: `init` gets the props, the constructor gets nothing. */
export function nestedView<T>(ViewClass: NestedViewClass<T>, props: unknown): { render(): T } {
  const view = new ViewClass();
  view.init?.(props);
  return view;
}
