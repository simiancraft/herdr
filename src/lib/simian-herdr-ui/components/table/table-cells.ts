/** The columns, rows, and cells of a table: what a cell shows for its value, and how rows are sorted. */

import type { NativeElement } from 'gpui-kit';
import type { KitTone } from '../../skins/contract.ts';
import type { ButtonVariant } from '../button/button.ts';

export type TableSortDirection = 'asc' | 'desc' | null;
export type TableCellValue = string | number | null | TableRichCell;

export interface TableColumn {
  readonly key: string;
  readonly label: string;
  readonly headerGlyph?: string | undefined;
  readonly tooltip?: string | undefined;
  readonly width?: number | undefined;
  readonly minWidth?: number | undefined;
  readonly align?: 'left' | 'center' | 'right' | undefined;
  readonly numeric?: boolean | undefined;
  readonly unit?: string | undefined;
  readonly sortable?: boolean | undefined;
}

export interface TableCellAction {
  readonly id?: string | undefined;
  readonly label: string;
  readonly glyph?: string | undefined;
  readonly variant?: ButtonVariant | undefined;
  readonly tone?: KitTone | undefined;
  readonly disabled?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
  readonly onPress?: (() => void) | undefined;
}

export interface TableRichCell {
  readonly value?: string | number | null | undefined;
  readonly text?: string | undefined;
  readonly secondaryText?: string | undefined;
  readonly unit?: string | undefined;
  readonly missing?: boolean | undefined;
  readonly imageSrc?: string | undefined;
  readonly imageAlt?: string | undefined;
  readonly glyph?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly tooltip?: string | undefined;
  readonly action?: TableCellAction | undefined;
  readonly customZone?: NativeElement | undefined;
}

export interface TableRowData {
  readonly id: string;
  readonly cells: Readonly<Record<string, TableCellValue | undefined>>;
  readonly disabled?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
}

export interface NormCell {
  readonly missing: boolean;
  readonly primary: string;
  readonly secondary?: string | undefined;
  readonly unit?: string | undefined;
  readonly imageSrc?: string | undefined;
  readonly imageAlt?: string | undefined;
  readonly glyph?: string | undefined;
  readonly tone?: KitTone | undefined;
  readonly tooltip?: string | undefined;
  readonly action?: TableCellAction | undefined;
  readonly customZone?: NativeElement | undefined;
}

/**
 * Pure helper that sorts rows numerically when possible and keeps unknown
 * (`null`, `undefined`, `NaN`, or `missing: true`) values last in both orders.
 */
export function sortTableRows<Row extends TableRowData>(
  rows: readonly Row[],
  columns: readonly TableColumn[],
  sortKey: string | null,
  sortDirection: TableSortDirection,
): Row[] {
  if (sortKey === null || sortDirection === null) return [...rows];
  const col = columns.find((entry) => entry.key === sortKey);
  const dir = sortDirection === 'asc' ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, d: extractSortDatum(row.cells[sortKey], col) }))
    .sort((a, b) => {
      if (a.d.unknown && b.d.unknown) return a.index - b.index;
      if (a.d.unknown) return 1;
      if (b.d.unknown) return -1;
      if (a.d.num !== null && b.d.num !== null) {
        return a.d.num !== b.d.num ? (a.d.num - b.d.num) * dir : a.index - b.index;
      }
      const cmp = a.d.text.localeCompare(b.d.text, undefined, {
        numeric: true,
        sensitivity: 'base',
      });
      return cmp !== 0 ? cmp * dir : a.index - b.index;
    })
    .map((entry) => entry.row);
}

export function normalizeCell(raw: TableCellValue | undefined, col: TableColumn): NormCell {
  if (isRichCell(raw)) {
    if (raw.customZone || raw.action)
      return {
        missing: false,
        primary: raw.text ?? '',
        secondary: raw.secondaryText,
        imageSrc: raw.imageSrc,
        imageAlt: raw.imageAlt,
        glyph: raw.glyph,
        tone: raw.tone,
        tooltip: raw.tooltip,
        action: raw.action,
        customZone: raw.customZone,
      };
    const missing =
      raw.missing === true ||
      (!raw.text &&
        (raw.value == null || (typeof raw.value === 'number' && !Number.isFinite(raw.value))));
    if (missing)
      return {
        missing: true,
        primary: '-',
        unit: raw.unit ?? col.unit,
        imageSrc: raw.imageSrc,
        imageAlt: raw.imageAlt,
        glyph: raw.glyph,
        tooltip: raw.tooltip ?? 'Not reported',
      };
    const primary = raw.text ?? String(raw.value);
    const unit = raw.unit ?? col.unit;
    return {
      missing: false,
      primary,
      secondary: raw.secondaryText,
      unit,
      imageSrc: raw.imageSrc,
      imageAlt: raw.imageAlt,
      glyph: raw.glyph,
      tone: raw.tone,
      tooltip:
        raw.tooltip ??
        (raw.secondaryText
          ? `${primary} (${raw.secondaryText})`
          : unit
            ? `${primary} ${unit}`
            : primary),
    };
  }
  if (raw == null || (typeof raw === 'number' && !Number.isFinite(raw)))
    return { missing: true, primary: '-', tooltip: 'Not reported' };
  const primary = String(raw);
  return {
    missing: false,
    primary,
    unit: col.unit,
    tooltip: col.unit ? `${primary} ${col.unit}` : primary,
  };
}

export function isRichCell(v: TableCellValue | undefined): v is TableRichCell {
  return typeof v === 'object' && v !== null;
}

export function hasRichRows(rows: readonly TableRowData[], cols: readonly TableColumn[]): boolean {
  return rows.some((r) =>
    cols.some((c) => {
      const v = r.cells[c.key];
      return isRichCell(v) && (Boolean(v.secondaryText) || v.imageSrc !== undefined);
    }),
  );
}

function extractSortDatum(raw: TableCellValue | undefined, col: TableColumn | undefined) {
  const unknown = { unknown: true, num: null as number | null, text: '' };
  if (raw == null || (isRichCell(raw) && raw.missing)) return unknown;
  const val = isRichCell(raw) ? (raw.value ?? raw.text) : raw;
  if (typeof val === 'number')
    return Number.isFinite(val) ? { unknown: false, num: val, text: String(val) } : unknown;
  if (val == null || !val.trim()) return unknown;
  const n = col?.numeric ? Number(val) : Number.NaN;
  return Number.isFinite(n)
    ? { unknown: false, num: n, text: val }
    : { unknown: false, num: null, text: val };
}
