import type { Element } from './graph.ts';

export function serialize(root: Element, prefix = ''): string {
  if (prefix !== '' && /^[A-Za-z][A-Za-z0-9_-]*$/.test(prefix) === false)
    throw new Error('Invalid ID prefix');
  const ids = new Set<string>();
  collect(root, ids);
  const reference = (id: string): string => {
    if (ids.has(id) === false) throw new Error(`Missing document ID: ${id}`);
    return prefix + id;
  };
  return `${write(root, prefix, reference)}\n`;
}

// Both at the top level: a local function that calls itself is freed only in a clean-up of
// the engine, and a clean-up in the middle of a render can pass Herdr's time limit.
function collect(node: Element, ids: Set<string>): void {
  const id = node.attributes.id;
  if (id !== undefined) {
    if (ids.has(id)) throw new Error(`Duplicate document ID: ${id}`);
    ids.add(id);
  }
  for (const child of node.children) collect(child, ids);
}

function write(node: Element, prefix: string, reference: (id: string) => string): string {
  const attrs = Object.entries(node.attributes)
    .map(([key, raw]) => {
      const value =
        key === 'id'
          ? prefix + raw
          : key === 'aria-labelledby'
            ? raw.split(/\s+/).map(reference).join(' ')
            : raw.replace(
                /url\(#([^)]*)\)/g,
                (_match: string, id: string) => `url(#${reference(id)})`,
              );
      return ` ${key}="${escapeXml(value)}"`;
    })
    .join('');
  if (node.children.length === 0 && node.text === '') return `<${node.kind}${attrs}/>`;
  const inner = node.children.map((child) => write(child, prefix, reference)).join('');
  return `<${node.kind}${attrs}>${escapeXml(node.text)}${inner}</${node.kind}>`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
