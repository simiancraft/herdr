import { describe, expect, test } from 'bun:test';
import {
  hasRichRows,
  isRichCell,
  normalizeCell,
  sortTableRows,
  type TableColumn,
} from '../../../../src/lib/simian-herdr-ui/components/table/table-cells.ts';

const name: TableColumn = { key: 'name', label: 'Name' };
const load: TableColumn = { key: 'load', label: 'Load', numeric: true, unit: '%' };

describe('table cells', () => {
  test('a plain value shows its text and the unit of its column', () => {
    expect(normalizeCell(42, load)).toEqual({
      missing: false,
      primary: '42',
      unit: '%',
      tooltip: '42 %',
    });
    expect(normalizeCell('Dock', name)).toEqual({
      missing: false,
      primary: 'Dock',
      unit: undefined,
      tooltip: 'Dock',
    });
  });

  test('zero is a value, and a missing value shows a dash', () => {
    expect(normalizeCell(0, load).missing).toBe(false);
    for (const raw of [null, undefined, Number.NaN, { value: null }, { value: 7, missing: true }]) {
      const cell = normalizeCell(raw, load);
      expect(cell.missing).toBe(true);
      expect(cell.primary).toBe('-');
      expect(cell.tooltip).toBe('Not reported');
    }
  });

  test('a rich cell names its second line or its unit in the tooltip, and keeps its own tooltip', () => {
    expect(normalizeCell({ text: 'Dock', secondaryText: 'North' }, name).tooltip).toBe(
      'Dock (North)',
    );
    expect(normalizeCell({ value: 3, unit: 'min' }, load).tooltip).toBe('3 min');
    expect(normalizeCell({ value: 3, tooltip: 'Three' }, load).tooltip).toBe('Three');
  });

  test('numbers written as text sort as numbers, and equal rows keep their order', () => {
    const rows = [
      { id: 'a', cells: { load: '10' } },
      { id: 'b', cells: { load: ' ' } },
      { id: 'c', cells: { load: '9' } },
      { id: 'd', cells: { load: { value: 10 } } },
    ];
    expect(sortTableRows(rows, [load], 'load', 'asc').map((r) => r.id)).toEqual([
      'c',
      'a',
      'd',
      'b',
    ]);
    expect(sortTableRows(rows, [load], 'load', 'desc').map((r) => r.id)).toEqual([
      'a',
      'd',
      'c',
      'b',
    ]);
  });

  test('rows are rich when a cell has a picture or a second line', () => {
    expect(isRichCell('Dock')).toBe(false);
    expect(hasRichRows([{ id: 'a', cells: { name: { text: 'Dock' } } }], [name])).toBe(false);
    expect(
      hasRichRows([{ id: 'a', cells: { name: { text: 'Dock', secondaryText: 'North' } } }], [name]),
    ).toBe(true);
    expect(hasRichRows([{ id: 'a', cells: { name: { imageSrc: 'dock.png' } } }], [name])).toBe(
      true,
    );
  });
});
