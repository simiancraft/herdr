import { issueMarkdown } from './issue.ts';

export type IssueBlock =
  | { kind: 'table'; headings: string[]; rows: string[][] }
  | { kind: 'item'; marker: string; indent: number; checked: boolean | null; text: string }
  | { kind: 'heading' | 'quote' | 'code' | 'paragraph'; text: string };

export const ISSUE_PREVIEW = 20000;

export function issueBlocks(raw: string): IssueBlock[] {
  const lines = issueMarkdown(raw).split('\n');
  const blocks: IssueBlock[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', text: paragraph.join('\n') });
    paragraph = [];
  };
  for (let i = 0; i < lines.length; ) {
    const line = lines[i++] ?? '';
    if (!line.trim()) {
      flush();
      continue;
    }
    const fence = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    const item = /^(\s*)([-*+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(.+)$/.exec(line);
    const next = lines[i] ?? '';
    if (fence) {
      flush();
      const code: string[] = [];
      while (i < lines.length) {
        const body = lines[i++] ?? '';
        if (body.trim().startsWith(fence) && /^(?:`+|~+)$/.test(body.trim())) break;
        code.push(body);
      }
      blocks.push({ kind: 'code', text: code.join('\n') });
    } else if (item) {
      flush();
      blocks.push({
        kind: 'item',
        marker: item[2] ?? '-',
        indent: (item[1] ?? '').length,
        checked: item[3] === undefined ? null : item[3] !== ' ',
        text: item[4] ?? '',
      });
    } else if (/^(?: {4}|\t)/.test(line)) {
      flush();
      const code = [line];
      while (/^(?: {4}|\t)/.test(lines[i] ?? '')) code.push(lines[i++] ?? '');
      blocks.push({ kind: 'code', text: code.join('\n') });
    } else if (/^#{1,6}\s/.test(line)) {
      flush();
      blocks.push({ kind: 'heading', text: line.replace(/^#+\s+/, '') });
    } else if (/^>/.test(line)) {
      flush();
      blocks.push({ kind: 'quote', text: line.replace(/^> ?/, '') });
    } else if (
      line.includes('|') &&
      next.includes('|') &&
      cells(next).every((v) => /^:?-{1,}:?$/.test(v)) &&
      cells(next).length === cells(line).length
    ) {
      flush();
      i++;
      const rows: string[][] = [];
      while (lines[i]?.includes('|')) rows.push(cells(lines[i++] ?? ''));
      blocks.push({ kind: 'table', headings: cells(line), rows });
    } else paragraph.push(line);
  }
  flush();
  return blocks;
}

// Token spans in the host belong to editable inputs. Keep links beside their own text.
export function issueSpans(text: string) {
  const pieces: { text: string; href?: string }[] = [];
  let start = 0;
  for (const match of text.matchAll(
    /`[^`\n]*`|\[([^\]\n]*)\]\((https?:\/\/[^\s)]+)\)|<?(https?:\/\/[^\s<>)`]+)>?/gi,
  )) {
    const url = match[2] ?? match[3];
    if (!url) continue;
    const href = match[3] ? url.replace(/[.,;!?]+$/, '') : url;
    const before = text.slice(start, match.index);
    if (before.trim()) pieces.push({ text: before });
    pieces.push({ text: match[1]?.replace(/^`(.+)`$/, '$1') || href, href });
    start = match.index + match[0].length - (url.length - href.length);
  }
  if (start < text.length) pieces.push({ text: text.slice(start) });
  return pieces;
}

function cells(line: string) {
  return line
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll('\\|', '|'));
}
