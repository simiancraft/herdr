import { collectText, lastCallArg, type RecordedNode } from './kit-standin.ts';

/**
 * How high the host draws the panel of a chosen place, by what is in it. The heights were measured
 * in a real window: 19.4 px for a line of text, 26 px for the name and for each row of buttons.
 */
export function panelHeight(panel: RecordedNode): number {
  const parts = panel.childNodes.map((part) => {
    const id = part.idName ?? '';
    if (id.startsWith('atlas-line-')) return 19.4 * collectText(part).join('').split('\n').length;
    if (id.startsWith('atlas-children-')) return Number(lastCallArg(part, 'h'));
    return 26;
  });
  const sum = parts.reduce((total, part) => total + part + 6, 2 * 11 - 6);
  return Math.min(sum, Number(lastCallArg(panel, 'max_h')));
}
