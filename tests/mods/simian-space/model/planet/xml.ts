interface XmlNode {
  kind: string;
  attributes: Record<string, string>;
  children: XmlNode[];
  text: string;
}

function decode(value: string): string {
  return value.replace(/&(amp|lt|gt|quot|apos);/g, (entity) => {
    const entities: Record<string, string> = {
      '&amp;': '&',
      '&lt;': '<',
      '&gt;': '>',
      '&quot;': '"',
      '&apos;': "'",
    };
    return entities[entity] ?? entity;
  });
}

/** Parse the element and attribute subset emitted by the SVG serializer. */
export function parseXml(source: string): XmlNode {
  const stack: XmlNode[] = [];
  let root: XmlNode | undefined;
  const tokens = source.replace(/<!--[\s\S]*?-->/g, '').match(/<[^>]*>|[^<]+/g) ?? [];
  for (const token of tokens) {
    if (token.startsWith('</')) {
      const node = stack.pop();
      if (node?.kind !== token.slice(2, -1)) throw new Error('Mismatched XML close');
    } else if (token.startsWith('<')) {
      const kind = /^<([\w:-]+)/.exec(token)?.[1];
      if (kind === undefined) throw new Error('Missing XML name');
      const attributes: Record<string, string> = {};
      for (const match of token.matchAll(/([\w:-]+)="([^"]*)"/g)) {
        const key = match[1];
        const value = match[2];
        if (key === undefined || value === undefined || key in attributes)
          throw new Error('Invalid attribute');
        attributes[key] = decode(value).trim().replace(/\s+/g, ' ');
      }
      const node: XmlNode = { kind, attributes, children: [], text: '' };
      const parent = stack.at(-1);
      if (parent) parent.children.push(node);
      else if (root) throw new Error('Multiple roots');
      else root = node;
      if (token.endsWith('/>') === false) stack.push(node);
    } else {
      const parent = stack.at(-1);
      if (parent) parent.text += decode(token).trim();
    }
  }
  if (root === undefined || stack.length !== 0) throw new Error('Incomplete XML');
  return root;
}

export function descendants(root: XmlNode): XmlNode[] {
  return [root, ...root.children.flatMap(descendants)];
}

export function find(root: XmlNode, kind: string): XmlNode {
  const node = descendants(root).find((entry) => entry.kind === kind);
  if (node === undefined) throw new Error(`Missing ${kind}`);
  return node;
}
