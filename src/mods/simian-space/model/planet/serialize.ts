import type { Element } from './graph.ts';

export function serialize(root: Element, prefix = ''): string {
  if (prefix !== '' && /^[A-Za-z][A-Za-z0-9_-]*$/.test(prefix) === false)
    throw new Error('Invalid ID prefix');
  const ids = new Set<string>();
  const collect = (node: Element): void => {
    const id = node.attributes.id;
    if (id !== undefined) {
      if (ids.has(id)) throw new Error(`Duplicate document ID: ${id}`);
      ids.add(id);
    }
    node.children.forEach(collect);
  };
  collect(root);
  const reference = (id: string): string => {
    if (ids.has(id) === false) throw new Error(`Missing document ID: ${id}`);
    return prefix + id;
  };
  const write = (node: Element): string => {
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
    return `<${node.kind}${attrs}>${escapeXml(node.text)}${node.children.map(write).join('')}</${node.kind}>`;
  };
  return `${write(root)}\n`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
