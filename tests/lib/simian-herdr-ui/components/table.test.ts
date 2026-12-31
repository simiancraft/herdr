import { describe, expect, test } from 'bun:test';
import type {
  TableCellAction,
  TableCellAddress,
  TableCellValue,
  TableColumn,
  TableController,
  TableRenderOptions,
  TableRichCell,
  TableRowData,
  TableSelectionMode,
  TableSortChangeReason,
  TableSortDirection,
  TableSortState,
} from '../../../../src/lib/simian-herdr-ui/components/table/table.ts';
import type { InspectableNode } from '../../../../src/lib/simian-herdr-ui/testing/tree.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { createTableController, renderTable, sortTableRows, tablePrimitive } = await import(
  '../../../../src/lib/simian-herdr-ui/components/table/table.ts'
);
const { TABLE_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/table/scene.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { READOUT_FONT, resolveKitTokens, simianSpaceTokens } = await import(
  '../../../../src/lib/simian-herdr-ui/skins/tokens.ts'
);
const {
  attrOfNode,
  buildParentMap,
  collectNodeText,
  findDuplicateIds,
  findNodeById,
  findNodesByRole,
  findNodesBySlot,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

const METRIC_COLUMNS: readonly TableColumn[] = [
  { key: 'name', label: 'Agent', width: 200, sortable: true },
  { key: 'state', label: 'State', width: 100, sortable: true },
  { key: 'helpers', label: 'Helpers', width: 110, numeric: true, unit: 'u', sortable: true },
  { key: 'action', label: 'Action', width: 96, align: 'right' },
];

function requireNode(root: InspectableNode, id: string): InspectableNode {
  const found = findNodeById(root, id);
  if (found === null) {
    throw new Error(`Expected node with id "${id}"`);
  }
  return found;
}

function buildSampleRows(onInspect?: (id: string) => void): readonly TableRowData[] {
  const makeAction = (id: string): TableCellAction => ({
    id: `act-${id}`,
    label: 'Inspect',
    variant: 'ghost',
    onPress: () => onInspect?.(id),
  });
  const missingRich: TableRichCell = { value: null, missing: true };
  const zeroCell: TableCellValue = 0;

  return [
    {
      id: 'r-6',
      cells: {
        name: { text: 'Orion', secondaryText: 'Anthropic' },
        state: { text: 'Running', glyph: '●', tone: 'success' },
        helpers: 6,
        action: { action: makeAction('r-6') },
      },
    },
    {
      id: 'r-null',
      cells: {
        name: { text: 'Vega', secondaryText: 'Local Runtime' },
        state: { text: 'Blocked', glyph: '!', tone: 'danger' },
        helpers: null,
        action: { action: makeAction('r-null') },
      },
    },
    {
      id: 'r-128',
      cells: {
        name: { text: 'Lyra', secondaryText: 'Google DeepMind' },
        state: { text: 'Waiting', glyph: '◐', tone: 'warning' },
        helpers: 128,
        action: { action: makeAction('r-128') },
      },
    },
    {
      id: 'r-0',
      cells: {
        name: { text: 'Cygnus', secondaryText: 'OpenAI' },
        state: { text: 'Idle', glyph: '○', tone: 'neutral' },
        helpers: zeroCell,
        action: { action: makeAction('r-0') },
      },
    },
    {
      id: 'r-missing',
      cells: {
        name: { text: 'Altair', secondaryText: 'Local Runtime' },
        state: { text: 'Offline', glyph: '○', tone: 'neutral' },
        helpers: missingRich,
        action: { action: makeAction('r-missing') },
      },
    },
  ];
}

describe('components/table', () => {
  test('sortTableRows orders numbers numerically and keeps unknowns last in both asc and desc', () => {
    const rows = buildSampleRows();

    const asc = sortTableRows(rows, METRIC_COLUMNS, 'helpers', 'asc');
    expect(asc.map((r) => r.id)).toEqual(['r-0', 'r-6', 'r-128', 'r-null', 'r-missing']);

    const desc = sortTableRows(rows, METRIC_COLUMNS, 'helpers', 'desc');
    expect(desc.map((r) => r.id)).toEqual(['r-128', 'r-6', 'r-0', 'r-null', 'r-missing']);

    const unsorted = sortTableRows(rows, METRIC_COLUMNS, null, null);
    expect(unsorted.map((r) => r.id)).toEqual(['r-6', 'r-null', 'r-128', 'r-0', 'r-missing']);
    expect(tablePrimitive.definitionName).toBe('table');
  });

  test('a cleared default sort stays cleared and flexible cells start at their header width', () => {
    const view = mountKit((ctx) =>
      renderTable(ctx, {
        id: 'tbl-default',
        ariaLabel: 'Metrics',
        columns: [
          { key: 'helpers', label: 'Helpers', minWidth: 120, sortable: true, numeric: true },
        ],
        rows: buildSampleRows(),
        defaultSortKey: 'helpers',
        defaultSortDirection: 'desc',
      }),
    );
    try {
      expect(readLastCallArg(requireNode(view.root(), 'tbl-default-col-helpers'), 'w')).toBe(120);
      expect(readLastCallArg(requireNode(view.root(), 'tbl-default-cell-r-6-helpers'), 'w')).toBe(
        120,
      );
      view.click('tbl-default-sort-helpers');
      expect(attrOfNode(requireNode(view.root(), 'tbl-default-col-helpers'), 'aria-sort')).toBe(
        'none',
      );
      view.click('tbl-default-sort-helpers');
      expect(attrOfNode(requireNode(view.root(), 'tbl-default-col-helpers'), 'aria-sort')).toBe(
        'ascending',
      );
    } finally {
      view.dispose();
    }
  });

  test('sorting via header sortTrigger preserves selection by record ID and supports cancelable onSortChange', () => {
    const controller: TableController = createTableController();
    const sortLog: Array<{ sort: TableSortState; reason: TableSortChangeReason }> = [];
    let cancelNext = false;
    const mode: TableSelectionMode = 'single';

    const view = mountKit((ctx) => {
      const opts: TableRenderOptions = {
        id: 'tbl-sort',
        ariaLabel: 'Agents',
        columns: METRIC_COLUMNS,
        rows: buildSampleRows(),
        selectionMode: mode,
        defaultSelectedKeys: ['r-6'],
        controller,
        onSortChange: (next, details) => {
          if (cancelNext) {
            details.cancel();
            return;
          }
          sortLog.push({ sort: next, reason: details.reason });
        },
      };
      return renderTable(ctx, opts);
    });

    try {
      const colHdrBefore = requireNode(view.root(), 'tbl-sort-col-helpers');
      expect(attrOfNode(colHdrBefore, 'aria-sort')).toBe('none');
      const indicator = requireNode(view.root(), 'tbl-sort-sort-indicator-helpers');
      expect(readLastCallArg(indicator, 'w')).toBe(14);

      // Click header sort trigger -> ascending
      view.click('tbl-sort-sort-helpers');
      expect(controller.call((api) => api.getSort())).toEqual({ key: 'helpers', direction: 'asc' });
      expect(controller.call((api) => api.getSortedRows().map((r) => r.id))).toEqual([
        'r-0',
        'r-6',
        'r-128',
        'r-null',
        'r-missing',
      ]);
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['r-6']);

      const row6Asc = requireNode(view.root(), 'tbl-sort-row-r-6');
      expect(attrOfNode(row6Asc, 'aria-selected')).toBe('true');
      expect(attrOfNode(row6Asc, 'aria-rowindex')).toBe('3');
      expect(findNodeById(view.root(), 'tbl-sort-row-r-6-edge-left')).not.toBeNull();

      const colHdrAsc = requireNode(view.root(), 'tbl-sort-col-helpers');
      expect(attrOfNode(colHdrAsc, 'aria-sort')).toBe('ascending');
      expect(collectNodeText(requireNode(view.root(), 'tbl-sort-sort-indicator-helpers'))).toEqual([
        '▴',
      ]);

      // Click again -> descending; r-6 remains selected at its new position
      view.click('tbl-sort-sort-helpers');
      const dir: TableSortDirection = controller.call((api) => api.getSort().direction) ?? null;
      expect(dir).toBe('desc');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['r-6']);
      const colHdrDesc = requireNode(view.root(), 'tbl-sort-col-helpers');
      expect(attrOfNode(colHdrDesc, 'aria-sort')).toBe('descending');
      expect(collectNodeText(requireNode(view.root(), 'tbl-sort-sort-indicator-helpers'))).toEqual([
        '▾',
      ]);

      // Cancelable onSortChange prevents clearing sort
      cancelNext = true;
      view.click('tbl-sort-sort-helpers');
      expect(controller.call((api) => api.getSort())).toEqual({
        key: 'helpers',
        direction: 'desc',
      });

      // Allow clearing sort
      cancelNext = false;
      view.click('tbl-sort-sort-helpers');
      expect(controller.call((api) => api.getSort())).toEqual({ key: null, direction: null });
      expect(sortLog.length).toBe(3);
    } finally {
      view.dispose();
    }
  });

  test('renders 0 numerically with unit and missing/null as ASCII dash with Not reported tooltip and no unit', () => {
    const tokens = resolveKitTokens();
    const view = mountKit(
      (ctx) =>
        renderTable(ctx, {
          id: 'tbl-missing',
          ariaLabel: 'Metrics',
          columns: METRIC_COLUMNS,
          rows: buildSampleRows(),
        }),
      { tokens },
    );

    try {
      const zeroCell = requireNode(view.root(), 'tbl-missing-cell-r-0-helpers');
      const zeroText = requireNode(view.root(), 'tbl-missing-text-r-0_helpers');
      const zeroUnit = requireNode(view.root(), 'tbl-missing-unit-r-0_helpers');
      expect(collectNodeText(zeroText)).toEqual(['0']);
      expect(readLastCallArg(zeroText, 'font_family')).toBe(READOUT_FONT);
      expect(collectNodeText(zeroUnit)).toEqual(['u']);
      expect(zeroCell.tooltipText).toBe('0 u');

      const nullCell = requireNode(view.root(), 'tbl-missing-cell-r-null-helpers');
      const nullText = requireNode(view.root(), 'tbl-missing-text-r-null_helpers');
      const nullUnit = requireNode(view.root(), 'tbl-missing-unit-r-null_helpers');
      expect(collectNodeText(nullUnit)).toEqual([]);
      expect(readLastCallArg(nullUnit, 'min_w')).toBe(readLastCallArg(zeroUnit, 'min_w'));
      expect(collectNodeText(nullText)).toEqual(['-']);
      expect(readLastCallArg(nullText, 'text_color')).toBe(tokens.colors.unknown);
      expect(nullCell.tooltipText).toBe('Not reported');

      const missingCell = requireNode(view.root(), 'tbl-missing-cell-r-missing-helpers');
      const missingText = requireNode(view.root(), 'tbl-missing-text-r-missing_helpers');
      const missingUnit = requireNode(view.root(), 'tbl-missing-unit-r-missing_helpers');
      expect(collectNodeText(missingUnit)).toEqual([]);
      expect(readLastCallArg(missingUnit, 'min_w')).toBe(readLastCallArg(zeroUnit, 'min_w'));
      expect(collectNodeText(missingText)).toEqual(['-']);
      expect(missingCell.tooltipText).toBe('Not reported');
    } finally {
      view.dispose();
    }
  });

  test('supports 2D roving keyboard cell focus distinct from Space row selection and Enter activation', () => {
    const controller = createTableController();
    const activatedCells: string[] = [];
    const focusHistory: Array<TableCellAddress | null> = [];

    const rows: readonly TableRowData[] = [
      { id: 'row-1', cells: { name: 'Alpha', state: 'Running', helpers: 6 } },
      { id: 'row-2', disabled: true, cells: { name: 'Disabled', state: 'Offline', helpers: null } },
      { id: 'row-3', cells: { name: 'Beta', state: 'Waiting', helpers: 128 } },
    ];
    const cols: readonly TableColumn[] = [
      { key: 'name', label: 'Agent', width: 160 },
      { key: 'state', label: 'State', width: 100 },
      { key: 'helpers', label: 'Helpers', width: 90, numeric: true },
    ];

    const view = mountKit((ctx) =>
      renderTable(ctx, {
        id: 'tbl-nav',
        ariaLabel: 'Keyboard grid',
        columns: cols,
        rows,
        selectionMode: 'multiple',
        controller,
        onFocusedCellChange: (next) => focusHistory.push(next),
        onCellActivate: (rowId, colKey) => activatedCells.push(`${rowId}:${colKey}`),
      }),
    );

    try {
      // Single roving tab stop across all gridcells
      const gridcells = findNodesByRole(view.root(), ['gridcell']);
      const tabZeroCells = gridcells.filter((node) => tabStopInfoOf(node).tabIndex === 0);
      expect(tabZeroCells.length).toBe(1);
      expect(tabZeroCells[0]?.idName).toBe('tbl-nav-cell-row-1-name');

      // Focus first cell and move right -> down (skipping disabled row-2) -> left -> up
      view.focus('tbl-nav-cell-row-1-name');
      view.pressKey('ArrowRight');
      expect(controller.call((api) => api.getFocusedCell())).toEqual({
        rowKey: 'row-1',
        colKey: 'state',
      });
      expect(view.focusedId()).toBe('tbl-nav-cell-row-1-state');
      // Cell focus ring renders without selecting the row
      expect(findNodeById(view.root(), 'tbl-nav-cell-row-1-state-focus-ring')).not.toBeNull();
      expect(controller.call((api) => api.getSelectedKeys())).toEqual([]);

      view.pressKey('ArrowDown');
      expect(controller.call((api) => api.getFocusedCell())).toEqual({
        rowKey: 'row-3',
        colKey: 'state',
      });
      expect(view.focusedId()).toBe('tbl-nav-cell-row-3-state');

      // Space toggles row-3 selection while keeping cell focus on (row-3, state)
      view.pressKey('Space');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['row-3']);
      expect(controller.call((api) => api.getFocusedCell())).toEqual({
        rowKey: 'row-3',
        colKey: 'state',
      });
      const headerCb = requireNode(view.root(), 'tbl-nav-select-header');
      expect(attrOfNode(headerCb, 'aria-checked')).toBe('mixed');

      // ArrowLeft and ArrowUp return to (row-1, name)
      view.pressKey('ArrowLeft');
      expect(controller.call((api) => api.getFocusedCell())).toEqual({
        rowKey: 'row-3',
        colKey: 'name',
      });
      view.pressKey('ArrowUp');
      expect(controller.call((api) => api.getFocusedCell())).toEqual({
        rowKey: 'row-1',
        colKey: 'name',
      });

      // End jumps to last column of current row; Ctrl+End jumps to last row and last column
      view.pressKey('End');
      expect(controller.call((api) => api.getFocusedCell())).toEqual({
        rowKey: 'row-1',
        colKey: 'helpers',
      });
      view.pressKey('End', { control: true });
      expect(controller.call((api) => api.getFocusedCell())).toEqual({
        rowKey: 'row-3',
        colKey: 'helpers',
      });
      view.pressKey('Home', { control: true });
      expect(controller.call((api) => api.getFocusedCell())).toEqual({
        rowKey: 'row-1',
        colKey: 'name',
      });

      // Enter activates the focused cell
      view.pressKey('Enter');
      expect(activatedCells).toEqual(['row-1:name']);
      expect(focusHistory.length).toBeGreaterThanOrEqual(6);

      // Header checkbox selects all enabled rows, then clears all
      view.click('tbl-nav-select-header');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['row-1', 'row-3']);
      expect(attrOfNode(requireNode(view.root(), 'tbl-nav-select-header'), 'aria-checked')).toBe(
        'true',
      );
      view.click('tbl-nav-select-header');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual([]);
      expect(attrOfNode(requireNode(view.root(), 'tbl-nav-select-header'), 'aria-checked')).toBe(
        'false',
      );
    } finally {
      view.dispose();
    }
  });

  test('invokes inline action button as a sibling cell without nesting buttons or mutating row selection', () => {
    const inspected: string[] = [];
    const controller = createTableController();
    const view = mountKit((ctx) =>
      renderTable(ctx, {
        id: 'tbl-act',
        ariaLabel: 'Actions grid',
        columns: METRIC_COLUMNS,
        rows: buildSampleRows((id) => inspected.push(id)),
        selectionMode: 'single',
        defaultSelectedKeys: ['r-6'],
        controller,
      }),
    );

    try {
      const root = view.root();
      const parents = buildParentMap(root);
      const buttons = findNodesByRole(root, ['button']);
      for (const btn of buttons) {
        let cursor = parents.get(btn);
        while (cursor !== undefined) {
          expect(roleOfNode(cursor)).not.toBe('button');
          cursor = parents.get(cursor);
        }
      }

      // Clicking Inspect on r-128 fires action without changing selected row (r-6)
      view.click('act-r-128');
      expect(inspected).toEqual(['r-128']);
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['r-6']);

      // Clicking a non-action cell on r-128 selects r-128
      view.click('tbl-act-cell-r-128-name');
      expect(controller.call((api) => api.getSelectedKeys())).toEqual(['r-128']);
    } finally {
      view.dispose();
    }
  });

  test('keeps header and body aligned in a shared horizontal scroll track and supports bounded vertical scroll and empty state', () => {
    const scrollView = mountKit((ctx) =>
      renderTable(ctx, {
        id: 'tbl-scroll',
        ariaLabel: 'Scrollable grid',
        columns: METRIC_COLUMNS,
        rows: buildSampleRows(),
        maxWidth: 320,
        maxHeight: 160,
      }),
    );

    try {
      const root = scrollView.root();
      const viewport = requireNode(root, 'tbl-scroll-viewport');
      const body = requireNode(root, 'tbl-scroll-body');
      expect(findNodeById(root, 'tbl-scroll-table')).not.toBeNull();
      expect(viewport.calls.some((c) => c.method === 'overflow_x_scroll')).toBe(true);
      expect(body.calls.some((c) => c.method === 'overflow_y_scroll')).toBe(true);
      expect(readLastCallArg(body, 'max_h')).toBe(160);
      expect(findNodeById(viewport, 'tbl-scroll-header')).not.toBeNull();
      expect(findNodeById(viewport, 'tbl-scroll-body')).not.toBeNull();

      // Fixed column width matches identically on columnHeader and cell
      const hdrName = requireNode(root, 'tbl-scroll-col-name');
      const cellName = requireNode(root, 'tbl-scroll-cell-r-6-name');
      expect(readLastCallArg(hdrName, 'w')).toBe(200);
      expect(readLastCallArg(cellName, 'w')).toBe(200);
    } finally {
      scrollView.dispose();
    }

    const emptyView = mountKit((ctx) =>
      renderTable(ctx, {
        id: 'tbl-empty',
        ariaLabel: 'Empty grid',
        columns: METRIC_COLUMNS,
        rows: [],
        emptyMessage: 'No agents match the active filter.',
        emptyDescription: 'Adjust filters to show telemetry.',
      }),
    );

    try {
      const statusNodes = findNodesBySlot(emptyView.root(), 'table-empty');
      expect(statusNodes.length).toBe(1);
      const statusNode = statusNodes[0];
      expect(statusNode).toBeDefined();
      if (statusNode !== undefined) {
        expect(roleOfNode(statusNode)).toBe('status');
        expect(collectNodeText(statusNode)).toContain('No agents match the active filter.');
        expect(collectNodeText(statusNode)).toContain('Adjust filters to show telemetry.');
      }
    } finally {
      emptyView.dispose();
    }
  });

  test('registers TABLE_CATALOGUE_ENTRY and renders all scenes cleanly across regular and compact densities', () => {
    const tokens = simianSpaceTokens();
    expect(TABLE_CATALOGUE_ENTRY.id).toBe('table');
    expect(TABLE_CATALOGUE_ENTRY.title).toBe('Table');
    expect(TABLE_CATALOGUE_ENTRY.category).toBe('layers-and-collections');
    expect(TABLE_CATALOGUE_ENTRY.scenes.length).toBe(3);

    // Verify neutral skin metrics for header, rich rows, and single-line rows across densities
    expect(
      resolvePartStyle(NEUTRAL_SKIN, tokens, {
        component: 'table',
        part: 'headerRow',
        density: 'regular',
      }).minHeight,
    ).toBe(36);
    expect(
      resolvePartStyle(NEUTRAL_SKIN, tokens, {
        component: 'table',
        part: 'headerRow',
        density: 'compact',
      }).minHeight,
    ).toBe(32);
    expect(
      resolvePartStyle(NEUTRAL_SKIN, tokens, {
        component: 'table',
        part: 'row',
        variant: 'rich-regular',
      }).minHeight,
    ).toBe(52);
    expect(
      resolvePartStyle(NEUTRAL_SKIN, tokens, {
        component: 'table',
        part: 'row',
        variant: 'rich-compact',
      }).minHeight,
    ).toBe(44);
    expect(
      resolvePartStyle(NEUTRAL_SKIN, tokens, {
        component: 'table',
        part: 'row',
        variant: 'single-regular',
      }).minHeight,
    ).toBe(36);
    expect(
      resolvePartStyle(NEUTRAL_SKIN, tokens, {
        component: 'table',
        part: 'row',
        variant: 'single-compact',
      }).minHeight,
    ).toBe(32);

    for (const density of ['regular', 'compact'] as const) {
      for (const scene of TABLE_CATALOGUE_ENTRY.scenes) {
        const view = mountKit((ctx) => scene.render(ctx), { density, tokens });
        try {
          expect(view.root().childNodes.length).toBeGreaterThan(0);
          expect(findDuplicateIds(view.root())).toEqual([]);
        } finally {
          view.dispose();
        }
      }
    }
  });
});
