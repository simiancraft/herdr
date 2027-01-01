export type Space = 'flat' | 'screen';
export type ChannelUse = 'color' | 'scalar' | 'opacity' | 'offset';
export interface Field<S extends Space = Space, C extends ChannelUse = ChannelUse> {
  readonly result: string | undefined;
  readonly ordinal: number;
  readonly space: S;
  readonly channels: C;
}
export interface Element {
  readonly kind: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly children: readonly Element[];
  readonly text: string;
}

export function element(
  kind: string,
  attributes: Readonly<Record<string, string>> = {},
  children: readonly Element[] = [],
  text = '',
): Element {
  const name = /^[A-Za-z_][A-Za-z0-9_.:-]*$/;
  if (
    name.test(kind) === false ||
    Object.keys(attributes).some((key) => name.test(key) === false)
  ) {
    throw new Error('Invalid XML name');
  }
  return Object.freeze({
    kind,
    attributes: Object.freeze({ ...attributes }),
    children: Object.freeze([...children]),
    text,
  });
}

/** Ordered edges retain unnamed intermediates without inventing SVG result names. */
export class FilterGraph {
  readonly source: Field<'screen', 'color'> = Object.freeze({
    result: 'SourceGraphic',
    ordinal: -1,
    space: 'screen',
    channels: 'color',
  });
  private readonly handles = new Set<Field>([this.source]);
  private readonly names = new Set(['SourceGraphic', 'SourceAlpha']);
  private readonly nodes: Element[] = [];

  mergeNode(field: Field): Element {
    if (this.handles.has(field) === false || field.result === undefined) {
      throw new Error('Merge requires a named input from this graph');
    }
    return element('feMergeNode', { in: field.result });
  }

  get primitives(): readonly Element[] {
    return Object.freeze([...this.nodes]);
  }

  add<S extends Space, C extends ChannelUse>(
    kind: string,
    attributes: Readonly<Record<string, string>>,
    space: S,
    channels: C,
    inputs: Readonly<{ in?: Field; in2?: Field }> = {},
    children: readonly Element[] = [],
  ): Field<S, C> {
    const attrs = { ...attributes };
    for (const key of ['in', 'in2'] as const) {
      const field = inputs[key];
      if (field === undefined) continue;
      if (this.handles.has(field) === false) throw new Error('Foreign or missing input handle');
      if (field.result === undefined) {
        if (key !== 'in' || field.ordinal !== this.nodes.length - 1) {
          throw new Error('Unnamed input must be the preceding primitive');
        }
      } else attrs[key] = field.result;
    }
    const node = element(kind, attrs, children);
    checkInputs(node, this.names);
    const result = attrs.result;
    if (result !== undefined) {
      if (result.length === 0 || this.names.has(result))
        throw new Error(`Duplicate or empty result: ${result}`);
      this.names.add(result);
    }
    const field = Object.freeze({ result, ordinal: this.nodes.length, space, channels });
    this.nodes.push(node);
    this.handles.add(field);
    return field;
  }
}

// At the top level: the engine frees a local function that calls itself only in a clean-up,
// and a clean-up in the middle of a render can pass Herdr's time limit.
function checkInputs(entry: Element, names: ReadonlySet<string>): void {
  for (const key of ['in', 'in2']) {
    const value = entry.attributes[key];
    if (value !== undefined && names.has(value) === false)
      throw new Error(`Missing input: ${value}`);
  }
  for (const child of entry.children) checkInputs(child, names);
}
