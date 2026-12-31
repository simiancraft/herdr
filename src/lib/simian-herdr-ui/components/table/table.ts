/**
 * Headless `table` data-grid primitive and GPUI adapter renderer.
 *
 * Composes `createSelection` (`behaviors/selection.ts`) for single or multiple
 * row selection keyed by record ID across sorting, 2D roving keyboard cell
 * focus (`ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`, `Home`, and `End`)
 * kept distinct from row selection (`Space`) and activation (`Enter`), numeric
 * sorting that keeps unknown values last in both directions, shared horizontal
 * header/body scroll alignment, and sibling inline action buttons.
 */

import { h_flex, v_flex } from 'gpui-base';
import { div, image, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  type RenderPartOptions,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  createSelection,
  initialSelectionState,
  type SelectionBehaviorOptions,
  type SelectionChangeReason,
  type SelectionStateSlice,
  syncSelectionState,
} from '../../behaviors/selection.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type KitKeyEvent,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitDensity, KitTone } from '../../skins/contract.ts';
import {
  type ChangeDetails,
  type ChangeDispatchOptions,
  type ChangeSource,
  type ControllerHandle,
  createChangeDetails,
  createController,
} from '../../store.ts';
import { type ButtonVariant, renderButton } from '../button/button.ts';

export type TableSelectionMode = 'none' | 'single' | 'multiple';
export type TableSortDirection = 'asc' | 'desc' | null;
export type TableSortChangeReason = 'header-press' | 'header-key' | 'imperative';
export type TableSortState = {
  readonly key: string | null;
  readonly direction: TableSortDirection;
};
export type TableCellAddress = { readonly rowKey: string; readonly colKey: string };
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

type ColProps = BaseSlotProps & {
  readonly value: string;
  readonly colIndex: number;
  readonly sortable?: boolean | undefined;
  readonly label: string;
};
type RowProps = BaseSlotProps & {
  readonly value: string;
  readonly rowIndex: number;
  readonly disabled?: boolean | undefined;
  readonly ariaLabel?: string | undefined;
};
type CheckProps = BaseSlotProps & {
  readonly value: string;
  readonly isHeader?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly ariaLabel: string;
};
type CellProps = BaseSlotProps & {
  readonly value: string;
  readonly rowKey: string;
  readonly colKey: string;
  readonly colIndex: number;
  readonly disabled?: boolean | undefined;
  readonly hasAction?: boolean | undefined;
};
type LeafProps = BaseSlotProps & {
  readonly value: string;
  readonly missing?: boolean | undefined;
  readonly disabled?: boolean | undefined;
};
type SortDispatch = ChangeDispatchOptions<TableSortChangeReason>;
type SelDispatch = ChangeDispatchOptions<SelectionChangeReason>;
type TablePartState = Readonly<
  Record<
    'disabled' | 'selected' | 'focused' | 'active' | 'checked' | 'indeterminate' | 'missing',
    boolean
  >
>;

interface TableApi {
  readonly getSortedRows: () => readonly TableRowData[];
  readonly getStopCell: () => TableCellAddress | null;
  readonly getSort: () => TableSortState;
  readonly setSort: (k: string | null, dir: TableSortDirection, d?: SortDispatch) => boolean;
  readonly toggleSort: (colKey: string, d?: SortDispatch) => boolean;
  readonly getSelectedKeys: () => readonly string[];
  readonly isRowSelected: (rowId: string) => boolean;
  readonly selectRow: (rowId: string, d?: SelDispatch) => boolean;
  readonly toggleRow: (rowId: string, d?: SelDispatch) => boolean;
  readonly toggleAllRows: (d?: SelDispatch) => boolean;
  readonly clearSelection: (d?: SelDispatch) => boolean;
  readonly getFocusedCell: () => TableCellAddress | null;
  readonly focusCell: (rowKey: string, colKey: string) => boolean;
  readonly handleKeyDown: (event: KitKeyEvent, from?: TableCellAddress) => void;
  readonly handleCellPress: (rowKey: string, colKey: string, source?: ChangeSource) => void;
}

export type TableController = ControllerHandle<TableApi>;

interface TableOptions extends PrimitiveBaseOptions, Omit<SelectionBehaviorOptions, 'mode'> {
  readonly columns: readonly TableColumn[];
  readonly rows: readonly TableRowData[];
  readonly selectionMode?: TableSelectionMode | undefined;
  readonly showSelectionCheckbox?: boolean | undefined;
  readonly sortKey?: string | null | undefined;
  readonly defaultSortKey?: string | null | undefined;
  readonly sortDirection?: TableSortDirection | undefined;
  readonly defaultSortDirection?: TableSortDirection | undefined;
  readonly onSortChange?:
    | ((next: TableSortState, details: ChangeDetails<TableSortChangeReason>) => void)
    | undefined;
  readonly focusedCell?: TableCellAddress | null | undefined;
  readonly defaultFocusedCell?: TableCellAddress | null | undefined;
  readonly onFocusedCellChange?: ((next: TableCellAddress | null) => void) | undefined;
  readonly onRowActivate?: ((rowId: string) => void) | undefined;
  readonly onCellActivate?: ((rowId: string, colKey: string) => void) | undefined;
  readonly ariaLabel?: string | undefined;
  readonly ariaLabelledBy?: string | undefined;
  readonly emptyMessage?: string | undefined;
  readonly controller?: TableController | undefined;
}

interface TableStoreState extends SelectionStateSlice {
  readonly columns: readonly TableColumn[];
  readonly rows: readonly TableRowData[];
  readonly selectionMode: TableSelectionMode;
  readonly showSelectionCheckbox: boolean;
  readonly sortKey: string | null;
  readonly sortDirection: TableSortDirection;
  readonly focusedCell: TableCellAddress | null;
  readonly focusedKey: string | null;
  readonly ariaLabel: string | undefined;
  readonly ariaLabelledBy: string | undefined;
  readonly emptyMessage: string;
}

export interface TableRenderOptions extends Omit<TableOptions, 'id'> {
  readonly id: string;
  readonly density?: KitDensity | undefined;
  readonly width?: number | undefined;
  readonly maxWidth?: number | undefined;
  readonly maxHeight?: number | undefined;
  readonly emptyDescription?: string | undefined;
  readonly emptyZone?: NativeElement | null | undefined;
  readonly instance?: TablePrimitiveInstance | undefined;
}

const GRID_KEYS = [
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'Space',
  'Enter',
] as const;
const COL_SCHEMA = {
  value: 'string',
  colIndex: 'number',
  sortable: 'boolean',
  label: 'string',
} as const;
const LEAF_SCHEMA = { value: 'string', missing: 'boolean', disabled: 'boolean' } as const;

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

export const tablePrimitive = definePrimitive({
  name: 'table',
  options: {
    columns: 'value',
    rows: 'value',
    selectionMode: 'string',
    showSelectionCheckbox: 'boolean',
    selectedKeys: 'value',
    defaultSelectedKeys: 'value',
    deselectable: 'boolean',
    maxSelected: 'number',
    disabled: 'boolean',
    readOnly: 'boolean',
    onSelectedKeysChange: 'callback',
    sortKey: 'value',
    defaultSortKey: 'value',
    sortDirection: 'value',
    defaultSortDirection: 'value',
    onSortChange: 'callback',
    focusedCell: 'value',
    defaultFocusedCell: 'value',
    onFocusedCellChange: 'callback',
    onRowActivate: 'callback',
    onCellActivate: 'callback',
    ariaLabel: 'string',
    ariaLabelledBy: 'string',
    emptyMessage: 'string',
    controller: 'value',
  },
  controlled: ['selectedKeys', 'sortKey', 'sortDirection', 'focusedCell'],
  state: (o: TableOptions): TableStoreState => ({
    ...initialSelectionState({
      ...o,
      mode: o.selectionMode === 'multiple' ? 'multiple' : 'single',
    }),
    ...extractTableFields(o),
  }),
  sync: (o: TableOptions, prev: TableStoreState): Partial<TableStoreState> => ({
    ...syncSelectionState({ ...o, mode: o.selectionMode === 'multiple' ? 'multiple' : 'single' }),
    ...extractTableFields(o, prev),
  }),
  api: (ctx): TableApi => {
    const sel = createSelection(ctx);
    let cachedRowsRef: readonly TableRowData[] | null = null;
    let cachedColsRef: readonly TableColumn[] | null = null;
    let cachedSortKey: string | null | undefined;
    let cachedSortDir: TableSortDirection | null | undefined;
    let cachedSorted: readonly TableRowData[] = [];
    let cachedEnabled: readonly TableRowData[] = [];

    const readSortedCache = () => {
      const s = ctx.store.get();
      if (
        cachedRowsRef !== s.rows ||
        cachedColsRef !== s.columns ||
        cachedSortKey !== s.sortKey ||
        cachedSortDir !== s.sortDirection
      ) {
        cachedRowsRef = s.rows;
        cachedColsRef = s.columns;
        cachedSortKey = s.sortKey;
        cachedSortDir = s.sortDirection;
        cachedSorted = sortTableRows(s.rows, s.columns, s.sortKey, s.sortDirection);
        cachedEnabled = cachedSorted.filter((r) => !r.disabled);
      }
      return { sorted: cachedSorted, enabled: cachedEnabled };
    };

    const getSortedRows = () => readSortedCache().sorted;
    const getEnabledSortedRows = () => readSortedCache().enabled;
    let cachedStopVersion = -1;
    let cachedStopCell: TableCellAddress | null = null;
    const getStopCell = (): TableCellAddress | null => {
      const ver = ctx.store.version();
      if (cachedStopVersion !== ver) {
        cachedStopVersion = ver;
        cachedStopCell = resolveStopCell(
          ctx.store.get(),
          getEnabledSortedRows(),
          ctx.store.get().columns,
        );
      }
      return cachedStopCell;
    };
    const canSelect = () => {
      const s = ctx.store.get();
      return s.selectionMode !== 'none' && !s.disabled && !s.readOnly;
    };
    const rowEnabled = (id: string) => ctx.store.get().rows.some((r) => r.id === id && !r.disabled);
    const setSort: TableApi['setSort'] = (key, direction, d) => {
      const s = ctx.store.get();
      if (s.disabled) return false;
      const next: TableSortState =
        key && direction ? { key, direction } : { key: null, direction: null };
      if (s.sortKey === next.key && s.sortDirection === next.direction) return false;
      const details = createChangeDetails<TableSortChangeReason>(
        d?.reason ?? 'imperative',
        d?.source,
      );
      ctx.options().onSortChange?.(next, details);
      if (details.canceled) return false;
      const patch: Partial<TableStoreState> = {
        ...(!ctx.isControlled('sortKey') ? { sortKey: next.key } : {}),
        ...(!ctx.isControlled('sortDirection') ? { sortDirection: next.direction } : {}),
      };
      if (Object.keys(patch).length > 0) ctx.store.set(patch);
      return true;
    };
    const toggleSort: TableApi['toggleSort'] = (colKey, d) => {
      const s = ctx.store.get();
      if (s.columns.find((c) => c.key === colKey)?.sortable !== true) return false;
      if (s.sortKey !== colKey || s.sortDirection === null) return setSort(colKey, 'asc', d);
      return s.sortDirection === 'asc' ? setSort(colKey, 'desc', d) : setSort(null, null, d);
    };
    const focusCell = (rowKey: string, colKey: string): boolean => {
      const s = ctx.store.get();
      if (s.disabled || !rowEnabled(rowKey) || !s.columns.some((c) => c.key === colKey))
        return false;
      const next: TableCellAddress = { rowKey, colKey };
      if (!ctx.isControlled('focusedCell'))
        ctx.store.set({ focusedCell: next, focusedKey: `${rowKey}|${colKey}` });
      ctx.options().onFocusedCellChange?.(next);
      return true;
    };
    const toggleRow: TableApi['toggleRow'] = (id, d) =>
      canSelect() && rowEnabled(id) && sel.toggleKey(id, d);
    const selectRow: TableApi['selectRow'] = (id, d) =>
      canSelect() && rowEnabled(id) && sel.selectKey(id, d);
    const toggleAllRows: TableApi['toggleAllRows'] = (d) => {
      if (!canSelect() || ctx.store.get().selectionMode !== 'multiple') return false;
      const ids = getEnabledSortedRows().map((r) => r.id);
      const selected = sel.getSelectedKeys();
      return ids.length > 0 && ids.every((id) => selected.includes(id))
        ? sel.clearSelection(d)
        : sel.selectAll(ids, d);
    };
    const handleKeyDown: TableApi['handleKeyDown'] = (ev, from) => {
      const s = ctx.store.get();
      const enabled = getEnabledSortedRows();
      const cols = s.columns;
      const origin = s.disabled ? null : (from ?? resolveStopCell(s, enabled, cols));
      if (!origin || enabled.length === 0 || cols.length === 0) return;
      const rIdx = Math.max(
        0,
        enabled.findIndex((r) => r.id === origin.rowKey),
      );
      const cIdx = Math.max(
        0,
        cols.findIndex((c) => c.key === origin.colKey),
      );
      const row = enabled[rIdx];
      const col = cols[cIdx];
      if (!(row && col)) return;
      const all = ev.modifiers.control || ev.modifiers.platform;
      const move = (nr: number, nc: number) => {
        ev.stopPropagation();
        focusCell((enabled[nr] ?? row).id, (cols[nc] ?? col).key);
      };
      if (ev.key === 'ArrowUp') move(Math.max(0, rIdx - 1), cIdx);
      else if (ev.key === 'ArrowDown') move(Math.min(enabled.length - 1, rIdx + 1), cIdx);
      else if (ev.key === 'ArrowLeft') move(rIdx, Math.max(0, cIdx - 1));
      else if (ev.key === 'ArrowRight') move(rIdx, Math.min(cols.length - 1, cIdx + 1));
      else if (ev.key === 'Home') move(all ? 0 : rIdx, 0);
      else if (ev.key === 'End') move(all ? enabled.length - 1 : rIdx, cols.length - 1);
      else if (ev.key === 'Space') {
        ev.stopPropagation();
        toggleRow(row.id, { reason: 'item-key', source: 'keyboard' });
      } else if (ev.key === 'Enter') {
        ev.stopPropagation();
        const raw = row.cells[col.key];
        if (isRichCell(raw) && raw.action && !raw.action.disabled) raw.action.onPress?.();
        ctx.options().onCellActivate?.(row.id, col.key);
        ctx.options().onRowActivate?.(row.id);
      }
    };
    const handleCellPress: TableApi['handleCellPress'] = (rowKey, colKey, source) => {
      const s = ctx.store.get();
      if (s.disabled || !rowEnabled(rowKey)) return;
      focusCell(rowKey, colKey);
      const raw = s.rows.find((r) => r.id === rowKey)?.cells[colKey];
      if (isRichCell(raw) && raw.action !== undefined) return;
      if (s.selectionMode === 'multiple' || (s.selectionMode === 'single' && s.deselectable)) {
        toggleRow(rowKey, { reason: 'item-press', source });
      } else if (s.selectionMode === 'single') {
        selectRow(rowKey, { reason: 'item-press', source });
      }
    };
    return {
      getSortedRows,
      getStopCell,
      getSort: () => ({ key: ctx.store.get().sortKey, direction: ctx.store.get().sortDirection }),
      setSort,
      toggleSort,
      getSelectedKeys: sel.getSelectedKeys,
      isRowSelected: sel.isSelected,
      selectRow,
      toggleRow,
      toggleAllRows,
      clearSelection: (d) => (canSelect() ? sel.clearSelection(d) : false),
      getFocusedCell: () => ctx.store.get().focusedCell,
      focusCell,
      handleKeyDown,
      handleCellPress,
    };
  },
  slots: (slot) => {
    const leaf = (prefix: string, presentational = false) => {
      const common = {
        props: LEAF_SCHEMA,
        state: (s: TableStoreState, { props }: { readonly props: LeafProps }) =>
          partState(s.disabled || Boolean(props.disabled), { missing: Boolean(props.missing) }),
        attrs: (
          _s: TableStoreState,
          { id, props }: { readonly id: string; readonly props: LeafProps },
        ) => ({
          id: `${id}-${prefix}-${safeKey(props.value)}`,
          ...(props.missing ? { 'data-missing': '' } : {}),
        }),
      };
      return presentational
        ? slot<LeafProps, TablePartState>({ role: 'presentation', ...common })
        : slot<LeafProps, TablePartState>(common);
    };
    const isSorted = (s: TableStoreState, colKey: string) =>
      s.sortKey === colKey && s.sortDirection !== null;
    return {
      root: slot<BaseSlotProps, TablePartState>({
        state: (s) => partState(s.disabled),
        attrs: (s) => ({
          ...(s.disabled ? { 'data-disabled': '' } : {}),
          'data-selection-mode': s.selectionMode,
        }),
      }),
      viewport: slot<BaseSlotProps, TablePartState>({ state: (s) => partState(s.disabled) }),
      table: slot<BaseSlotProps, TablePartState>({
        role: 'grid',
        keys: GRID_KEYS,
        state: (s) => partState(s.disabled),
        attrs: (s) => ({
          ...(s.ariaLabel ? { 'aria-label': s.ariaLabel } : {}),
          ...(s.ariaLabelledBy ? { 'aria-labelledby': s.ariaLabelledBy } : {}),
          'aria-colcount': String(s.columns.length + (s.showSelectionCheckbox ? 1 : 0)),
          'aria-rowcount': String(s.rows.length + 1),
          ...(s.selectionMode === 'multiple' ? { 'aria-multiselectable': 'true' } : {}),
          ...(s.readOnly ? { 'aria-readonly': 'true' } : {}),
          ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        }),
        on: { keyDown: (ev, { api }) => api.handleKeyDown(ev) },
      }),
      header: slot<BaseSlotProps, TablePartState>({
        role: 'rowgroup',
        state: (s) => partState(s.disabled),
      }),
      headerRow: slot<BaseSlotProps, TablePartState>({
        role: 'row',
        state: (s) => partState(s.disabled),
        attrs: () => ({ 'aria-rowindex': '1' }),
      }),
      columnHeader: slot<ColProps, TablePartState>({
        role: 'columnheader',
        props: COL_SCHEMA,
        state: (s, { props }) => partState(s.disabled, { active: isSorted(s, props.value) }),
        attrs: (s, { id, props }) => ({
          id: `${id}-col-${safeKey(props.value)}`,
          'aria-colindex': String(props.colIndex),
          ...(props.sortable
            ? {
                'aria-sort': isSorted(s, props.value)
                  ? s.sortDirection === 'asc'
                    ? 'ascending'
                    : 'descending'
                  : 'none',
              }
            : {}),
        }),
      }),
      sortTrigger: slot<ColProps, TablePartState>({
        role: 'button',
        focus: 'tab-stop',
        props: COL_SCHEMA,
        present: (_s, { props }) => props.sortable === true,
        state: (s, { props }) => partState(s.disabled, { active: isSorted(s, props.value) }),
        attrs: (s, { id, props }) => ({
          id: `${id}-sort-${safeKey(props.value)}`,
          'aria-label': `Sort by ${props.label}`,
          ...(s.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        }),
        press: ({ props, api }, ev) => {
          api.toggleSort(props.value, {
            reason: ev?.source === 'keyboard' ? 'header-key' : 'header-press',
            source: ev?.source,
          });
        },
      }),
      sortIndicator: slot<ColProps, TablePartState>({
        role: 'presentation',
        props: COL_SCHEMA,
        present: (_s, { props }) => props.sortable === true,
        state: (s, { props }) => partState(s.disabled, { active: isSorted(s, props.value) }),
        attrs: (_s, { id, props }) => ({ id: `${id}-sort-indicator-${safeKey(props.value)}` }),
      }),
      body: slot<BaseSlotProps, TablePartState>({
        role: 'rowgroup',
        state: (s) => partState(s.disabled),
      }),
      row: slot<RowProps, TablePartState>({
        role: 'row',
        props: { value: 'string', rowIndex: 'number', disabled: 'boolean', ariaLabel: 'string' },
        state: (s, { props, api }) =>
          partState(s.disabled || Boolean(props.disabled), {
            selected: s.selectionMode !== 'none' && api.isRowSelected(props.value),
          }),
        attrs: (s, { id, props, api }) => {
          const selected = s.selectionMode !== 'none' && api.isRowSelected(props.value);
          return {
            id: `${id}-row-${safeKey(props.value)}`,
            'aria-rowindex': String(props.rowIndex),
            ...(s.selectionMode !== 'none' ? { 'aria-selected': selected ? 'true' : 'false' } : {}),
            ...(selected ? { 'data-selected': '' } : {}),
            ...(s.disabled || props.disabled
              ? { 'aria-disabled': 'true', 'data-disabled': '' }
              : {}),
            ...(props.ariaLabel ? { 'aria-label': props.ariaLabel } : {}),
          };
        },
      }),
      selectCheckbox: slot<CheckProps, TablePartState>({
        role: 'checkbox',
        focus: 'tab-stop',
        props: { value: 'string', isHeader: 'boolean', disabled: 'boolean', ariaLabel: 'string' },
        state: (s, { props, api }) => {
          const checked = props.isHeader
            ? headerCheck(s, api.getSelectedKeys())
            : api.isRowSelected(props.value)
              ? 'true'
              : 'false';
          return partState(s.disabled || Boolean(props.disabled), {
            checked: checked === 'true',
            indeterminate: checked === 'mixed',
          });
        },
        attrs: (s, { id, props, api }) => ({
          id: `${id}-select-${safeKey(props.value)}`,
          'aria-checked': props.isHeader
            ? headerCheck(s, api.getSelectedKeys())
            : api.isRowSelected(props.value)
              ? 'true'
              : 'false',
          'aria-label': props.ariaLabel,
          ...(s.disabled || props.disabled ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
        }),
        press: ({ props, api }, ev) => {
          if (props.isHeader) api.toggleAllRows({ reason: 'select-all', source: ev?.source });
          else api.toggleRow(props.value, { reason: 'item-press', source: ev?.source });
        },
      }),
      cell: slot<CellProps, TablePartState>({
        role: 'gridcell',
        focus: 'roving',
        keys: GRID_KEYS,
        props: {
          value: 'string',
          rowKey: 'string',
          colKey: 'string',
          colIndex: 'number',
          disabled: 'boolean',
          hasAction: 'boolean',
        },
        state: (s, { key, props, api }) =>
          partState(s.disabled || Boolean(props.disabled), {
            selected: s.selectionMode !== 'none' && api.isRowSelected(props.rowKey),
            focused: s.focusedKey !== null && s.focusedKey === key,
          }),
        attrs: (s, { id, props, api }) => {
          const dis = s.disabled || Boolean(props.disabled);
          const stop = dis ? null : api.getStopCell();
          return {
            id: `${id}-cell-${safeKey(props.rowKey)}-${safeKey(props.colKey)}`,
            'aria-colindex': String(props.colIndex),
            tabindex:
              !dis && stop?.rowKey === props.rowKey && stop?.colKey === props.colKey ? '0' : '-1',
            ...(dis ? { 'aria-disabled': 'true', 'data-disabled': '' } : {}),
          };
        },
        on: {
          keyDown: (ev, { props, api }) =>
            api.handleKeyDown(ev, { rowKey: props.rowKey, colKey: props.colKey }),
          focus: ({ props, api }) => {
            api.focusCell(props.rowKey, props.colKey);
          },
        },
        press: ({ props, api }, ev) => api.handleCellPress(props.rowKey, props.colKey, ev?.source),
      }),
      thumbnail: leaf('thumb', true),
      glyph: leaf('glyph', true),
      cellText: leaf('text'),
      secondaryText: leaf('sub'),
      unit: leaf('unit'),
      empty: slot<BaseSlotProps, TablePartState>({
        role: 'status',
        present: (s) => s.rows.length === 0,
        state: (s) => partState(s.disabled),
        attrs: (s) => ({ 'aria-label': s.emptyMessage }),
      }),
    };
  },
  agent: {
    actions: [
      'toggleSort',
      'setSort',
      'toggleRow',
      'selectRow',
      'toggleAllRows',
      'clearSelection',
      'focusCell',
    ],
  },
});

type TablePrimitiveInstance = ReturnType<typeof tablePrimitive.create>;

/** Creates an external imperative controller for a `table` instance. */
export function createTableController(): TableController {
  return createController<TableApi>();
}

/** Renders a `table` data grid into a GPUI `NativeElement` using the active skin. */
export function renderTable(
  context: KitRenderContext | undefined,
  options: TableRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const {
    density,
    width,
    maxWidth,
    maxHeight,
    emptyDescription,
    emptyZone,
    instance: explicit,
    ...primOpts
  } = options;
  const effectiveDensity: KitDensity = density ?? env.density ?? 'regular';
  const instance = mountPrimitive(tablePrimitive, primOpts, env, explicit);
  const s = instance.getState();
  const sortedRows = instance.api.getSortedRows();
  const rowVariant = `${hasRichRows(sortedRows, s.columns) ? 'rich' : 'single'}-${effectiveDensity}`;
  const colOffset = s.showSelectionCheckbox ? 1 : 0;
  const cbWidth = env.tokens.space.s32 + env.tokens.space.s4;
  const shared = { instance, context, density: effectiveDensity };
  const put = (
    part: ReturnType<TablePrimitiveInstance['part']>,
    extra?: Omit<RenderPartOptions, 'instance' | 'part' | 'context'>,
  ) => renderPart({ ...shared, part, ...extra });

  const headerCbCell = s.showSelectionCheckbox
    ? wrapCheckCell(
        `${instance.id}-hdr-select-col`,
        cbWidth,
        s.selectionMode === 'multiple'
          ? renderCheck(
              shared,
              instance.part('selectCheckbox', {
                value: 'header',
                isHeader: true,
                disabled: s.disabled || sortedRows.length === 0,
                ariaLabel: 'Select all rows',
              }),
            )
          : null,
      )
    : null;

  const colHeaders = s.columns.map((col, idx) => {
    const colProps: ColProps = {
      value: col.key,
      colIndex: idx + 1 + colOffset,
      sortable: col.sortable,
      label: col.label,
    };
    const align = colAlign(col);
    const hdrGlyph = col.headerGlyph
      ? put(instance.part('glyph', { value: `hdr-${col.key}`, disabled: s.disabled }), {
          container: 'row',
          children: [col.headerGlyph],
        })
      : null;
    const tip = col.tooltip ?? (col.headerGlyph ? col.label : undefined);
    const arrow =
      s.sortKey === col.key && s.sortDirection ? (s.sortDirection === 'asc' ? '▴' : '▾') : ' ';
    const inner = col.sortable
      ? [
          applyAlignJustify(
            put(instance.part('sortTrigger', colProps), {
              container: 'row',
              tooltip: tip,
              children: [
                hdrGlyph,
                div().truncate().child(col.label),
                put(instance.part('sortIndicator', colProps), {
                  container: 'row',
                  children: [arrow],
                }),
              ],
            }),
            align,
          ),
        ]
      : [hdrGlyph, div().truncate().child(col.label)];
    return applyColSizing(
      put(instance.part('columnHeader', colProps), {
        container: 'row',
        variant: col.sortable ? 'sortable' : 'static',
        tooltip: col.sortable ? undefined : tip,
        children: inner,
      }),
      col,
      align,
      env.tokens.space.s0,
      env.tokens.space.s1,
    );
  });

  const headerEl = put(instance.part('header'), {
    container: 'column',
    children: [
      put(instance.part('headerRow'), {
        container: 'row',
        children: [headerCbCell, ...colHeaders],
      }),
    ],
  });
  const bodyRows = sortedRows.map((row, rowIdx) => {
    const rowDisabled = s.disabled || Boolean(row.disabled);
    const rowCb = s.showSelectionCheckbox
      ? wrapCheckCell(
          `${instance.id}-row-select-col-${safeKey(row.id)}`,
          cbWidth,
          renderCheck(
            shared,
            instance.part('selectCheckbox', {
              value: row.id,
              isHeader: false,
              disabled: rowDisabled,
              ariaLabel: row.ariaLabel ?? `Select row ${row.id}`,
            }),
          ),
        )
      : null;
    const cells = s.columns.map((col, colIdx) => {
      const cellKey = `${row.id}|${col.key}`;
      const norm = normalizeCell(row.cells[col.key], col);
      const align = colAlign(col);
      return applyColSizing(
        put(
          instance.part('cell', {
            value: cellKey,
            rowKey: row.id,
            colKey: col.key,
            colIndex: colIdx + 1 + colOffset,
            disabled: rowDisabled,
            hasAction: norm.action !== undefined,
          }),
          {
            container: 'row',
            variant: norm.action ? 'action' : col.numeric || align === 'right' ? 'numeric' : align,
            tooltip: norm.tooltip,
            children: buildCellNodes(
              context,
              env.tokens,
              shared,
              instance,
              row.id,
              col,
              cellKey,
              norm,
              rowDisabled,
            ),
          },
        ),
        col,
        align,
        env.tokens.space.s0,
        env.tokens.space.s1,
      );
    });
    return put(
      instance.part('row', {
        value: row.id,
        rowIndex: rowIdx + 2,
        disabled: rowDisabled,
        ariaLabel: row.ariaLabel,
      }),
      { container: 'row', variant: rowVariant, children: [rowCb, ...cells] },
    );
  });

  const emptyEl =
    sortedRows.length === 0
      ? put(instance.part('empty'), {
          container: 'column',
          children:
            emptyZone != null
              ? [emptyZone]
              : [
                  div().text_color(env.tokens.colors.foreground).child(s.emptyMessage),
                  emptyDescription
                    ? div()
                        .text_size(env.tokens.fontSize.xs)
                        .text_color(env.tokens.colors.soft)
                        .child(emptyDescription)
                    : null,
                ],
        })
      : null;
  const bodyEl = put(instance.part('body'), {
    container: 'column',
    styleOverride: maxHeight !== undefined ? { maxHeight } : undefined,
    children: sortedRows.length > 0 ? bodyRows : [emptyEl],
  });
  if (bodyEl && maxHeight !== undefined) bodyEl.overflow_y_scroll();

  const minW = s.columns.reduce(
    (sum, c) => sum + (c.width ?? c.minWidth ?? 0),
    s.showSelectionCheckbox ? cbWidth : 0,
  );
  const tableEl = put(instance.part('table'), {
    container: 'column',
    styleOverride: minW > 0 ? { minWidth: minW } : undefined,
    children: [headerEl, bodyEl],
  });
  const viewportEl = put(instance.part('viewport'), { container: 'column', children: [tableEl] });
  viewportEl?.overflow_x_scroll();
  return (
    put(instance.part('root'), {
      container: 'column',
      styleOverride:
        width !== undefined || maxWidth !== undefined ? { width, maxWidth } : undefined,
      children: [viewportEl],
    }) ?? div().id(options.id)
  );
}

interface NormCell {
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

function buildCellNodes(
  context: KitRenderContext | undefined,
  tokens: ReturnType<typeof resolveRenderEnvironment>['tokens'],
  shared: Omit<RenderPartOptions, 'part'>,
  instance: TablePrimitiveInstance,
  rowId: string,
  col: TableColumn,
  cellKey: string,
  cell: NormCell,
  rowDisabled: boolean,
): readonly (NativeElement | string | null | undefined)[] {
  if (cell.customZone) return [cell.customZone];
  if (cell.action) {
    const act = cell.action;
    return [
      renderButton(context, {
        id: act.id ?? `${instance.id}-action-${safeKey(rowId)}-${safeKey(col.key)}`,
        label: act.label,
        ariaLabel: act.ariaLabel ?? `${act.label} ${rowId}`,
        leadingText: act.glyph,
        variant: act.variant ?? 'ghost',
        tone: act.tone,
        density: 'compact',
        disabled: rowDisabled || Boolean(act.disabled),
        onPress: () => act.onPress?.(),
      }),
    ];
  }
  const numeric = col.numeric === true || colAlign(col) === 'right';
  const thumb = cell.imageSrc
    ? renderPart({
        ...shared,
        part: instance.part('thumbnail', { value: cellKey, disabled: rowDisabled }),
        container: 'row',
        children: [
          cell.imageAlt
            ? image(cell.imageSrc).size_full().accessibility_label(cell.imageAlt)
            : image(cell.imageSrc).size_full(),
        ],
      })
    : null;
  const glyph = cell.glyph
    ? renderPart({
        ...shared,
        part: instance.part('glyph', { value: cellKey, disabled: rowDisabled }),
        container: 'row',
        tone: cell.tone,
        children: [cell.glyph],
      })
    : null;
  const primary = renderPart({
    ...shared,
    part: instance.part('cellText', {
      value: cellKey,
      missing: cell.missing,
      disabled: rowDisabled,
    }),
    variant: cell.missing ? 'missing' : numeric ? 'numeric' : 'default',
    tone: cell.missing ? undefined : cell.tone,
    children: [cell.primary],
  });
  const secondary = cell.secondary
    ? renderPart({
        ...shared,
        part: instance.part('secondaryText', { value: cellKey, disabled: rowDisabled }),
        children: [cell.secondary],
      })
    : null;
  const textBlock = secondary
    ? v_flex()
        .min_w(tokens.space.s0)
        .flex_grow(tokens.space.s1)
        .overflow_hidden()
        .gap(tokens.space.s2)
        .children([primary, secondary].filter((n): n is NativeElement => n !== null))
    : primary;
  // Keep the reading aligned when its unit is absent.
  const unit = cell.unit ?? col.unit;
  const unitEl = unit
    ? renderPart({
        ...shared,
        part: instance.part('unit', { value: cellKey, disabled: rowDisabled }),
        container: 'row',
        children: cell.missing ? [] : [unit],
      })
    : null;
  return [thumb, glyph, textBlock, unitEl];
}

function wrapCheckCell(id: string, width: number, child: NativeElement | null): NativeElement {
  return h_flex()
    .id(id)
    .w(width)
    .flex_none()
    .items_center()
    .justify_center()
    .children(child ? [child] : []);
}

function renderCheck(
  shared: Omit<RenderPartOptions, 'part'>,
  part: ReturnType<TablePrimitiveInstance['part']>,
): NativeElement | null {
  const mark =
    part.attrs['aria-checked'] === 'true' ? '✓' : part.attrs['aria-checked'] === 'mixed' ? '-' : '';
  return renderPart({ ...shared, part, container: 'row', children: mark ? [mark] : [] });
}

function extractTableFields(o: TableOptions, prev?: TableStoreState) {
  const selectionMode: TableSelectionMode = o.selectionMode ?? 'none';
  const sortKey =
    o.sortKey !== undefined ? o.sortKey : prev ? prev.sortKey : (o.defaultSortKey ?? null);
  const sortDirection: TableSortDirection =
    sortKey === null
      ? null
      : o.sortDirection !== undefined
        ? o.sortDirection
        : (prev?.sortDirection ?? o.defaultSortDirection ?? 'asc');
  const focusedCell =
    o.focusedCell !== undefined
      ? o.focusedCell
      : (prev?.focusedCell ?? o.defaultFocusedCell ?? null);
  return {
    columns: o.columns,
    rows: o.rows,
    selectionMode,
    showSelectionCheckbox:
      selectionMode !== 'none' && (o.showSelectionCheckbox ?? selectionMode === 'multiple'),
    sortKey,
    sortDirection,
    focusedCell,
    focusedKey: focusedCell ? `${focusedCell.rowKey}|${focusedCell.colKey}` : null,
    ariaLabel: o.ariaLabel,
    ariaLabelledBy: o.ariaLabelledBy,
    emptyMessage: o.emptyMessage ?? 'No matching records.',
  };
}

function normalizeCell(raw: TableCellValue | undefined, col: TableColumn): NormCell {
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

function isRichCell(v: TableCellValue | undefined): v is TableRichCell {
  return typeof v === 'object' && v !== null;
}

function headerCheck(s: TableStoreState, selected: readonly string[]): 'true' | 'false' | 'mixed' {
  const ids = s.rows.filter((r) => !r.disabled).map((r) => r.id);
  const count = ids.filter((id) => selected.includes(id)).length;
  return count === 0 ? 'false' : count === ids.length ? 'true' : 'mixed';
}

function resolveStopCell(
  s: TableStoreState,
  enabled: readonly TableRowData[],
  cols: readonly TableColumn[],
): TableCellAddress | null {
  if (
    s.focusedCell &&
    enabled.some((r) => r.id === s.focusedCell?.rowKey) &&
    cols.some((c) => c.key === s.focusedCell?.colKey)
  )
    return s.focusedCell;
  const row = enabled.find((r) => s.selectedKeys.includes(r.id)) ?? enabled[0];
  return row && cols[0] ? { rowKey: row.id, colKey: cols[0].key } : null;
}

function colAlign(col: TableColumn): 'left' | 'center' | 'right' {
  return col.align ?? (col.numeric ? 'right' : 'left');
}

function applyAlignJustify(
  el: NativeElement | null,
  align: 'left' | 'center' | 'right',
): NativeElement | null {
  if (el === null) return null;
  if (align === 'right') el.justify_end();
  else if (align === 'center') el.justify_center();
  else el.justify_start();
  return el;
}

function applyColSizing(
  el: NativeElement | null,
  col: TableColumn,
  align: 'left' | 'center' | 'right',
  zero: number,
  one: number,
): NativeElement | null {
  if (el === null) return null;
  if (col.width !== undefined) {
    el.w(col.width);
    el.min_w(col.minWidth ?? col.width);
    el.flex_grow(zero);
    el.flex_shrink(zero);
  } else if (col.minWidth !== undefined) {
    el.w(col.minWidth);
    el.min_w(col.minWidth);
    el.flex_grow(one);
    el.flex_shrink(zero);
  } else {
    el.w(zero);
    el.min_w(zero);
    el.flex_grow(one);
  }
  return applyAlignJustify(el, align);
}

function hasRichRows(rows: readonly TableRowData[], cols: readonly TableColumn[]): boolean {
  return rows.some((r) =>
    cols.some((c) => {
      const v = r.cells[c.key];
      return isRichCell(v) && (Boolean(v.secondaryText) || v.imageSrc !== undefined);
    }),
  );
}

const ENABLED_PART_STATE: TablePartState = {
  disabled: false,
  selected: false,
  focused: false,
  active: false,
  checked: false,
  indeterminate: false,
  missing: false,
};

const DISABLED_PART_STATE: TablePartState = {
  disabled: true,
  selected: false,
  focused: false,
  active: false,
  checked: false,
  indeterminate: false,
  missing: false,
};

function partState(disabled: boolean, patch?: Partial<TablePartState>): TablePartState {
  if (
    patch === undefined ||
    !(
      patch.selected ||
      patch.focused ||
      patch.active ||
      patch.checked ||
      patch.indeterminate ||
      patch.missing
    )
  ) {
    return disabled ? DISABLED_PART_STATE : ENABLED_PART_STATE;
  }
  return {
    disabled,
    selected: patch.selected === true,
    focused: patch.focused === true,
    active: patch.active === true,
    checked: patch.checked === true,
    indeterminate: patch.indeterminate === true,
    missing: patch.missing === true,
  };
}

const SAFE_KEY_CACHE = new Map<string, string>();
const MAX_SAFE_KEY_CACHE_SIZE = 2048;

function safeKey(raw: string): string {
  const cached = SAFE_KEY_CACHE.get(raw);
  if (cached !== undefined) return cached;
  const cleaned = raw.replace(/[^A-Za-z0-9_-]/g, '_');
  if (SAFE_KEY_CACHE.size >= MAX_SAFE_KEY_CACHE_SIZE) {
    SAFE_KEY_CACHE.clear();
  }
  SAFE_KEY_CACHE.set(raw, cleaned);
  return cleaned;
}
