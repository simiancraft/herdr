/**
 * How far the regions of all filters with `feDisplacementMap` reach past the picture, in picture
 * sizes. Herdr's renderer stops the app above 2; see `svgRisk`. Null when no filter has the effect.
 * Infinity when it cannot be read from the numbers alone: other units, or a moved element.
 */
export function effectReach(svg: string): number | null {
  const box = /^[^<]*<svg\b[^>]*\bviewBox="([^"]+)"/.exec(svg.replace(/^<\?xml[^>]*>/, ''));
  const [left = 0, top = 0, width = 0, height = 0] = (box?.[1] ?? '').split(/[\s,]+/).map(Number);
  let reach: number | null = null;
  for (const [, tag = '', body = ''] of svg.matchAll(/<filter\b([^>]*)>([\s\S]*?)<\/filter>/g)) {
    if (!body.includes('feDisplacementMap')) continue;
    const at = (name: string) => Number(new RegExp(`\\s${name}="([^"]+)"`).exec(tag)?.[1]);
    const [x, y] = [at('x'), at('y')];
    const id = /\sid="([^"]+)"/.exec(tag)?.[1];
    const past = Math.max(
      (left - x) / width,
      (x + at('width') - left - width) / width,
      (top - y) / height,
      (y + at('height') - top - height) / height,
      0,
    );
    const plain = tag.includes('filterUnits="userSpaceOnUse"') && !isMoved(svg, `url(#${id})`);
    reach = Math.max(reach ?? 0, plain && Number.isFinite(past) ? past : Number.POSITIVE_INFINITY);
  }
  return reach;
}

/** True when an element that uses `filter`, or one around it, has a transform or is a nested svg. */
function isMoved(svg: string, filter: string): boolean {
  const open: string[] = [];
  for (const [tag] of svg.matchAll(/<\/?[a-zA-Z][^>]*>/g)) {
    if (tag.startsWith('</')) {
      open.pop();
      continue;
    }
    if (tag.includes(filter)) {
      if ([...open, tag].some((one) => one.includes('transform'))) return true;
      if (open.filter((one) => /^<svg\b/.test(one)).length !== 1) return true;
    }
    if (!tag.endsWith('/>')) open.push(tag);
  }
  return false;
}
